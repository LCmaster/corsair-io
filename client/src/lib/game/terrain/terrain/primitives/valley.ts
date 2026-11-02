import type { Bounds2D } from '../../core/types';
import { evaluateFalloff, type FalloffType, type TerrainPrimitive } from './base-primitive';

export interface ValleyConfig {
	id?: string;
	cx: number;
	cz: number;
	depth: number; // In meters
	radiusX: number;
	radiusZ?: number;
	rotation?: number;
	falloff?: FalloffType;
}

/**
 * Valley / Basin Primitive.
 * Carves an organic depression or saddle between elevated landforms.
 */
export class ValleyPrimitive implements TerrainPrimitive {
	public readonly id: string;
	public readonly type = 'valley';
	public readonly weight: number;

	public readonly cx: number;
	public readonly cz: number;
	public readonly depth: number;
	public readonly radiusX: number;
	public readonly radiusZ: number;
	public readonly rotation: number;
	public readonly falloff: FalloffType;

	private cosR: number;
	private sinR: number;
	private invRadiusX: number;
	private invRadiusZ: number;
	private maxRadius: number;

	constructor(config: ValleyConfig) {
		this.id = config.id ?? `valley_${Math.round(config.cx)}_${Math.round(config.cz)}`;
		this.cx = config.cx;
		this.cz = config.cz;
		this.depth = config.depth;
		this.weight = config.depth;
		this.radiusX = Math.max(8.0, config.radiusX);
		this.radiusZ = Math.max(8.0, config.radiusZ ?? config.radiusX);
		this.rotation = config.rotation ?? 0;
		this.falloff = config.falloff ?? 'smooth';

		this.cosR = Math.cos(-this.rotation);
		this.sinR = Math.sin(-this.rotation);
		this.invRadiusX = 1.0 / this.radiusX;
		this.invRadiusZ = 1.0 / this.radiusZ;
		this.maxRadius = Math.max(this.radiusX, this.radiusZ);
	}

	/**
	 * Returns the positive depression depth in meters to be carved out.
	 */
	public evaluate(x: number, z: number): number {
		const dx = x - this.cx;
		const dz = z - this.cz;

		const lx = dx * this.cosR - dz * this.sinR;
		const lz = dx * this.sinR + dz * this.cosR;

		const nx = lx * this.invRadiusX;
		const nz = lz * this.invRadiusZ;
		const u = Math.sqrt(nx * nx + nz * nz);

		if (u >= 1.0) {
			return 0.0;
		}

		const factor = evaluateFalloff(u, this.falloff);
		return this.depth * factor;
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
