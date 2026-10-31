export interface IslandConfig {
	id: number;
	name: string;
	x: number;
	z: number;
	radius: number;
	dockRadius: number;
	catalog: number[]; // Commodity IDs traded at this port
	prices: Record<number, number>; // Commodity ID -> Price
	coastline?: [number, number][];
	boundary?: [number, number][];
}

export interface SandbarConfig {
	id: number;
	x: number;
	z: number;
	radius: number;
}

export interface CommodityConfig {
	id: number;
	name: string;
	defaultPrice: number;
}

export interface SessionConfig {
	worldSize: number;
	bankCap: number;
	shipwreckMinMinutes: number;
	shipwreckMaxMinutes: number;
	commodities: CommodityConfig[];
	islands: IslandConfig[];
	sandbars: SandbarConfig[];
}

export interface ValidationError {
	path: string;
	message: string;
}

export interface ValidationResponse {
	valid: boolean;
	errors: ValidationError[];
	floorPrices?: Record<number, number>;
}

export const DEFAULT_SESSION: SessionConfig = {
	worldSize: 8000,
	bankCap: 10000,
	shipwreckMinMinutes: 15,
	shipwreckMaxMinutes: 25,
	commodities: [
		{ id: 0, name: 'Molasses', defaultPrice: 40 },
		{ id: 1, name: 'Rum', defaultPrice: 120 },
		{ id: 2, name: 'Tobacco', defaultPrice: 70 }
	],
	islands: [
		{
			id: 1,
			name: 'Port Royal',
			x: 2800,
			z: 3200,
			radius: 200,
			dockRadius: 400,
			catalog: [0, 1, 2],
			prices: { 0: 40, 1: 120, 2: 70 }
		},
		{
			id: 2,
			name: 'Tortuga',
			x: 5500,
			z: 4900,
			radius: 250,
			dockRadius: 450,
			catalog: [0, 1, 2],
			prices: { 0: 110, 1: 60, 2: 150 }
		}
	],
	sandbars: [
		{ id: 1, x: 4200, z: 3900, radius: 180 },
		{ id: 2, x: 3500, z: 4600, radius: 220 }
	]
};
