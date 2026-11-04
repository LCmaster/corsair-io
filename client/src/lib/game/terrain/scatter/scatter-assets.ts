import type { ScatterCategory } from './scatter-types';

export const PALM_ASSETS = [
	'Scatter_Palm_Cluster_Duo_01',
	'Scatter_Palm_Medium_Leaning_01',
	'Scatter_Palm_Medium_Sway_02',
	'Scatter_Palm_Small_Sprout_01',
	'Scatter_Palm_Tall_Curved_01',
	'Scatter_Palm_Tall_Straight_02'
] as const;

export const ROCK_SMALL_ASSETS = [
	'Scatter_Rock_Small_01_SplitLedge',
	'Scatter_Rock_Small_02_TallBoulder',
	'Scatter_Rock_Small_03_WideBoulder',
	'Scatter_Rock_Small_04_BlockStone',
	'Scatter_Rock_Small_05_WedgeStone',
	'Scatter_Rock_Small_06_FlatShard'
] as const;

export const ROCK_MED_ASSETS = [
	'Scatter_Rock_Med_01_Slabs',
	'Scatter_Rock_Med_02_Pillar',
	'Scatter_Rock_Med_03_ArchCluster',
	'Scatter_Rock_Med_04_SlantLedge',
	'Scatter_Rock_Med_05_PyramidCrag'
] as const;

export const ROCK_LARGE_ASSETS = [
	'Scatter_Rock_Large_01_Spire',
	'Scatter_Rock_Large_02_Massif',
	'Scatter_Rock_Large_03_TwinCrag',
	'Scatter_Rock_Large_04_StepRidge'
] as const;

export const GRASS_ASSETS = [
	'Scatter_Grass_Tuft_Small_01',
	'Scatter_Grass_Tuft_Small_02',
	'Scatter_Grass_Clump_Compact_01',
	'Scatter_Grass_Tuft_Fine_01',
	'Scatter_Grass_Patch_Wide_01',
	'Scatter_Grass_Clump_Lush_Dense_01',
	'Scatter_Grass_Wild_Tall_01',
	'Scatter_Grass_Spiky_Agave_01'
] as const;

export function cleanScatterAssetName(raw: string): string {
	// Strip trailing blender numbering like .001 or duplicate numbers
	return raw.replace(/\.\d+$/, '').replace(/_mesh$/, '');
}

export function classifyScatterCategory(assetName: string): ScatterCategory {
	const clean = cleanScatterAssetName(assetName);
	if (clean.includes('Palm_')) return 'palm';
	if (clean.includes('Rock_Small_')) return 'rockSmall';
	if (clean.includes('Rock_Med_')) return 'rockMed';
	if (clean.includes('Rock_Large_')) return 'rockLarge';
	if (clean.includes('Grass_')) return 'grass';
	return 'rockSmall';
}

export function getBaseFootprintRadius(category: ScatterCategory): number {
	switch (category) {
		case 'palm':
			return 1.4;
		case 'rockSmall':
			return 0.9;
		case 'rockMed':
			return 1.8;
		case 'rockLarge':
			return 3.0;
		case 'grass':
			return 0.5;
	}
}

