export interface CommodityMeta {
	id: number;
	name: string;
	icon: string;
}

export const COMMODITIES: Record<number, CommodityMeta> = {
	0: { id: 0, name: 'Sugar', icon: '🍬' },
	1: { id: 1, name: 'Coffee', icon: '☕' },
	2: { id: 2, name: 'Cocoa', icon: '🍫' },
	3: { id: 3, name: 'Tobacco', icon: '🍂' },
	4: { id: 4, name: 'Corn', icon: '🌽' },
	5: { id: 5, name: 'Rice', icon: '🍚' },
	6: { id: 6, name: 'Wheat', icon: '🌾' },
	7: { id: 7, name: 'Meat', icon: '🥩' },
	8: { id: 8, name: 'Spices', icon: '🌶️' },
	9: { id: 9, name: 'Vanilla', icon: '🌸' },
	10: { id: 10, name: 'Honey', icon: '🍯' },
	11: { id: 11, name: 'Rum', icon: '🍾' },
	12: { id: 12, name: 'Wine', icon: '🍷' },
	13: { id: 13, name: 'Ale', icon: '🍺' },
	14: { id: 14, name: 'Molasses', icon: '🍯' },
	15: { id: 15, name: 'Cotton', icon: '☁️' },
	16: { id: 16, name: 'Leather', icon: '👞' },
	17: { id: 17, name: 'Charcoal', icon: '🪵' },
	18: { id: 18, name: 'Silk', icon: '🧣' },
	19: { id: 19, name: 'Wool', icon: '🧶' },
	20: { id: 20, name: 'Carpet', icon: '🧶' },
	21: { id: 21, name: 'Ivory', icon: '🐘' },
	22: { id: 22, name: 'Perfume', icon: '🧪' },
	23: { id: 23, name: 'Incense', icon: '🕯️' },
	24: { id: 24, name: 'Gems', icon: '💎' }
};

export function getCommodityMeta(id: number): CommodityMeta {
	return COMMODITIES[id] ?? { id, name: `Good #${id}`, icon: '📦' };
}

export interface ShipVariantMeta {
	id: number;
	name: string;
	tier: string;
	baseHP: number;
	maxSpeed: number;
	cargoHold: number;
	cannons: number;
	baseCost: number;
	description: string;
}

export const SHIP_VARIANTS: ShipVariantMeta[] = [
	{
		id: 0,
		name: 'Sloop Scout',
		tier: 'Tier 1 Sloop',
		baseHP: 100,
		maxSpeed: 20.0,
		cargoHold: 16,
		cannons: 2,
		baseCost: 0,
		description: 'Agile single-masted reconnaissance vessel with high maneuverability.'
	},
	{
		id: 1,
		name: 'Sloop War',
		tier: 'Tier 1 Sloop',
		baseHP: 140,
		maxSpeed: 18.0,
		cargoHold: 20,
		cannons: 4,
		baseCost: 400,
		description: 'Up-gunned sloop sporting dual broadsides for harbor defense.'
	},
	{
		id: 2,
		name: 'Sloop Trader',
		tier: 'Tier 1 Sloop',
		baseHP: 120,
		maxSpeed: 16.0,
		cargoHold: 40,
		cannons: 2,
		baseCost: 500,
		description: 'Expanded cargo hold tailored for island-to-island commodity runs.'
	},
	{
		id: 3,
		name: 'Raider Brig',
		tier: 'Tier 2 Brigantine',
		baseHP: 220,
		maxSpeed: 17.0,
		cargoHold: 60,
		cannons: 4,
		baseCost: 1200,
		description: 'Twin-masted corsair predator equipped for sustained oceanic pursuit.'
	},
	{
		id: 4,
		name: 'Heavy Brig',
		tier: 'Tier 2 Brigantine',
		baseHP: 300,
		maxSpeed: 15.0,
		cargoHold: 80,
		cannons: 6,
		baseCost: 2000,
		description: 'Reinforced oak plating and 6 heavy cannons dominate coastal waters.'
	},
	{
		id: 5,
		name: 'War Galleon',
		tier: 'Tier 3 Galleon',
		baseHP: 450,
		maxSpeed: 13.0,
		cargoHold: 120,
		cannons: 8,
		baseCost: 4000,
		description: 'Three-masted fortress carrying 8 cannons with elevated gun decks.'
	},
	{
		id: 6,
		name: 'Trade Galleon',
		tier: 'Tier 3 Galleon',
		baseHP: 400,
		maxSpeed: 12.0,
		cargoHold: 200,
		cannons: 6,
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

