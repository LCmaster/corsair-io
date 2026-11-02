export interface CommodityMeta {
	id: number;
	name: string;
	icon: string;
	basePrice: number;
}

export const COMMODITIES: Record<number, CommodityMeta> = {
	0: { id: 0, name: 'Sugar', icon: '🍬', basePrice: 40 },
	1: { id: 1, name: 'Coffee', icon: '☕', basePrice: 55 },
	2: { id: 2, name: 'Cocoa', icon: '🍫', basePrice: 50 },
	3: { id: 3, name: 'Tobacco', icon: '🍂', basePrice: 70 },
	4: { id: 4, name: 'Corn', icon: '🌽', basePrice: 25 },
	5: { id: 5, name: 'Rice', icon: '🍚', basePrice: 30 },
	6: { id: 6, name: 'Wheat', icon: '🌾', basePrice: 35 },
	7: { id: 7, name: 'Meat', icon: '🥩', basePrice: 45 },
	8: { id: 8, name: 'Spices', icon: '🌶️', basePrice: 90 },
	9: { id: 9, name: 'Vanilla', icon: '🌸', basePrice: 85 },
	10: { id: 10, name: 'Honey', icon: '🍯', basePrice: 60 },
	11: { id: 11, name: 'Rum', icon: '🍾', basePrice: 120 },
	12: { id: 12, name: 'Wine', icon: '🍷', basePrice: 95 },
	13: { id: 13, name: 'Ale', icon: '🍺', basePrice: 50 },
	14: { id: 14, name: 'Molasses', icon: '🍯', basePrice: 40 },
	15: { id: 15, name: 'Cotton', icon: '☁️', basePrice: 65 },
	16: { id: 16, name: 'Leather', icon: '👞', basePrice: 75 },
	17: { id: 17, name: 'Charcoal', icon: '🪵', basePrice: 30 },
	18: { id: 18, name: 'Silk', icon: '🧣', basePrice: 140 },
	19: { id: 19, name: 'Wool', icon: '🧶', basePrice: 60 },
	20: { id: 20, name: 'Carpet', icon: '🧶', basePrice: 110 },
	21: { id: 21, name: 'Ivory', icon: '🐘', basePrice: 180 },
	22: { id: 22, name: 'Perfume', icon: '🧪', basePrice: 160 },
	23: { id: 23, name: 'Incense', icon: '🕯️', basePrice: 150 },
	24: { id: 24, name: 'Gems', icon: '💎', basePrice: 250 }
};

export function getCommodityMeta(id: number): CommodityMeta {
	return COMMODITIES[id] ?? { id, name: `Good #${id}`, icon: '📦', basePrice: 30 };
}

export interface ShipVariantMeta {
	id: number;
	name: string;
	tier: string;
	baseHP: number;
	maxSpeed: number;
	cargoHold: number;
	cannons: number;
	crewCapacity: number;
	baseCost: number;
	description: string;
}

export const SHIP_VARIANTS: ShipVariantMeta[] = [
	{
		id: 0,
		name: 'Survival Raft',
		tier: 'Tier 0 Raft',
		baseHP: 100,
		maxSpeed: 40.0,
		cargoHold: 16,
		cannons: 2,
		crewCapacity: 1,
		baseCost: 0,
		description: 'Makeshift driftwood raft with lashed logs and patched canvas sail.'
	},
	{
		id: 1,
		name: 'Reinforced Sloop',
		tier: 'Tier 1 Sloop',
		baseHP: 130,
		maxSpeed: 30.0,
		cargoHold: 24,
		cannons: 2,
		crewCapacity: 2,
		baseCost: 350,
		description: 'Durable reinforced timber hull with expanded hold for resilient trading runs.'
	},
	{
		id: 2,
		name: 'Raider Sloop',
		tier: 'Tier 1 Sloop',
		baseHP: 90,
		maxSpeed: 35.0,
		cargoHold: 12,
		cannons: 4,
		crewCapacity: 2,
		baseCost: 450,
		description:
			'Lightened aggressive corsair hunter built for high-speed interception and hit-and-run tactics.'
	},
	{
		id: 3,
		name: 'Raider Brig',
		tier: 'Tier 2 Brigantine',
		baseHP: 220,
		maxSpeed: 30.0,
		cargoHold: 60,
		cannons: 4,
		crewCapacity: 4,
		baseCost: 1200,
		description: 'Twin-masted corsair predator equipped for sustained oceanic pursuit.'
	},
	{
		id: 4,
		name: 'Heavy Brig',
		tier: 'Tier 2 Brigantine',
		baseHP: 300,
		maxSpeed: 26.0,
		cargoHold: 80,
		cannons: 6,
		crewCapacity: 4,
		baseCost: 2000,
		description: 'Reinforced oak plating and 6 heavy cannons dominate coastal waters.'
	},
	{
		id: 5,
		name: 'War Galleon',
		tier: 'Tier 3 Galleon',
		baseHP: 450,
		maxSpeed: 25.0,
		cargoHold: 120,
		cannons: 8,
		crewCapacity: 6,
		baseCost: 4000,
		description: 'Three-masted fortress carrying 8 cannons with elevated gun decks.'
	},
	{
		id: 6,
		name: 'Trade Galleon',
		tier: 'Tier 3 Galleon',
		baseHP: 400,
		maxSpeed: 22.0,
		cargoHold: 200,
		cannons: 6,
		crewCapacity: 6,
		baseCost: 5000,
		description: 'Colossal merchant sovereign boasting 200 cargo slots.'
	}
];

export interface UpgradeTrackMeta {
	track: number;
	name: string;
	icon: string;
	tiers: {
		tier: number;
		name: string;
		bonus: string;
		cost: number;
	}[];
}

export const UPGRADE_TRACKS: UpgradeTrackMeta[] = [
	{
		track: 0,
		name: 'Reinforced Hull',
		icon: '🛡️',
		tiers: [
			{ tier: 1, name: 'Copper Sheathing', bonus: '+20 Max HP', cost: 150 },
			{ tier: 2, name: 'Iron-Banded Oak', bonus: '+50 Max HP', cost: 400 },
			{ tier: 3, name: 'Fortified Citadel Plating', bonus: '+100 Max HP', cost: 1000 }
		]
	},
	{
		track: 1,
		name: 'Bespoke Rigging',
		icon: '⛵',
		tiers: [
			{ tier: 1, name: 'Silk-Weave Canvas', bonus: '+1.5 kt Top Speed', cost: 150 },
			{ tier: 2, name: 'Double-Block Halyards', bonus: '+3.0 kt Top Speed', cost: 400 },
			{ tier: 3, name: 'Storm Clipper Topsails', bonus: '+5.0 kt Top Speed', cost: 1000 }
		]
	},
	{
		track: 2,
		name: 'Master Cannons',
		icon: '💣',
		tiers: [
			{ tier: 1, name: 'Bored Cast Gun Barrels', bonus: '-10% Reload Cooldown', cost: 150 },
			{ tier: 2, name: 'Quick-Winch Carriages', bonus: '-25% Reload Cooldown', cost: 400 },
			{ tier: 3, name: 'Royal Arsenal Gunpowder', bonus: '-40% Reload Cooldown', cost: 1000 }
		]
	}
];
