import * as THREE from 'three';
import { worldToScene } from './coords';

export interface SandbarConfig {
	id: number;
	x: number;
	z: number;
	radius: number;
	archetype?: string;
	polygon?: [number, number][];
}

interface PolarPoint {
	angle: number; // in [-PI, PI]
	radius: number;
}

export class SandbarMesh {
	public readonly group: THREE.Group;
	public readonly config: SandbarConfig;
	private shoalMesh?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

	constructor(config: SandbarConfig) {
		this.config = config;
		this.group = new THREE.Group();

		const scenePos = worldToScene(config.x, config.z);
		this.group.position.set(scenePos.x, 0, scenePos.z);

		this.buildMesh(config.polygon);
	}

	/**
	 * Rebuilds the shoal mesh using an authoritative server-streamed organic polygon.
	 */
	public applyPolygon(polygon: [number, number][]): void {
		this.config.polygon = polygon;
		this.buildMesh(polygon);
	}

	private buildMesh(polygon?: [number, number][]): void {
		if (this.shoalMesh) {
			this.group.remove(this.shoalMesh);
			this.shoalMesh.geometry.dispose();
			this.shoalMesh.material.dispose();
			this.shoalMesh = undefined;
		}

		const r = this.config.radius;
		const seed = this.config.id * 1.618;

		// Pre-compute sorted polar coordinates if polygon is provided
		let polarPts: PolarPoint[] | null = null;
		if (polygon && polygon.length >= 3) {
			polarPts = polygon.map(([lx, lz]) => ({
				angle: Math.atan2(lz, lx),
				radius: Math.hypot(lx, lz)
			}));
			polarPts.sort((a, b) => a.angle - b.angle);
		}

		const sampleRimRadius = (theta: number): number => {
			if (!polarPts || polarPts.length < 3) {
				// Organic crescent fallback using harmonic perturbations
				const crescent = 0.85 + 0.22 * Math.cos(theta + seed) + 0.08 * Math.sin(2 * theta + seed);
				return r * crescent;
			}

			// Wrap theta to [-PI, PI]
			let th = theta;
			while (th > Math.PI) th -= 2 * Math.PI;
			while (th < -Math.PI) th += 2 * Math.PI;

			// Binary or linear search in polarPts
			const n = polarPts.length;
			let idx = 0;
			while (idx < n && polarPts[idx].angle < th) {
				idx++;
			}

			const prevIdx = (idx - 1 + n) % n;
			const nextIdx = idx % n;
			const p0 = polarPts[prevIdx];
			const p1 = polarPts[nextIdx];

			let dAngle = p1.angle - p0.angle;
			if (dAngle < 0) dAngle += 2 * Math.PI;

			let curAngle = th - p0.angle;
			if (curAngle < 0) curAngle += 2 * Math.PI;

			const t = dAngle > 1e-4 ? Math.max(0, Math.min(1, curAngle / dAngle)) : 0.5;
			return p0.radius + (p1.radius - p0.radius) * t;
		};

		// 24 concentric rings x 64 angular sectors for velvety smooth high-definition contour
		const segmentsR = 24;
		const segmentsTheta = 64;
		const vertices: number[] = [];
		const colors: number[] = [];
		const indices: number[] = [];

		// Palette colors
		// Crest: Warm golden Caribbean shoal sand in sunlight (#f5dfa2)
		const colCrest = new THREE.Color(0xf5dfa2);
		// Mid shelf: Submerged Caribbean turquoise (#80cbc4)
		const colTurquoise = new THREE.Color(0x80cbc4);
		// Deep edge: Deep seabed sand at -2.5m (#4a7c79)
		const colSeabed = new THREE.Color(0x4a7c79);

		for (let i = 0; i <= segmentsR; i++) {
			const normR = i / segmentsR; // 0 to 1
			for (let j = 0; j <= segmentsTheta; j++) {
				const theta = (j / segmentsTheta) * Math.PI * 2 - Math.PI;
				const rimR = sampleRimRadius(theta);
				const currentR = normR * rimR;

				const x = Math.cos(theta) * currentR;
				const z = Math.sin(theta) * currentR;

				// Broad sunlit plateau: flat shallow crest from normR = 0 to 0.55 (-0.55m)
				// Smoothly rolls down to -2.50m only along the outer perimeter (normR > 0.55)
				const edgeT = Math.max(0, (normR - 0.52) / 0.48);
				const smoothEdge = edgeT * edgeT * (3 - 2 * edgeT); // cubic smoothstep
				const y = -0.55 - smoothEdge * 1.95;

				vertices.push(x, y, z);

				// Solid sunlit golden sand across the entire plateau body (no hollow/hole in center)
				const vColor = new THREE.Color();
				if (y > -1.35) {
					vColor.copy(colCrest);
				} else if (y > -1.95) {
					// Soft transition into Caribbean turquoise on the outer shelf slope
					const t = THREE.MathUtils.smoothstep(y, -1.95, -1.35);
					vColor.copy(colTurquoise).lerp(colCrest, t);
				} else {
					// Deep seabed sand at the -2.5m rim
					const t = THREE.MathUtils.smoothstep(y, -2.5, -1.95);
					vColor.copy(colSeabed).lerp(colTurquoise, t);
				}
				colors.push(vColor.r, vColor.g, vColor.b);
			}
		}

		for (let i = 0; i < segmentsR; i++) {
			for (let j = 0; j < segmentsTheta; j++) {
				const a = i * (segmentsTheta + 1) + j;
				const b = (i + 1) * (segmentsTheta + 1) + j;
				const c = (i + 1) * (segmentsTheta + 1) + (j + 1);
				const d = i * (segmentsTheta + 1) + (j + 1);

				indices.push(a, d, b);
				indices.push(d, c, b);
			}
		}

		const shoalGeo = new THREE.BufferGeometry();
		shoalGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
		shoalGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
		shoalGeo.setIndex(indices);
		shoalGeo.computeVertexNormals();

		const shoalMat = new THREE.MeshStandardMaterial({
			vertexColors: true,
			roughness: 0.82,
			metalness: 0.05,
			flatShading: false
		});

		this.shoalMesh = new THREE.Mesh(shoalGeo, shoalMat);
		this.shoalMesh.receiveShadow = true;
		this.group.add(this.shoalMesh);
	}

	dispose(): void {
		if (this.shoalMesh) {
			this.shoalMesh.geometry.dispose();
			this.shoalMesh.material.dispose();
			this.shoalMesh = undefined;
		}
		this.group.traverse((obj) => {
			if (obj instanceof THREE.Mesh) {
				obj.geometry.dispose();
				if (Array.isArray(obj.material)) {
					obj.material.forEach((m) => m.dispose());
				} else {
					obj.material.dispose();
				}
			}
		});
	}
}
