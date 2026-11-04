import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { worldToScene } from './coords';
import { validateAndNormalizePolygon } from '../terrain/shape/polygon-validation';
import { createCanonicalCoastline } from '../terrain/shape/canonical-coastline';
import { SignedDistanceField } from '../terrain/shape/signed-distance';
import { analyzeShape } from '../terrain/shape/shape-analysis';
import { createDefaultTerrainConfig } from '../terrain/terrain/config/archetypes';
import { TerrainField } from '../terrain/terrain/terrain-field';
import { buildOrganicCurveAlignedIsland } from '../terrain/strata/strata-island';
import type { StrataKit } from '../terrain/strata/strata-kit';
import type { ScatterKit } from '../terrain/scatter/scatter-kit';
import { PRNG, deriveSeed } from '../terrain/core/random';

export interface IslandConfig {
	id: number;
	name: string;
	x: number;
	z: number;
	radius: number;
	dockRadius: number;
	archetype?: string;
	seed?: number;
	coastline?: [number, number][];
	boundary?: [number, number][];
}

export interface IslandMeshOptions {
	strataKit?: StrataKit | null;
	scatterKit?: ScatterKit | null;
	palmDensity?: number;
	rockDensity?: number;
	grassDensity?: number;
}

// Deterministic harmonic noise for organic non-circular coastlines
function fbmNoise(theta: number, seed: number): number {
	return (
		0.45 * Math.sin(theta * 2.0 + seed) +
		0.28 * Math.cos(theta * 3.0 - seed * 1.5) +
		0.16 * Math.sin(theta * 5.0 + seed * 2.2) +
		0.11 * Math.cos(theta * 7.0 - seed * 0.9)
	);
}

// Samples continuous shoreline radius at polar angle theta directly from authoritative coastline polygon
function sampleCoastlineRadius(
	theta: number,
	coastline: [number, number][],
	fallbackR: number
): number {
	const n = coastline.length;
	if (n < 3) return fallbackR;

	let normTheta = theta;
	while (normTheta > Math.PI) normTheta -= Math.PI * 2;
	while (normTheta < -Math.PI) normTheta += Math.PI * 2;

	for (let i = 0; i < n; i++) {
		const [x1, z1] = coastline[i];
		const [x2, z2] = coastline[(i + 1) % n];

		const a1 = Math.atan2(z1, x1);
		let a2 = Math.atan2(z2, x2);
		let aT = normTheta;

		while (a2 - a1 > Math.PI) a2 -= Math.PI * 2;
		while (a2 - a1 < -Math.PI) a2 += Math.PI * 2;
		while (aT - a1 > Math.PI) aT -= Math.PI * 2;
		while (aT - a1 < -Math.PI) aT += Math.PI * 2;

		if ((aT >= a1 && aT <= a2) || (aT >= a2 && aT <= a1)) {
			const span = a2 - a1;
			const r1 = Math.hypot(x1, z1);
			const r2 = Math.hypot(x2, z2);
			if (Math.abs(span) < 1e-5) {
				return r1;
			}
			const t = Math.max(0, Math.min(1, (aT - a1) / span));
			return r1 + t * (r2 - r1);
		}
	}

	return fallbackR;
}

function sampleBilinearHeightmap(
	x: number,
	z: number,
	elevations: Float32Array,
	resolution: number,
	extent: number
): number {
	const fx = ((x + extent) / (2.0 * extent)) * (resolution - 1);
	const fz = ((z + extent) / (2.0 * extent)) * (resolution - 1);

	const c0 = Math.max(0, Math.min(resolution - 2, Math.floor(fx)));
	const r0 = Math.max(0, Math.min(resolution - 2, Math.floor(fz)));
	const c1 = c0 + 1;
	const r1 = r0 + 1;

	const tx = Math.max(0.0, Math.min(1.0, fx - c0));
	const tz = Math.max(0.0, Math.min(1.0, fz - r0));

	const h00 = elevations[r0 * resolution + c0];
	const h10 = elevations[r0 * resolution + c1];
	const h01 = elevations[r1 * resolution + c0];
	const h11 = elevations[r1 * resolution + c1];

	const hTop = h00 * (1.0 - tx) + h10 * tx;
	const hBot = h01 * (1.0 - tx) + h11 * tx;

	return hTop * (1.0 - tz) + hBot * tz;
}

function findShorelineRadius(
	theta: number,
	maxRadius: number,
	elevations: Float32Array,
	resolution: number,
	extent: number
): number {
	const cosT = Math.cos(theta);
	const sinT = Math.sin(theta);

	let rHigh = maxRadius;
	let rLow = 0;
	let foundCrossing = false;

	const steps = 16;
	for (let s = steps; s >= 0; s--) {
		const r = (s / steps) * maxRadius;
		const h = sampleBilinearHeightmap(r * cosT, r * sinT, elevations, resolution, extent);
		if (h >= 0.0) {
			rLow = r;
			rHigh = Math.min(maxRadius, r + maxRadius / steps);
			foundCrossing = true;
			break;
		}
	}

	if (!foundCrossing) {
		return maxRadius * 0.7;
	}

	for (let b = 0; b < 5; b++) {
		const mid = (rLow + rHigh) * 0.5;
		const h = sampleBilinearHeightmap(mid * cosT, mid * sinT, elevations, resolution, extent);
		if (h >= 0.0) {
			rLow = mid;
		} else {
			rHigh = mid;
		}
	}

	return (rLow + rHigh) * 0.5;
}

const COLOR_SUBMERGED = new THREE.Color(0xf3dcaf); // Submerged seabed golden sand matching SeabedMesh
const COLOR_BEACH = new THREE.Color(0xe6cf9b); // Warm Caribbean beach sand
const COLOR_SHELF = new THREE.Color(0xd4b27d); // Limestone / sandstone terrace
const COLOR_JUNGLE = new THREE.Color(0x2e7d32); // Lush emerald jungle plateau
const COLOR_STONE = new THREE.Color(0x45403a); // Dark slate / volcanic basalt summit

export function sampleTerrainColor(y: number, maxHeight: number): THREE.Color {
	const c = new THREE.Color();
	if (y <= 0.3) {
		const t = Math.max(0.0, Math.min(1.0, (0.3 - y) / 2.0));
		c.lerpColors(COLOR_BEACH, COLOR_SUBMERGED, t);
	} else if (y <= 2.5) {
		const t = (y - 0.3) / 2.2;
		c.lerpColors(COLOR_BEACH, COLOR_SHELF, t * 0.4);
	} else if (y <= 8.5) {
		// Sandstone / limestone terrace shelf
		const t = (y - 2.5) / 6.0;
		c.lerpColors(COLOR_SHELF, COLOR_JUNGLE, t);
	} else if (y <= maxHeight * 0.7) {
		// Lush emerald jungle plateau
		const t = (y - 8.5) / Math.max(1.0, maxHeight * 0.7 - 8.5);
		c.lerpColors(COLOR_JUNGLE, COLOR_STONE, t * 0.25);
	} else {
		// Volcanic summit crags
		const t = Math.min(1.0, (y - maxHeight * 0.7) / Math.max(1.0, maxHeight * 0.3));
		c.lerpColors(COLOR_JUNGLE, COLOR_STONE, 0.35 + t * 0.65);
	}
	return c;
}

export class IslandMesh {
	public readonly group: THREE.Group;
	public readonly config: IslandConfig;
	public terrainMesh!: THREE.Mesh;

	private legacyTerrainGroup: THREE.Group | null = null;
	private proceduralGroup: THREE.Group | null = null;

	constructor(config: IslandConfig, options?: IslandMeshOptions) {
		this.config = config;
		this.group = new THREE.Group();

		const scenePos = worldToScene(config.x, config.z);
		this.group.position.set(scenePos.x, 0, scenePos.z);

		// 1. Build Base Docking Line & Mooring Barrels
		this.buildDockingPerimeter();

		// 2. Build Terrain
		if (options?.strataKit && options?.scatterKit) {
			const success = this.buildProceduralIsland(options.strataKit, options.scatterKit, options);
			if (!success) {
				this.buildFallbackMesh();
			}
		} else {
			this.buildFallbackMesh();
			if (options?.strataKit || options?.scatterKit) {
				this.buildProceduralIsland(options.strataKit ?? null, options.scatterKit ?? null, options);
			}
		}
	}

	private buildDockingPerimeter(): void {
		const dockR = this.config.dockRadius;

		// Shape-Aware Docking Perimeter Boundary
		const dockPts: THREE.Vector3[] = [];
		if (this.config.boundary && this.config.boundary.length >= 3) {
			for (let i = 0; i < this.config.boundary.length; i++) {
				const [bx, bz] = this.config.boundary[i];
				dockPts.push(new THREE.Vector3(bx, 0.4, -bz));
			}
			dockPts.push(new THREE.Vector3(this.config.boundary[0][0], 0.4, -this.config.boundary[0][1]));
		} else {
			const segments = 48;
			for (let i = 0; i <= segments; i++) {
				const theta = (i / segments) * Math.PI * 2;
				dockPts.push(new THREE.Vector3(Math.cos(theta) * dockR, 0.4, -Math.sin(theta) * dockR));
			}
		}
		const dockGeo = new THREE.BufferGeometry().setFromPoints(dockPts);
		const dockMat = new THREE.LineDashedMaterial({
			color: 0xd4af37,
			linewidth: 2,
			scale: 1,
			dashSize: 15,
			gapSize: 8,
			transparent: true,
			opacity: 0.85
		});
		const dockLine = new THREE.Line(dockGeo, dockMat);
		dockLine.computeLineDistances();
		this.group.add(dockLine);

		// Floating Mooring Barrels at cardinal ports
		const barrelGeo = new THREE.CylinderGeometry(1.2, 1.2, 2.2, 8);
		const barrelMat = new THREE.MeshStandardMaterial({ color: 0x6d4c41, roughness: 0.8 });
		for (let i = 0; i < 4; i++) {
			const bAngle = (i * Math.PI) / 2 + this.config.id * 0.5;
			const barrel = new THREE.Mesh(barrelGeo, barrelMat);
			barrel.position.set(Math.cos(bAngle) * dockR, 0.5, -Math.sin(bAngle) * dockR);
			barrel.castShadow = true;
			this.group.add(barrel);
		}
	}

	/**
	 * Builds an organic curve-aligned multi-tiered procedural island with kitbash strata,
	 * lofted profile bridges, CDT plateau caps, beach apron, and instanced palms/rocks/grass.
	 */
	public buildProceduralIsland(
		strataKit: StrataKit | null,
		scatterKit: ScatterKit | null,
		options?: IslandMeshOptions
	): boolean {
		try {
			const r = this.config.radius;
			const seed = this.config.seed ?? (this.config.id * 1000 + 42);

			let rawPts: [number, number][] = [];
			if (this.config.coastline && this.config.coastline.length >= 3) {
				rawPts = this.config.coastline;
			} else {
				const n = 36;
				const fbmSeed = this.config.id * 1.6180339887;
				for (let i = 0; i < n; i++) {
					const theta = (i / n) * Math.PI * 2;
					const noiseVal = fbmNoise(theta, fbmSeed);
					const cr = r * (0.88 + 0.22 * noiseVal);
					rawPts.push([Math.cos(theta) * cr, Math.sin(theta) * cr]);
				}
			}

			const norm = validateAndNormalizePolygon(rawPts);
			const canonical = createCanonicalCoastline(norm.cleanPolygon, 12);
			const sdf = new SignedDistanceField(canonical.originalPolygon);
			const descriptors = analyzeShape(canonical.originalPolygon);

			// Deterministic scatter densities per seed matching specifications:
			// tree scatter: 0.5 to 0.8, rocks: 0.2 to 0.5, grass: 2.0 to 4.0
			const prng = new PRNG(deriveSeed(seed, 'island_scatter_densities'));
			const palmDensity = options?.palmDensity ?? (0.5 + prng.next() * 0.3);
			const rockDensity = options?.rockDensity ?? (0.2 + prng.next() * 0.3);
			const grassDensity = options?.grassDensity ?? (2.0 + prng.next() * 2.0);

			const maxHeight = Math.min(48, Math.max(16, r * 0.22));
			const terrainConfig = createDefaultTerrainConfig(
				seed,
				(this.config.archetype as any) || 'TROPICAL_HIGHLANDS',
				{
					elevationRange: [1.0, maxHeight],
					featureDensity: 1.0,
					lowFrequencyVariationStrength: 0.12
				}
			);
			const terrainField = new TerrainField(canonical, descriptors, sdf, terrainConfig);

			const curveAligned = buildOrganicCurveAlignedIsland(
				terrainField,
				strataKit,
				terrainConfig,
				{
					coastalMargin: 20.0,
					scatterKit,
					scatterConfig: {
						seed,
						enablePalms: true,
						enableRocks: true,
						enableGrass: true,
						palmDensity,
						rockDensity,
						grassDensity,
						palmScale: 1.6
					}
				}
			);

			// Remove legacy fallback meshes if present
			if (this.legacyTerrainGroup) {
				this.group.remove(this.legacyTerrainGroup);
				this.legacyTerrainGroup.traverse((obj) => {
					if (obj instanceof THREE.Mesh) {
						obj.geometry.dispose();
						if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
						else obj.material?.dispose();
					}
				});
				this.legacyTerrainGroup = null;
			}

			// Remove previous procedural group if replacing
			if (this.proceduralGroup) {
				this.group.remove(this.proceduralGroup);
				this.proceduralGroup.traverse((obj) => {
					if (obj instanceof THREE.Mesh) {
						obj.geometry.dispose();
					}
				});
				this.proceduralGroup = null;
			}

			this.proceduralGroup = curveAligned.group;
			this.terrainMesh = curveAligned.skirtMesh;
			this.group.add(this.proceduralGroup);
			return true;
		} catch (err) {
			console.error(`[IslandMesh] Failed to build procedural island for ${this.config.name}:`, err);
			return false;
		}
	}

	private buildFallbackMesh(): void {
		const r = this.config.radius;
		const seed = this.config.id * 1.6180339887;

		this.legacyTerrainGroup = new THREE.Group();
		this.legacyTerrainGroup.name = 'Legacy_Terrain_Fallback';

		// 1. Procedural Radial Harmonic FBM Heightfield Mesh
		const rings = 40;
		const sectors = 120;
		const vertices: number[] = [];
		const colors: number[] = [];
		const indices: number[] = [];

		const maxHeight = Math.min(48, Math.max(16, r * 0.22));

		for (let i = 0; i <= rings; i++) {
			const normR = i / rings; // 0 (peak) to 1 (outer shoreline)

			for (let j = 0; j <= sectors; j++) {
				const theta = (j / sectors) * Math.PI * 2;
				const noiseVal = fbmNoise(theta, seed);

				// Authoritative shoreline radius from coastline polygon, or harmonic perturbation fallback
				const rShore =
					this.config.coastline && this.config.coastline.length >= 3
						? sampleCoastlineRadius(theta, this.config.coastline, r)
						: r * (0.88 + 0.22 * noiseVal);

				let currentR: number;
				if (normR <= 0.88) {
					// Emergent landmass: scales from peak summit (normR=0) to exact shoreline contour (normR=0.88)
					currentR = (normR / 0.88) * rShore;
				} else {
					// Submerged apron: rolls smoothly into seabed
					const apronT = (normR - 0.88) / 0.12;
					currentR = rShore + apronT * (rShore * 0.2);
				}

				const x = Math.cos(theta) * currentR;
				const z = -Math.sin(theta) * currentR;

				// Elevation profile: Multi-tiered terraces with rocky peak, jungle plateau, and sandy beach
				let y: number;
				if (normR > 0.88) {
					// Submerged underwater slope tapering to -1.8m at boundary
					const t = (normR - 0.88) / 0.12;
					y = 0.2 - t * 2.0;
				} else if (normR > 0.68) {
					// Gentle sandy beach slope: 0.2m to 2.2m
					const t = (normR - 0.68) / 0.2;
					y = 2.2 - t * 2.0;
				} else if (normR > 0.35) {
					// Lush jungle highland plateau: 2.2m to maxHeight * 0.65
					const t = (normR - 0.35) / 0.33;
					const plateauH = maxHeight * 0.65;
					const plateauNoise = 0.5 * Math.sin(x * 0.08 + seed) * Math.cos(z * 0.08);
					y = plateauH + plateauNoise - t * (plateauH - 2.2);
				} else {
					// Jagged summit volcanic crags: maxHeight * 0.65 to maxHeight
					const t = normR / 0.35;
					const cragNoise = 1.2 * Math.sin(x * 0.15 + seed * 2.0) * Math.cos(z * 0.15);
					y = maxHeight + cragNoise - t * (maxHeight * 0.35);
				}

				vertices.push(x, y, z);

				const vColor = sampleTerrainColor(y, maxHeight);
				colors.push(vColor.r, vColor.g, vColor.b);
			}
		}

		for (let i = 0; i < rings; i++) {
			for (let j = 0; j < sectors; j++) {
				const a = i * (sectors + 1) + j;
				const b = (i + 1) * (sectors + 1) + j;
				const c = (i + 1) * (sectors + 1) + (j + 1);
				const d = i * (sectors + 1) + (j + 1);

				if (i === 0) {
					// At the apex peak (i=0), a and d share the origin pole.
					indices.push(a, b, c);
				} else {
					// CCW winding order for upward-facing front normals
					indices.push(a, b, d);
					indices.push(d, b, c);
				}
			}
		}

		const terrainGeo = new THREE.BufferGeometry();
		terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
		terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
		terrainGeo.setIndex(indices);
		terrainGeo.computeVertexNormals();

		// Stylized crease-aware normals: smooth plateaus and slopes, crisp cliff drops
		const creasedTerrainGeo = toCreasedNormals(terrainGeo, THREE.MathUtils.degToRad(42));
		terrainGeo.dispose();

		const terrainMat = new THREE.MeshStandardMaterial({
			vertexColors: true,
			roughness: 0.82,
			metalness: 0.05,
			flatShading: false
		});
		this.terrainMesh = new THREE.Mesh(creasedTerrainGeo, terrainMat);
		this.terrainMesh.receiveShadow = true;
		this.terrainMesh.castShadow = true;
		this.legacyTerrainGroup.add(this.terrainMesh);

		// 2. Instanced Coastal Granite Boulders in Surf
		const rockGeo = new THREE.DodecahedronGeometry(2.5, 0);
		const rockMat = new THREE.MeshStandardMaterial({
			color: 0x5a534c,
			roughness: 0.9,
			metalness: 0.15,
			flatShading: true
		});

		const boulderCount = Math.min(18, Math.max(8, Math.floor(r * 0.08)));
		const boulderInst = new THREE.InstancedMesh(rockGeo, rockMat, boulderCount);
		const dummy = new THREE.Object3D();

		for (let i = 0; i < boulderCount; i++) {
			const theta = (i / boulderCount) * Math.PI * 2 + seed * 0.8;
			const dist = r * (0.82 + 0.12 * Math.sin(i * 5 + seed));
			const bx = Math.cos(theta) * dist;
			const bz = Math.sin(theta) * dist;
			const scale = 0.8 + 0.6 * Math.abs(Math.sin(i * 13));

			dummy.position.set(bx, 0.4, -bz);
			dummy.rotation.set((i * 0.4) % Math.PI, (i * 0.7) % Math.PI, (i * 0.2) % Math.PI);
			dummy.scale.set(scale, scale * 0.8, scale * 1.1);
			dummy.updateMatrix();
			boulderInst.setMatrixAt(i, dummy.matrix);
		}
		boulderInst.castShadow = true;
		boulderInst.receiveShadow = true;
		this.legacyTerrainGroup.add(boulderInst);

		// 3. Low-Poly Curved Palm Trees (Instanced)
		const palmTrunkGeo = new THREE.CylinderGeometry(0.25, 0.45, 6, 6);
		const palmTrunkMat = new THREE.MeshStandardMaterial({ color: 0x5d4037, roughness: 0.9 });
		const palmFrondGeo = new THREE.ConeGeometry(2.6, 2.2, 6);
		const palmFrondMat = new THREE.MeshStandardMaterial({
			color: 0x388e3c,
			roughness: 0.75,
			flatShading: true
		});

		const treeCount = Math.min(24, Math.max(10, Math.floor(r * 0.1)));
		const trunkInst = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, treeCount);
		const frondInst = new THREE.InstancedMesh(palmFrondGeo, palmFrondMat, treeCount);

		for (let i = 0; i < treeCount; i++) {
			const angle = i * 2.399963 + seed; // Golden ratio spiral
			const dist = r * (0.62 + 0.18 * Math.abs(Math.sin(i * 11 + seed)));
			const tx = Math.cos(angle) * dist;
			const tz = Math.sin(angle) * dist;

			dummy.position.set(tx, 4.0, -tz);
			dummy.rotation.set(-0.12 * Math.sin(angle), angle, 0.12 * Math.cos(angle));
			dummy.scale.set(1.0, 1.0, 1.0);
			dummy.updateMatrix();
			trunkInst.setMatrixAt(i, dummy.matrix);

			dummy.position.set(tx + 0.4 * Math.cos(angle), 7.0, -(tz + 0.4 * Math.sin(angle)));
			dummy.rotation.set(0, angle, 0);
			dummy.scale.set(1.0, 1.0, 1.0);
			dummy.updateMatrix();
			frondInst.setMatrixAt(i, dummy.matrix);
		}
		trunkInst.castShadow = true;
		trunkInst.receiveShadow = true;
		frondInst.castShadow = true;
		this.legacyTerrainGroup.add(trunkInst);
		this.legacyTerrainGroup.add(frondInst);

		this.group.add(this.legacyTerrainGroup);
	}

	/**
	 * Replace procedural terrain mesh with server-authoritative organic heightmap grid.
	 * Constructs a smooth polar radial topology sampling the heightmap bilinearly,
	 * ensuring the shoreline is completely smooth and organic with zero pixelation/staircases.
	 */
	public applyRawHeightmap(elevations: Float32Array, resolution = 128): void {
		if (elevations.length < resolution * resolution) return;

		const extent = this.config.radius * 1.55;
		const rings = 48;
		const sectors = 144;
		const vertices: number[] = [];
		const colors: number[] = [];
		const indices: number[] = [];
		const maxHeight = Math.min(48, Math.max(16, this.config.radius * 0.22));

		// Precompute continuous organic shoreline radius for each sector
		const coastRadii = new Float32Array(sectors + 1);
		for (let j = 0; j <= sectors; j++) {
			const theta = (j / sectors) * Math.PI * 2;
			coastRadii[j] = findShorelineRadius(theta, extent * 0.95, elevations, resolution, extent);
		}

		for (let i = 0; i <= rings; i++) {
			const normR = i / rings; // 0.0 at peak to 1.0 at outer submerged shelf

			for (let j = 0; j <= sectors; j++) {
				const theta = (j / sectors) * Math.PI * 2;
				const rCoast = coastRadii[j];

				let currentR: number;
				let y: number;

				if (normR <= 0.85) {
					// Emergent landmass: from center peak to shoreline
					const t = normR / 0.85;
					currentR = t * rCoast;
					const worldLx = Math.cos(theta) * currentR;
					const worldLz = Math.sin(theta) * currentR;
					y = Math.max(
						0.05,
						sampleBilinearHeightmap(worldLx, worldLz, elevations, resolution, extent)
					);
				} else {
					// Submerged coastal shelf: slopes smoothly from 0.05m down to -1.8m
					const t = (normR - 0.85) / 0.15;
					currentR = rCoast * (1.0 + t * 0.15);
					y = 0.05 - t * 1.85;
				}

				const x = Math.cos(theta) * currentR;
				const z = -Math.sin(theta) * currentR;

				vertices.push(x, y, z);

				const vColor = sampleTerrainColor(y, maxHeight);
				colors.push(vColor.r, vColor.g, vColor.b);
			}
		}

		for (let i = 0; i < rings; i++) {
			for (let j = 0; j < sectors; j++) {
				const a = i * (sectors + 1) + j;
				const b = (i + 1) * (sectors + 1) + j;
				const c = (i + 1) * (sectors + 1) + (j + 1);
				const d = i * (sectors + 1) + (j + 1);

				if (i === 0) {
					indices.push(a, c, b);
				} else {
					indices.push(a, b, d);
					indices.push(d, b, c);
				}
			}
		}

		const newGeo = new THREE.BufferGeometry();
		newGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
		newGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
		newGeo.setIndex(indices);
		newGeo.computeVertexNormals();

		// Stylized crease-aware normals: velvety smooth slopes and plateaus, crisp cliff drops
		const creasedGeo = toCreasedNormals(newGeo, THREE.MathUtils.degToRad(42));
		newGeo.dispose();

		this.terrainMesh.geometry.dispose();
		this.terrainMesh.geometry = creasedGeo;
	}

	dispose(): void {
		if (this.legacyTerrainGroup) {
			this.group.remove(this.legacyTerrainGroup);
			this.legacyTerrainGroup = null;
		}
		if (this.proceduralGroup) {
			this.group.remove(this.proceduralGroup);
			this.proceduralGroup = null;
		}
		this.group.traverse((obj) => {
			if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
				obj.geometry.dispose();
				if (Array.isArray(obj.material)) {
					obj.material.forEach((m) => m.dispose());
				} else {
					obj.material?.dispose();
				}
			}
		});
	}
}
