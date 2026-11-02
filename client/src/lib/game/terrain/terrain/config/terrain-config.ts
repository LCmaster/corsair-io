export type ArchetypeId = 'TROPICAL_HIGHLANDS' | 'VOLCANIC' | 'LOWLAND' | 'RUGGED';

export interface TerrainArchetypeDefinition {
	id: ArchetypeId;
	name: string;
	description: string;
	defaultElevationRange: [number, number]; // [minHeight, maxHeight] in meters
	coastalSlopeWidth: number; // width in meters over which terrain rises from sea level
	baseElevationRatio: number; // baseline elevation as fraction of maxHeight
	peakDensity: number; // expected peak count scaling factor
	ridgeDensity: number;
	plateauDensity: number;
	valleyDensity: number;
	steepnessFactor: number; // 0.0 (rolling) to 1.0 (sheer cliffs)
	lowFrequencyNoiseScale: number;
	lowFrequencyNoiseStrength: number; // fraction of maxHeight
	minCoastlineMargin: number; // minimum distance in meters from coastline for peaks
}

export interface TerrainConfig {
	islandSeed: number;
	archetypeId: ArchetypeId;
	generatorVersion: number;
	profileId: string;
	profileVersion: number;
	elevationRange: [number, number];
	featureDensity: number; // 0.5 - 2.0 multiplier
	peakDensity: number;
	ridgeDensity: number;
	plateauDensity: number;
	valleyDensity: number;
	lowFrequencyVariationStrength: number;
	noiseScale: number;
	coastlineSafetyMargin: number;
}
