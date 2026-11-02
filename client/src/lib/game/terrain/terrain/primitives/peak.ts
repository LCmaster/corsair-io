import type { Bounds2D } from '../../core/types';
import { evaluateFalloff, type FalloffType, type TerrainPrimitive } from './base-primitive';
import { SimplexNoise2D } from '../../noise/simplex-noise';

export interface PeakConfig {
	id?: string;
	cx: number;
	cz: number;
	height: number;
	radiusX: number;
	radiusZ?: number;
	rotation?: number; // radians
	falloff?: FalloffType;
	shapeNoiseScale?: number;
	shapeNoiseStrength?: number; // 0.0 - 0.3
	seed?: number;
}

/**
 * Peak / Mountain / Hill Primitive.
 * Creates an elevated summit with elliptical footprint and controllable falloff.
 */
export class PeakPrimitive implements TerrainPrimitive {
	public readonly id: string;
	public readonly type = 'peak';
	public readonly weight: number;

	public readonly cx: number;
	public readonly cz: number;
	public readonly height: number;
	public readonly radiusX: number;
	public readonly radiusZ: number;
	public readonly rotation: number;
	public readonly falloff: FalloffType;

	private cosR: number;
	private sinR: number;
	private invRadiusX: number;
	private invRadiusZ: number;
	private noise: SimplexNoise2D | null = null;
	private noiseScale: number;
	private noiseStrength: number;
	private maxRadius: number;

	constructor(config: PeakConfig) {
		this.id = config.id ?? `peak_${Math.round(config.cx)}_${Math.round(config.cz)}`;
		this.cx = config.cx;
		this.cz = config.cz;
		this.height = config.height;
		this.weight = config.height;
		this.radiusX = Math.max(5.0, config.radiusX);
		this.radiusZ = Math.max(5.0, config.radiusZ ?? config.radiusX);
		this.rotation = config.rotation ?? 0;
		this.falloff = config.falloff ?? 'smooth';

		this.cosR = Math.cos(-this.rotation);
		this.sinR = Math.sin(-this.rotation);
		this.invRadiusX = 1.0 / this.radiusX;
		this.invRadiusZ = 1.0 / this.radiusZ;
		this.maxRadius = Math.max(this.radiusX, this.radiusZ);

		this.noiseScale = config.shapeNoiseScale ?? 0.04;
		this.noiseStrength = config.shapeNoiseStrength ?? 0.0;

		if (config.seed !== undefined && this.noiseStrength > 0) {
			this.noise = new SimplexNoise2D(config.seed);
		}
	}

	public evaluate(x: number, z: number): number {
		const dx = x - this.cx;
		const dz = z - this.cz;

		// Rotate into local coordinate frame
		const lx = dx * this.cosR - dz * this.sinR;
		const lz = dx * this.sinR + dz * this.cosR;

		// Normalized elliptical distance
		const nx = lx * this.invRadiusX;
		const nz = lz * this.invRadiusZ;
		let u = Math.sqrt(nx * nx + nz * nz);

		if (u >= 1.0) {
			return 0.0;
		}

		// Shape perturbation along contour
		if (this.noise && this.noiseStrength > 0) {
			const nVal = this.noise.noise2D(x * this.noiseScale, z * this.noiseScale);
			u = Math.max(0, Math.min(1.0, u + nVal * this.noiseStrength));
		}

		const factor = evaluateFalloff(u, this.falloff);
		return this.height * factor;
	}

	public getBounds(): Bounds2D {
		return {
			minX: this.cx - this.maxRadius,
			minZ: this.cz - this.maxRadius,
			maxX: this.cx + this.maxRadius,
			maxZ: this.cz + this.maxRadius,
			width: this.maxRadius * 2,
			height: this.maxRadius * 2
		};
	}

	public getInfluenceRadius(): number {
		return this.maxRadius;
	}
}
