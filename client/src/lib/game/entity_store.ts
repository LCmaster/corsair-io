import type {
	IslandData,
	SandbarData,
	MsgWorldSnapshot,
	MsgPortMarket,
	SelfState,
	ShipSnapshot,
	ProjectileSnapshot,
	CrateSnapshot
} from '../network/decoders';
import { SnapshotBuffer } from './snapshot_buffer';

export function pointInPolygon(px: number, pz: number, poly: [number, number][]): boolean {
	const n = poly.length;
	if (n < 3) return false;
	let inside = false;
	for (let i = 0; i < n; i++) {
		const j = (i - 1 + n) % n;
		const xi = poly[i][0], zi = poly[i][1];
		const xj = poly[j][0], zj = poly[j][1];
		const intersect = (zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi;
		if (intersect) inside = !inside;
	}
	return inside;
}

export class EntityStore {
	private selfState: SelfState | null = null;
	private lastAckInputSeq = 0;
	private currentTick = 0;
	private worldSize = 8000;

	// Static terrain from MsgWelcome. Not subject to the server detection radius.
	private islands: IslandData[] = [];
	private sandbars: SandbarData[] = [];

	private portMarket: MsgPortMarket | null = null;

	private readonly ships = new Map<number, ShipSnapshot>();
	private readonly projectiles = new Map<number, ProjectileSnapshot>();
	private readonly crates = new Map<number, CrateSnapshot>();

	private readonly snapshotBuffer: SnapshotBuffer;

	constructor(bufferOptions?: ConstructorParameters<typeof SnapshotBuffer>[0]) {
		this.snapshotBuffer = new SnapshotBuffer(bufferOptions);
	}

	applySnapshot(snapshot: MsgWorldSnapshot, arrivalTimeMs: number): void {
		this.currentTick = snapshot.tick;
		this.lastAckInputSeq = snapshot.ackInputSeq ?? 0;
		this.selfState = snapshot.selfState;

		// Feed snapshot buffer for smooth interpolated rendering (including self and other ships)
		const poses = [
			{
				id: snapshot.selfState.shipId,
				x: snapshot.selfState.x,
				z: snapshot.selfState.z,
				heading: snapshot.selfState.yaw,
				speed: snapshot.selfState.speed
			},
			...snapshot.ships.map((s) => ({
				id: s.id,
				x: s.x,
				z: s.z,
				heading: s.yaw,
				speed: s.speed
			}))
		];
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

	isSelfDocked(): boolean {
		return ((this.selfState?.flags ?? 0) & 0x01) !== 0;
	}

	isSelfInCombat(): boolean {
		return ((this.selfState?.flags ?? 0) & 0x02) !== 0;
	}

	getNearbyDockableIsland(shipX: number, shipZ: number): IslandData | null {
		for (const island of this.islands) {
			const dx = shipX - island.x;
			const dz = shipZ - island.z;
			if (island.boundary && island.boundary.length >= 3) {
				if (pointInPolygon(dx, dz, island.boundary)) {
					return island;
				}
			} else {
				if (dx * dx + dz * dz <= island.dockRadius * island.dockRadius) {
					return island;
				}
			}
		}
		return null;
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

	getActiveGoldenCrate(): CrateSnapshot | null {
		for (const crate of this.crates.values()) {
			if (crate.isGolden) {
				return crate;
			}
		}
		return null;
	}

	getBuffer(): SnapshotBuffer {
		return this.snapshotBuffer;
	}

	setWorldSize(size: number): void {
		this.worldSize = size;
	}

	getWorldSize(): number {
		return this.worldSize;
	}

	setTerrain(terrain: { islands: IslandData[]; sandbars: SandbarData[] }): void {
		this.islands = terrain.islands;
		this.sandbars = terrain.sandbars;
	}

	async loadIslandGeometries(onLoaded?: () => void): Promise<void> {
		if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
		let updated = false;
		for (const island of this.islands) {
			if (!island.coastline || island.coastline.length === 0) {
				try {
					const res = await fetch(`/api/islands/${island.id}/geometry`);
					if (res.ok) {
						const geo = await res.json();
						if (geo.coastline) island.coastline = geo.coastline;
						if (geo.boundary) island.boundary = geo.boundary;
						updated = true;
					}
				} catch {
					// Fallback gracefully
				}
			}
		}
		if (updated && onLoaded) {
			onLoaded();
		}
	}

	async loadSandbarGeometries(onLoaded?: () => void): Promise<void> {
		if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
		let updated = false;
		for (const sandbar of this.sandbars) {
			if (!sandbar.polygon || sandbar.polygon.length === 0) {
				try {
					const res = await fetch(`/api/sandbars/${sandbar.id}/geometry`);
					if (res.ok) {
						const geo = await res.json();
						if (geo.polygon) {
							sandbar.polygon = geo.polygon;
							updated = true;
						}
					}
				} catch {
					// Fallback gracefully
				}
			}
		}
		if (updated && onLoaded) {
			onLoaded();
		}
	}

	getIslands(): IslandData[] {
		return this.islands;
	}

	getSandbars(): SandbarData[] {
		return this.sandbars;
	}

	applyPortMarket(market: MsgPortMarket): void {
		this.portMarket = market;
	}

	getPortMarket(): MsgPortMarket | null {
		return this.portMarket;
	}

	clearPortMarket(): void {
		this.portMarket = null;
	}
}
