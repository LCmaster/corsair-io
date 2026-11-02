import type { Bounds2D, Point2D } from '../../core/types';
import { evaluateFalloff, type FalloffType, type TerrainPrimitive } from './base-primitive';
import { SimplexNoise2D } from '../../noise/simplex-noise';

export interface RidgeConfig {
	id?: string;
	start: Point2D;
	end: Point2D;
	height: number;
	width: number;
	curvature?: number; // perpendicular bend offset at midpoint
	falloff?: FalloffType;
	seed?: number;
}

/**
 * Ridge / Mountain Spine Primitive.
 * Creates an elongated elevated formation connecting two points with smooth endpoint tapering.
 */
export class RidgePrimitive implements TerrainPrimitive {
	public readonly id: string;
	public readonly type = 'ridge';
	public readonly weight: number;

	public readonly start: Point2D;
	public readonly end: Point2D;
	public readonly height: number;
	public readonly width: number;
	public readonly curvature: number;
	public readonly falloff: FalloffType;

	private spineDx: number;
	private spineDz: number;
	private spineLengthSq: number;
	private spineLength: number;
	private halfWidth: number;
	private invHalfWidth: number;
	private normPerpX: number;
	private normPerpZ: number;
	private noise: SimplexNoise2D | null = null;

	constructor(config: RidgeConfig) {
		this.id = config.id ?? `ridge_${Math.round(config.start[0])}_${Math.round(config.end[0])}`;
		this.start = [config.start[0], config.start[1]];
		this.end = [config.end[0], config.end[1]];
		this.height = config.height;
		this.weight = config.height;
		this.width = Math.max(10.0, config.width);
		this.halfWidth = this.width * 0.5;
		this.invHalfWidth = 1.0 / this.halfWidth;
		this.curvature = config.curvature ?? 0.0;
		this.falloff = config.falloff ?? 'smooth';

		this.spineDx = this.end[0] - this.start[0];
		this.spineDz = this.end[1] - this.start[1];
		this.spineLengthSq = this.spineDx * this.spineDx + this.spineDz * this.spineDz;
		this.spineLength = Math.sqrt(this.spineLengthSq);

		if (this.spineLength > 1e-4) {
			// Unit perpendicular normal
			this.normPerpX = -this.spineDz / this.spineLength;
			this.normPerpZ = this.spineDx / this.spineLength;
		} else {
			this.normPerpX = 0;
			this.normPerpZ = 1;
		}

		if (config.seed !== undefined) {
			this.noise = new SimplexNoise2D(config.seed);
		}
	}

	public evaluate(x: number, z: number): number {
		if (this.spineLengthSq < 1e-6) {
			return 0.0;
		}

		// Projection parameter t along the base chord [start, end]
		const px = x - this.start[0];
		const pz = z - this.start[1];
		const t = (px * this.spineDx + pz * this.spineDz) / this.spineLengthSq;

		// If past endpoints, outside the ridge spine
		if (t < -0.1 || t > 1.1) {
			return 0.0;
		}

		const clampedT = Math.max(0.0, Math.min(1.0, t));

		// Spine curvature offset (parabolic arch peaking at midpoint t = 0.5)
		const arch = 4.0 * clampedT * (1.0 - clampedT);
		const spineX = this.start[0] + clampedT * this.spineDx + this.normPerpX * this.curvature * arch;
		const spineZ = this.start[1] + clampedT * this.spineDz + this.normPerpZ * this.curvature * arch;

		// Distance from query point to spine point
		const perpDist = Math.hypot(x - spineX, z - spineZ);
		const uCross = perpDist * this.invHalfWidth;

		if (uCross >= 1.0) {
			return 0.0;
		}

		// Cross-sectional falloff
		const crossFactor = evaluateFalloff(uCross, this.falloff);

		// Longitudinal tapering at ends: smooth bell curve along chord
		const lengthFactor = Math.sin(clampedT * Math.PI);

		// Optional subtle noise along ridge crest
		let noiseMod = 1.0;
		if (this.noise) {
			noiseMod = 0.88 + 0.24 * (this.noise.noise2D(x * 0.03, z * 0.03) * 0.5 + 0.5);
		}

		return this.height * crossFactor * lengthFactor * noiseMod;
	}

	public getBounds(): Bounds2D {
		const minX = Math.min(this.start[0], this.end[0]) - this.halfWidth - Math.abs(this.curvature);
		const maxX = Math.max(this.start[0], this.end[0]) + this.halfWidth + Math.abs(this.curvature);
		const minZ = Math.min(this.start[1], this.end[1]) - this.halfWidth - Math.abs(this.curvature);
		const maxZ = Math.max(this.start[1], this.end[1]) + this.halfWidth + Math.abs(this.curvature);

		return {
			minX,
			minZ,
			maxX,
			maxZ,
			width: maxX - minX,
			height: maxZ - minZ
		};
	}

	public getInfluenceRadius(): number {
		return this.spineLength * 0.5 + this.halfWidth + Math.abs(this.curvature);
	}
}
