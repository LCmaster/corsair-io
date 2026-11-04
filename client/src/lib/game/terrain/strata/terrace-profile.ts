import type { TerrainConfig } from '../terrain/config/terrain-config';
import { ARCHETYPE_DEFINITIONS } from '../terrain/config/archetypes';
import type { TerrainField } from '../terrain/terrain-field';
import { deriveSeed, PRNG } from '../core/random';

export const TIER_HEIGHT = 2.5;
export const MAX_COAST_OVERRUN = 3.0;

export type CoastalAffinityType = 'beach' | 'mixed' | 'cliffy';

export interface TierDefinition {
	tierIndex: number; // 0-based within riser
	rawHigh: number; // Raw heightfield elevation at this tier's top rim (contour level)
	rawLow: number; // Raw heightfield elevation at this tier's lower toe
	zBase: number; // Terraced world ground height at the base of this tier
	zTop: number; // Terraced world ground height at the top rim (zBase + 2.5)
}

export interface RiserDefinition {
	riserIndex: number;
	n: number; // Number of stacked 2.5m tiers (1..3)
	totalHeight: number; // n * 2.5m
	ledgeWidth: number; // Flat stepping ledge between stacked tiers (0.6..2.5m)
	rawStart: number; // Raw height where riser begins
	rawEnd: number; // Raw height where riser ends
	tiers: TierDefinition[];
}

export interface TerraceProfile {
	affinity: number; // [0, 1]
	affinityType: CoastalAffinityType;
	minSdfMargin: number; // SDF clipping threshold for contours
	risers: RiserDefinition[];
	totalTiers: number;
}

/**
 * Builds a deterministic, seeded terrace profile tailored to the island and archetype.
 */
export function buildTerraceProfile(
	config: TerrainConfig,
	field: TerrainField,
	seed: number = config.islandSeed
): TerraceProfile {
	const prng = new PRNG(deriveSeed(seed, 'terrace_profile'));

	const isLowland = config.archetypeId === 'LOWLAND';
	const isHighlands = config.archetypeId === 'TROPICAL_HIGHLANDS';
	const coastalSlopeWidth = ARCHETYPE_DEFINITIONS[config.archetypeId]?.coastalSlopeWidth ?? 25.0;

	// 1. Coastal Cliff Affinity
	const affinity = prng.next();
	let affinityType: CoastalAffinityType;
	let minSdfMargin: number;

	if (isLowland) {
		// Lowland islands are predominantly sandy beaches with very rare coastal cliffs
		affinityType = affinity > 0.85 ? 'mixed' : 'beach';
		minSdfMargin = affinityType === 'beach' ? coastalSlopeWidth * 0.7 : -MAX_COAST_OVERRUN;
	} else if (isHighlands) {
		if (affinity < 0.35) {
			affinityType = 'beach';
			minSdfMargin = coastalSlopeWidth * 0.55;
		} else if (affinity < 0.75) {
			affinityType = 'mixed';
			minSdfMargin = -MAX_COAST_OVERRUN;
		} else {
			affinityType = 'cliffy';
			minSdfMargin = -MAX_COAST_OVERRUN;
		}
	} else {
		// Other archetypes currently default to beach until their vertical slice
		affinityType = 'beach';
		minSdfMargin = coastalSlopeWidth * 0.6;
	}

	// 2. Decide Risers (cliff bands)
	const risers: RiserDefinition[] = [];
	const maxHeight = config.elevationRange[1];

	if (maxHeight < 3.0) {
		// Too low for any 2.5m tier
		return {
			affinity,
			affinityType,
			minSdfMargin,
			risers: [],
			totalTiers: 0
		};
	}

	let riserCount: number;
	if (isLowland) {
		riserCount = prng.next() < 0.6 ? 1 : 0;
	} else {
		// Tropical Highlands: 1 to 2 risers, occasionally 3 on large islands
		const roll = prng.next();
		riserCount = roll < 0.45 ? 1 : roll < 0.85 ? 2 : 3;
	}

	// Distribute risers across the raw elevation span
	// Raw base elevation begins around ~1.5 to 3.0m
	const rawBase = Math.max(1.5, field.config.elevationRange[0] + 1.0);
	const rawSpan = Math.max(4.0, maxHeight - rawBase);

	let currentTerracedZ = rawBase;
	let currentRawH = rawBase + prng.next() * 1.5;

	for (let r = 0; r < riserCount; r++) {
		// Tier count per riser: 1 to 2 tiers (occasional 3-tier bluff on highlands)
		let n: number;
		if (isLowland) {
			n = 1;
		} else {
			const nRoll = prng.next();
			n = nRoll < 0.55 ? 1 : nRoll < 0.88 ? 2 : 3;
		}

		// Ensure total riser elevation fits within maxHeight
		if (currentTerracedZ + n * TIER_HEIGHT >= maxHeight * 0.95) {
			n = 1;
			if (currentTerracedZ + TIER_HEIGHT >= maxHeight * 0.98) break;
		}

		// Variable seeded ledge width between stacked tiers (0.6m to 2.5m)
		const ledgeWidth = 0.6 + prng.next() * 1.9;

		const tiers: TierDefinition[] = [];
		const rawStepPerTier = Math.max(1.8, (rawSpan / (riserCount * 2.2))) / n;

		for (let t = 0; t < n; t++) {
			const rawLow = currentRawH;
			const rawHigh = rawLow + rawStepPerTier;
			const zBase = currentTerracedZ;
			const zTop = zBase + TIER_HEIGHT;

			tiers.push({
				tierIndex: t,
				rawLow,
				rawHigh,
				zBase,
				zTop
			});

			currentTerracedZ = zTop;
			currentRawH = rawHigh + 0.5; // Short transition interval
		}

		risers.push({
			riserIndex: r,
			n,
			totalHeight: n * TIER_HEIGHT,
			ledgeWidth,
			rawStart: tiers[0].rawLow,
			rawEnd: tiers[tiers.length - 1].rawHigh,
			tiers
		});

		// Flat plateau interval before next riser
		currentTerracedZ += 0.8 + prng.next() * 2.0;
		currentRawH += 2.0 + prng.next() * 3.5;
		if (currentRawH >= maxHeight * 0.85) break;
	}

	const totalTiers = risers.reduce((sum, r) => sum + r.n, 0);

	return {
		affinity,
		affinityType,
		minSdfMargin,
		risers,
		totalTiers
	};
}
