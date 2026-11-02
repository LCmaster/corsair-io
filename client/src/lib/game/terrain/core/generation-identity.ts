import type { GenerationIdentity, IslandSeeds } from './types';
import { deriveSeed } from './random';

export const CURRENT_GENERATOR_VERSION = 1;

/**
 * Creates a stable generation identity for an island.
 */
export function createGenerationIdentity(
	islandId: number,
	seed: number,
	profileId = 'TROPICAL_HIGHLANDS',
	profileVersion = 1,
	generatorVersion = CURRENT_GENERATOR_VERSION
): GenerationIdentity {
	return {
		islandId,
		seed,
		generatorVersion,
		profileId,
		profileVersion
	};
}

/**
 * Derives independent seeds for each visual generation subsystem.
 * Invariant: Changing settings in one subsystem does not perturb the pseudo-random stream of others.
 */
export function deriveSubsystemSeeds(identity: GenerationIdentity): IslandSeeds {
	const base = identity.seed ^ (identity.islandId * 73856093);
	return {
		terrain: deriveSeed(base, 'terrain'),
		geology: deriveSeed(base, 'geology'),
		vegetation: deriveSeed(base, 'vegetation'),
		shoreline: deriveSeed(base, 'shoreline'),
		decoration: deriveSeed(base, 'decoration')
	};
}
