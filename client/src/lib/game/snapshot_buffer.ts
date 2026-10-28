import { interpolateAngle } from './math';

export interface ShipPose {
	id: number;
	x: number;
	z: number;
	heading: number;
	speed: number;
}

export interface TimedSnapshot {
	tick: number;
	timeMs: number;
	ships: ShipPose[];
}

export interface SnapshotBufferOptions {
	renderDelayMs?: number;
	snapDistanceThreshold?: number;
	maxCapacity?: number;
}

export class SnapshotBuffer {
	private readonly renderDelayMs: number;
	private readonly snapThresholdSq: number;
	private readonly maxCapacity: number;
	private readonly snapshots: TimedSnapshot[] = [];

	constructor(options?: SnapshotBufferOptions) {
		this.renderDelayMs = options?.renderDelayMs ?? 100;
		const snapDist = options?.snapDistanceThreshold ?? 80;
		this.snapThresholdSq = snapDist * snapDist;
		this.maxCapacity = options?.maxCapacity ?? 64;
	}

	push(snapshot: TimedSnapshot): boolean {
		if (this.snapshots.length > 0) {
			const latest = this.snapshots[this.snapshots.length - 1];
			if (snapshot.tick <= latest.tick) {
				return false; // Out of order or duplicate tick
			}
		}

		this.snapshots.push(snapshot);
		if (this.snapshots.length > this.maxCapacity) {
			this.snapshots.shift();
		}
		return true;
	}

	sample(renderTimeMs: number): { ships: ShipPose[] } | null {
		if (this.snapshots.length === 0) {
			return null;
		}

		if (this.snapshots.length === 1 || renderTimeMs <= this.snapshots[0].timeMs) {
			return { ships: this.snapshots[0].ships };
		}

		const latest = this.snapshots[this.snapshots.length - 1];
		if (renderTimeMs >= latest.timeMs) {
			return { ships: latest.ships };
		}

		// Find the two surrounding snapshots: prev <= renderTimeMs <= next
		let prevIndex = 0;
		for (let i = 0; i < this.snapshots.length - 1; i++) {
			if (
				renderTimeMs >= this.snapshots[i].timeMs &&
				renderTimeMs <= this.snapshots[i + 1].timeMs
			) {
				prevIndex = i;
				break;
			}
		}

		const prev = this.snapshots[prevIndex];
		const next = this.snapshots[prevIndex + 1];

		const span = next.timeMs - prev.timeMs;
		const alpha = span > 0 ? (renderTimeMs - prev.timeMs) / span : 0;

		const interpolatedShips: ShipPose[] = [];
		const nextShipMap = new Map<number, ShipPose>();
		for (const s of next.ships) {
			nextShipMap.set(s.id, s);
		}

		for (const p of prev.ships) {
			const n = nextShipMap.get(p.id);
			if (!n) {
				continue;
			}

			const dx = n.x - p.x;
			const dz = n.z - p.z;
			const distSq = dx * dx + dz * dz;

			// If position jump exceeds threshold, snap to destination
			if (distSq > this.snapThresholdSq) {
				interpolatedShips.push({ ...n });
			} else {
				interpolatedShips.push({
					id: p.id,
					x: p.x + dx * alpha,
					z: p.z + dz * alpha,
					heading: interpolateAngle(p.heading, n.heading, alpha),
					speed: p.speed + (n.speed - p.speed) * alpha
				});
			}
		}

		return { ships: interpolatedShips };
	}
}
