import type { Bounds2D } from '../../core/types';
import { smootherstep, smoothstep, type TerrainPrimitive } from './base-primitive';

export interface PlateauConfig {
	id?: string;
	cx: number;
	cz: number;
	height: number;
	radiusX: number;
	radiusZ?: number;
	rotation?: number; // radians
	flatnessRatio?: number; // 0.3 - 0.8: inner portion that is completely flat
	edgeTransition?: 'smooth' | 'steep';
}

/**
 * Plateau / Mesa Primitive.
 * Creates a broad, relatively flat elevated region with a defined edge transition apron.
 */
export class PlateauPrimitive implements TerrainPrimitive {
	public readonly id: string;
	public readonly type = 'plateau';
	public readonly weight: number;

	public readonly cx: number;
	public readonly cz: number;
	public readonly height: number;
	public readonly radiusX: number;
	public readonly radiusZ: number;
	public readonly rotation: number;
	public readonly flatnessRatio: number;
	public readonly edgeTransition: 'smooth' | 'steep';

	private cosR: number;
	private sinR: number;
	private invRadiusX: number;
	private invRadiusZ: number;
	private maxRadius: number;

	constructor(config: PlateauConfig) {
		this.id = config.id ?? `plateau_${Math.round(config.cx)}_${Math.round(config.cz)}`;
		this.cx = config.cx;
		this.cz = config.cz;
		this.height = config.height;
		this.weight = config.height;
		this.radiusX = Math.max(10.0, config.radiusX);
		this.radiusZ = Math.max(10.0, config.radiusZ ?? config.radiusX);
		this.rotation = config.rotation ?? 0;
		this.flatnessRatio = Math.max(0.1, Math.min(0.9, config.flatnessRatio ?? 0.6));
		this.edgeTransition = config.edgeTransition ?? 'smooth';

		this.cosR = Math.cos(-this.rotation);
		this.sinR = Math.sin(-this.rotation);
		this.invRadiusX = 1.0 / this.radiusX;
		this.invRadiusZ = 1.0 / this.radiusZ;
		this.maxRadius = Math.max(this.radiusX, this.radiusZ);
	}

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

		// Inner flat tableland
		if (u <= this.flatnessRatio) {
			return this.height;
		}

		// Outer transition zone: t from 0 (inner flat edge) to 1 (outer footprint)
		const t = (u - this.flatnessRatio) / (1.0 - this.flatnessRatio);

		if (this.edgeTransition === 'steep') {
			// Sigmoid / steep drop
			const factor = 1.0 - smootherstep(0, 1, t);
			return this.height * factor;
		} else {
			const factor = 1.0 - smoothstep(0, 1, t);
			return this.height * factor;
		}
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
