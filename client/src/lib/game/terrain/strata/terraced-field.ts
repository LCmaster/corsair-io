import type { Bounds2D } from '../core/types';
import type { TerrainField } from '../terrain/terrain-field';
import type { TerraceProfile } from './terrace-profile';
import { smoothstep } from '../terrain/primitives/base-primitive';

/**
 * Continuous Terraced Elevation Field.
 * Wraps an authoritative continuous TerrainField with a monotonic step-plateau remap
 * so that plateau tops are level and cliff faces line up with the 2.5m strata pieces.
 */
export class TerracedTerrainField {
	public readonly baseField: TerrainField;
	public readonly profile: TerraceProfile;

	constructor(baseField: TerrainField, profile: TerraceProfile) {
		this.baseField = baseField;
		this.profile = profile;
	}

	public get config() {
		return this.baseField.config;
	}

	public get coastline() {
		return this.baseField.coastline;
	}

	public get descriptors() {
		return this.baseField.descriptors;
	}

	public get sdf() {
		return this.baseField.sdf;
	}

	public getBounds(): Bounds2D {
		return this.baseField.getBounds();
	}

	/**
	 * Remaps a raw heightfield elevation into a terraced elevation.
	 * Preserves sea-level and shoreline (returns 0 for h <= 0).
	 */
	public remapElevation(rawH: number): number {
		if (rawH <= 0.0) return 0.0;
		if (this.profile.risers.length === 0) return rawH;

		const firstRiser = this.profile.risers[0];
		// Below the first riser: smoothly scale from sea-level (0) up to first tier's zBase
		if (rawH < firstRiser.rawStart) {
			const t = Math.max(0.0, Math.min(1.0, rawH / firstRiser.rawStart));
			return t * firstRiser.tiers[0].zBase;
		}

		// Find where rawH falls relative to defined risers and tiers
		for (let r = 0; r < this.profile.risers.length; r++) {
			const riser = this.profile.risers[r];

			// Inside this riser
			if (rawH <= riser.rawEnd) {
				for (const tier of riser.tiers) {
					if (rawH <= tier.rawHigh) {
						if (rawH < tier.rawLow) {
							// In between tiers within the same riser (flat ledge)
							return tier.zBase;
						}
						// Smooth step across this 2.5m tier
						const t = smoothstep(tier.rawLow, tier.rawHigh, rawH);
						return tier.zBase + t * (tier.zTop - tier.zBase);
					}
				}
				return riser.tiers[riser.tiers.length - 1].zTop;
			}

			// In between risers (flat or gently rising plateau)
			if (r < this.profile.risers.length - 1) {
				const nextRiser = this.profile.risers[r + 1];
				if (rawH < nextRiser.rawStart) {
					const prevTop = riser.tiers[riser.tiers.length - 1].zTop;
					const nextBase = nextRiser.tiers[0].zBase;
					const t = smoothstep(riser.rawEnd, nextRiser.rawStart, rawH);
					return prevTop + t * (nextBase - prevTop);
				}
			}
		}

		// Above all defined risers: plateau summit
		const lastRiser = this.profile.risers[this.profile.risers.length - 1];
		const lastTier = lastRiser.tiers[lastRiser.tiers.length - 1];
		const delta = rawH - lastRiser.rawEnd;
		return lastTier.zTop + delta * 0.35; // Gentle rolling crest above the top terrace
	}

	/**
	 * Samples the terraced height at local coordinates (x, z).
	 * Strictly respects ocean boundary (returns 0 when sdf <= 0).
	 */
	public sampleTerrainHeight(x: number, z: number): number {
		const rawH = this.baseField.sampleTerrainHeight(x, z);
		if (rawH <= 0.0) return 0.0;

		return this.remapElevation(rawH);
	}

	/**
	 * Rasterizes the terraced field onto a 2D regular grid.
	 */
	public evaluateGrid(resolution = 128) {
		const rawGrid = this.baseField.evaluateGrid(resolution);
		const terracedElevations = new Float32Array(rawGrid.elevations.length);

		for (let i = 0; i < rawGrid.elevations.length; i++) {
			terracedElevations[i] = this.remapElevation(rawGrid.elevations[i]);
		}

		return {
			...rawGrid,
			elevations: terracedElevations,
			rawElevations: rawGrid.elevations
		};
	}
}
