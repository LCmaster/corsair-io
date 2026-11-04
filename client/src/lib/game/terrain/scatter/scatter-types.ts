import type { Point2D } from '../core/types';

export type ScatterCategory = 'palm' | 'rockSmall' | 'rockMed' | 'rockLarge' | 'grass';
export type ScatterSurface = 'cap' | 'cliffFoot' | 'waterline' | 'base';

export interface ScatterInstance {
	id: string;
	assetName: string;
	category: ScatterCategory;
	surface: ScatterSurface;
	tierIndex: number;
	x: number;
	y: number; // World elevation at bottom pivot
	z: number;
	yawRad: number;
	pitchRad: number;
	rollRad: number;
	scale: number;
	footprintRadius: number;
}

export interface ScatterConfig {
	seed: number;
	palmDensity?: number; // Multiplier, 1.0 default
	rockDensity?: number; // Multiplier, 1.0 default
	grassDensity?: number; // Multiplier, 1.0 default
	palmScale?: number; // Base scale, 1.6 default
	enablePalms?: boolean;
	enableRocks?: boolean;
	enableGrass?: boolean;
	minEdgeMargin?: number; // Inset from cliff edge, meters (default 2.0)
	coastalMargin?: number; // Distance from coastline for beach apron slope (default 22.0)
}

export interface ScatterStats {
	totalInstances: number;
	palmsCount: number;
	rocksSmallCount: number;
	rocksMedCount: number;
	rocksLargeCount: number;
	grassCount: number;
	bySurface: {
		cap: number;
		cliffFoot: number;
		waterline: number;
		base: number;
	};
	drawCalls: number;
	generationTimeMs: number;
}

