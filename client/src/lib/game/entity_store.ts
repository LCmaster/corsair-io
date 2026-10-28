import type {
	MsgWorldSnapshot,
	SelfState,
	ShipSnapshot,
	ProjectileSnapshot,
	CrateSnapshot
} from '../network/decoders';
import { SnapshotBuffer } from './snapshot_buffer';

export class EntityStore {
	private selfState: SelfState | null = null;
	private lastAckInputSeq = 0;
	private currentTick = 0;

	private readonly ships = new Map<number, ShipSnapshot>();
	private readonly projectiles = new Map<number, ProjectileSnapshot>();
	private readonly crates = new Map<number, CrateSnapshot>();

	private readonly snapshotBuffer: SnapshotBuffer;

	constructor(bufferOptions?: ConstructorParameters<typeof SnapshotBuffer>[0]) {
		this.snapshotBuffer = new SnapshotBuffer(bufferOptions);
	}

	applySnapshot(snapshot: MsgWorldSnapshot, arrivalTimeMs: number): void {
		this.currentTick = snapshot.tick;
		this.lastAckInputSeq = snapshot.ackInputSeq;
		this.selfState = snapshot.selfState;

		// Feed snapshot buffer for smooth interpolated rendering
		const poses = snapshot.ships.map((s) => ({
			id: s.id,
			x: s.x,
			z: s.z,
			heading: s.yaw,
			speed: s.speed
		}));
		this.snapshotBuffer.push({
			tick: snapshot.tick,
			timeMs: arrivalTimeMs,
			ships: poses
		});

		// Update active ships
		const activeShipIds = new Set<number>();
		for (const ship of snapshot.ships) {
			activeShipIds.add(ship.id);
			this.ships.set(ship.id, ship);
		}
		for (const id of this.ships.keys()) {
			if (!activeShipIds.has(id)) {
				this.ships.delete(id);
			}
		}

		// Update active projectiles
		const activeProjIds = new Set<number>();
		for (const proj of snapshot.projectiles) {
			activeProjIds.add(proj.id);
			this.projectiles.set(proj.id, proj);
		}
		for (const id of this.projectiles.keys()) {
			if (!activeProjIds.has(id)) {
				this.projectiles.delete(id);
			}
		}

		// Update active crates
		const activeCrateIds = new Set<number>();
		for (const crate of snapshot.crates) {
			activeCrateIds.add(crate.id);
			this.crates.set(crate.id, crate);
		}
		for (const id of this.crates.keys()) {
			if (!activeCrateIds.has(id)) {
				this.crates.delete(id);
			}
		}
	}

	getSelfState(): SelfState | null {
		return this.selfState;
	}

	getLastAckInputSeq(): number {
		return this.lastAckInputSeq;
	}

	getCurrentTick(): number {
		return this.currentTick;
	}

	getShips(): Map<number, ShipSnapshot> {
		return this.ships;
	}

	getProjectiles(): Map<number, ProjectileSnapshot> {
		return this.projectiles;
	}

	getCrates(): Map<number, CrateSnapshot> {
		return this.crates;
	}

	getBuffer(): SnapshotBuffer {
		return this.snapshotBuffer;
	}
}
