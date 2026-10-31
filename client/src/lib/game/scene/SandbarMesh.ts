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

		// 32 concentric rings x 64 angular sectors for buttery smooth, continuous bathymetric geometry
		const segmentsR = 32;
		const segmentsTheta = 64;
		const vertices: number[] = [];
		const colors: number[] = [];
		const indices: number[] = [];

		// Natural marine sediment colors matching SeabedMesh exactly (zero artificial turquoise paint)
		// Crest: Warm golden Caribbean sand (identical to SeabedMesh.uSandColor #f4dcb4)
		const colSand = new THREE.Color(0xf4dcb4);
		// Mid slope: Submerged wet marine sand
		const colMidSand = new THREE.Color(0x948368);
		// Deep skirt: Deep ocean floor silt (identical to SeabedMesh.uDeepSandColor #3e372c)
		const colDeepSilt = new THREE.Color(0x3e372c);

		for (let i = 0; i <= segmentsR; i++) {
			const normR = i / segmentsR; // 0 to 1
			for (let j = 0; j <= segmentsTheta; j++) {
				const theta = (j / segmentsTheta) * Math.PI * 2 - Math.PI;
				const rimR = sampleRimRadius(theta);

				// Radial expansion with extended submarine apron:
				// From normR = 0 to 0.70: inner core defined by organic polygon
				// From normR = 0.70 to 1.00: outer apron gently tapering out to 1.45x radius into the seabed
				let currentR: number;
				if (normR <= 0.70) {
					currentR = (normR / 0.70) * rimR;
				} else {
					const apronT = (normR - 0.70) / 0.30;
					currentR = rimR + apronT * 0.45 * rimR;
				}

				const x = Math.cos(theta) * currentR;
				const z = Math.sin(theta) * currentR;

				// Seamless continuous bathymetric slope:
				// - normR <= 0.40: shallow crest plateau (y = -0.55m to -1.00m)
				// - normR 0.40 to 0.70: gentle shelf slope (y = -1.00m to -4.50m)
				// - normR 0.70 to 1.00: deep submarine apron rolling smoothly down to -12.00m
				// At -12.00m, it touches and sinks directly into the seabed floor (-12.0m)
				let y: number;
				if (normR <= 0.40) {
					const t = normR / 0.40;
					y = -0.55 - t * t * 0.45;
				} else if (normR <= 0.70) {
					const t = (normR - 0.40) / 0.30;
					const st = t * t * (3 - 2 * t);
					y = -1.00 - st * 3.50;
				} else {
					const t = (normR - 0.70) / 0.30;
					const st = t * t * (3 - 2 * t);
					y = -4.50 - st * 7.50; // Reaches exact -12.00m
				}

				vertices.push(x, y, z);

				// Natural sediment color gradient matching SeabedMesh seamlessly:
				// Golden sand across the shallow crest -> wet sand on shelf -> deep seabed silt at the floor
				const vColor = new THREE.Color();
				if (y > -2.0) {
					const t = THREE.MathUtils.smoothstep(y, -2.0, -0.55);
					vColor.copy(colMidSand).lerp(colSand, t);
				} else {
					const t = THREE.MathUtils.smoothstep(y, -11.5, -2.0);
					vColor.copy(colDeepSilt).lerp(colMidSand, t);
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
			roughness: 0.85,
			metalness: 0.04,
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
