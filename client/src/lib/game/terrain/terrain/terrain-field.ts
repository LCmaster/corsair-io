import type { Bounds2D, CanonicalCoastline, ShapeDescriptors } from '../core/types';
import type { SignedDistanceField } from '../shape/signed-distance';
import type { TerrainConfig } from './config/terrain-config';
import { ARCHETYPE_DEFINITIONS } from './config/archetypes';
import { generateTerrainFeatures, type PlacedFeatures } from './feature-placement';
import { SimplexNoise2D } from '../noise/simplex-noise';
import { deriveSeed } from '../core/random';
import { smoothstep } from './primitives/base-primitive';
import { isPointInPolygon } from '../shape/spatial-index';

/**
 * Continuous Visual Terrain Elevation Field.
 * Exposes the authoritative client-side terrain elevation sampling API.
 */
export class TerrainField {
	public readonly config: TerrainConfig;
	public readonly coastline: CanonicalCoastline;
	public readonly descriptors: ShapeDescriptors;
	public readonly sdf: SignedDistanceField;
	public readonly features: PlacedFeatures;

	private noise: SimplexNoise2D;
	private coastalSlopeWidth: number;
	private baseElevation: number;
	private maxHeight: number;
	private minHeight: number;
	private noiseStrength: number;
	private noiseScale: number;

	constructor(
		coastline: CanonicalCoastline,
		descriptors: ShapeDescriptors,
		sdf: SignedDistanceField,
		config: TerrainConfig
	) {
		this.coastline = coastline;
		this.descriptors = descriptors;
		this.sdf = sdf;
		this.config = config;

		const archetypeDef = ARCHETYPE_DEFINITIONS[config.archetypeId] ?? ARCHETYPE_DEFINITIONS.TROPICAL_HIGHLANDS;
		this.coastalSlopeWidth = archetypeDef.coastalSlopeWidth;
		this.minHeight = config.elevationRange[0];
		this.maxHeight = config.elevationRange[1];
		this.baseElevation = this.maxHeight * archetypeDef.baseElevationRatio;

		this.noiseStrength = this.maxHeight * config.lowFrequencyVariationStrength;
		this.noiseScale = config.noiseScale;

		// Deterministic low-frequency noise generator
		const noiseSeed = deriveSeed(config.islandSeed, 'low_frequency_noise');
		this.noise = new SimplexNoise2D(noiseSeed);

		// Place deterministic terrain primitives
		this.features = generateTerrainFeatures(coastline, descriptors, sdf, config);
	}

	/**
	 * Evaluates visual terrain elevation in meters at local coordinate (x, z).
	 * Invariant: Points outside the authoritative island boundary return 0.0 (sea level),
	 * never producing positive land outside the polygon.
	 */
	public sampleTerrainHeight(x: number, z: number): number {
		const d = this.sdf.getSignedDistance(x, z);

		// Strictly outside the authoritative island boundary (ocean domain)
		// By SDF definition, d <= 0 means point is outside or on boundary
		if (d <= 0.0) {
			return 0.0;
		}

		// 1. Coastal ramp up from sea level (h = 0 at coastline d = 0)
		const coastFactor = Math.min(1.0, d / this.coastalSlopeWidth);
		const baseRamp = smoothstep(0, 1, coastFactor) * this.baseElevation;

		// 2. Accumulate additive primitives (peaks, ridges, plateaus)
		let primitiveHeight = 0;
		const peaks = this.features.peaks;
		for (let i = 0; i < peaks.length; i++) {
			primitiveHeight += peaks[i].evaluate(x, z);
		}

		const ridges = this.features.ridges;
		for (let i = 0; i < ridges.length; i++) {
			primitiveHeight += ridges[i].evaluate(x, z);
		}

		const plateaus = this.features.plateaus;
		for (let i = 0; i < plateaus.length; i++) {
			primitiveHeight += plateaus[i].evaluate(x, z);
		}

		// 3. Subtract negative primitives (valleys / caldera basins)
		let valleyDepression = 0;
		const valleys = this.features.valleys;
		for (let i = 0; i < valleys.length; i++) {
			valleyDepression += valleys[i].evaluate(x, z);
		}

		// 4. Low-frequency natural terrain variation
		const noiseVal = this.noise.fbm2D(x * this.noiseScale, z * this.noiseScale, 3, 2.0, 0.5);
		const variation = noiseVal * this.noiseStrength * coastFactor; // Fades to 0 at shoreline

		// 5. Total composite elevation
		let total = baseRamp + primitiveHeight - valleyDepression + variation;

		// Clamp within valid land elevation
		total = Math.max(0.1, Math.min(this.maxHeight, total));

		return total;
	}

	/**
	 * Returns bounding box of island domain.
	 */
	public getBounds(): Bounds2D {
		return this.descriptors.bounds;
	}

	/**
	 * Rasterizes the continuous elevation field into a regular 2D Float32Array grid.
	 * Ready for subsequent M3 marching squares contour extraction.
	 *
	 * @param resolution Grid resolution (e.g. 128 for 128x128)
	 */
	public evaluateGrid(resolution = 128): {
		elevations: Float32Array;
		resolution: number;
		minX: number;
		minZ: number;
		cellSize: number;
	} {
		const bounds = this.descriptors.bounds;
		const extent = Math.max(bounds.width, bounds.height) * 0.55;
		const [cx, cz] = this.descriptors.centroid;
		const minX = cx - extent;
		const minZ = cz - extent;
		const cellSize = (extent * 2.0) / (resolution - 1);

		const grid = new Float32Array(resolution * resolution);

		for (let r = 0; r < resolution; r++) {
			const z = minZ + r * cellSize;
			for (let c = 0; c < resolution; c++) {
				const x = minX + c * cellSize;
				grid[r * resolution + c] = this.sampleTerrainHeight(x, z);
			}
		}

		return {
			elevations: grid,
			resolution,
			minX,
			minZ,
			cellSize
		};
	}
}
