import { writable } from 'svelte/store';
import { DEFAULT_SESSION, type SessionConfig, type IslandConfig } from './types.js';

export function calculateLocalFloorPrices(session: SessionConfig): Record<number, number> {
	const floorPrices: Record<number, number> = {};

	for (const commodity of session.commodities) {
		let minPrice = Infinity;
		for (const island of session.islands) {
			if (island.catalog.includes(commodity.id)) {
				const price = island.prices[commodity.id];
				if (typeof price === 'number' && price > 0 && price < minPrice) {
					minPrice = price;
				}
			}
		}
		if (minPrice !== Infinity) {
			floorPrices[commodity.id] = minPrice;
		}
	}

	return floorPrices;
}

export interface OverlapResult {
	islandA: IslandConfig;
	islandB: IslandConfig;
	distance: number;
	requiredDistance: number;
}

export function checkIslandOverlap(session: SessionConfig): OverlapResult[] {
	const overlaps: OverlapResult[] = [];
	const islands = session.islands;

	for (let i = 0; i < islands.length; i++) {
		for (let j = i + 1; j < islands.length; j++) {
			const a = islands[i];
			const b = islands[j];
			const dx = a.x - b.x;
			const dz = a.z - b.z;
			const dist = Math.hypot(dx, dz);
			const req = a.radius + b.radius;
			if (dist < req) {
				overlaps.push({
					islandA: a,
					islandB: b,
					distance: dist,
					requiredDistance: req
				});
			}
		}
	}

	return overlaps;
}

export const sessionStore = writable<SessionConfig>(JSON.parse(JSON.stringify(DEFAULT_SESSION)));
