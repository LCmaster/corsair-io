import type { ArchetypeId, TerrainArchetypeDefinition, TerrainConfig } from './terrain-config';

export const ARCHETYPE_DEFINITIONS: Record<ArchetypeId, TerrainArchetypeDefinition> = {
	TROPICAL_HIGHLANDS: {
		id: 'TROPICAL_HIGHLANDS',
		name: 'Tropical Highlands',
		description: 'Lush elevated plateaus, rolling green terraces, and a prominent inland summit.',
		defaultElevationRange: [1.0, 32.0],
		coastalSlopeWidth: 28.0,
		baseElevationRatio: 0.15,
		peakDensity: 1.0,
		ridgeDensity: 1.0,
		plateauDensity: 1.4,
		valleyDensity: 0.6,
		steepnessFactor: 0.45,
		lowFrequencyNoiseScale: 0.015,
		lowFrequencyNoiseStrength: 0.12,
		minCoastlineMargin: 20.0
	},
	VOLCANIC: {
		id: 'VOLCANIC',
		name: 'Volcanic Spire & Caldera',
		description: 'A dramatic central volcanic summit with radiating ridges, steep crags, and a caldera basin.',
		defaultElevationRange: [1.0, 46.0],
		coastalSlopeWidth: 20.0,
		baseElevationRatio: 0.12,
		peakDensity: 1.3,
		ridgeDensity: 1.5,
		plateauDensity: 0.3,
		valleyDensity: 0.8,
		steepnessFactor: 0.85,
		lowFrequencyNoiseScale: 0.02,
		lowFrequencyNoiseStrength: 0.18,
		minCoastlineMargin: 24.0
	},
	LOWLAND: {
		id: 'LOWLAND',
		name: 'Lowland Coral Atoll',
		description: 'Gentle rolling hills, expansive low sandy terrain, and broad interior plains.',
		defaultElevationRange: [0.5, 12.0],
		coastalSlopeWidth: 38.0,
		baseElevationRatio: 0.22,
		peakDensity: 0.6,
		ridgeDensity: 0.3,
		plateauDensity: 0.5,
		valleyDensity: 0.4,
		steepnessFactor: 0.2,
		lowFrequencyNoiseScale: 0.012,
		lowFrequencyNoiseStrength: 0.08,
		minCoastlineMargin: 16.0
	},
	RUGGED: {
		id: 'RUGGED',
		name: 'Rugged Mesas & Spines',
		description: 'Multiple craggy summits, connecting knife-edge ridges, and jagged elevation drops.',
		defaultElevationRange: [1.0, 38.0],
		coastalSlopeWidth: 18.0,
		baseElevationRatio: 0.1,
		peakDensity: 1.5,
		ridgeDensity: 1.6,
		plateauDensity: 0.7,
		valleyDensity: 1.1,
		steepnessFactor: 0.75,
		lowFrequencyNoiseScale: 0.022,
		lowFrequencyNoiseStrength: 0.15,
		minCoastlineMargin: 18.0
	}
};

/**
 * Creates a default serializable TerrainConfig for an island and archetype.
 */
export function createDefaultTerrainConfig(
	islandSeed: number,
	archetypeId: ArchetypeId = 'TROPICAL_HIGHLANDS',
	overrides: Partial<TerrainConfig> = {}
): TerrainConfig {
	const def = ARCHETYPE_DEFINITIONS[archetypeId] ?? ARCHETYPE_DEFINITIONS.TROPICAL_HIGHLANDS;

	return {
		islandSeed,
		archetypeId: def.id,
		generatorVersion: 1,
		profileId: `${def.id}_DEFAULT`,
		profileVersion: 1,
		elevationRange: overrides.elevationRange ?? [def.defaultElevationRange[0], def.defaultElevationRange[1]],
		featureDensity: overrides.featureDensity ?? 1.0,
		peakDensity: overrides.peakDensity ?? def.peakDensity,
		ridgeDensity: overrides.ridgeDensity ?? def.ridgeDensity,
		plateauDensity: overrides.plateauDensity ?? def.plateauDensity,
		valleyDensity: overrides.valleyDensity ?? def.valleyDensity,
		lowFrequencyVariationStrength: overrides.lowFrequencyVariationStrength ?? def.lowFrequencyNoiseStrength,
		noiseScale: overrides.noiseScale ?? def.lowFrequencyNoiseScale,
		coastlineSafetyMargin: overrides.coastlineSafetyMargin ?? def.minCoastlineMargin,
		...overrides
	};
}
