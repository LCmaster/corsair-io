import { describe, expect, it } from 'vitest';
import { EntityStore } from './entity_store';
import type { MsgWorldSnapshot } from '../network/decoders';

describe('EntityStore', () => {
	it('updates self state and upserts entities from snapshot', () => {
		const store = new EntityStore();

		const snapshot: MsgWorldSnapshot = {
			type: 'worldSnapshot',
			tick: 1,
			selfState: {
				shipId: 100,
				x: 10,
				z: 20,
				yaw: 0,
				speed: 5,
				health: 200,
				maxHealth: 200,
				wood: 25,
				gold: 500,
				flags: 0,
				controlledShipId: 100
			},
			ships: [
				{
					id: 101,
					x: 50,
					z: 120,
					yaw: 1.57,
					speed: 15,
					health: 200,
					maxHealth: 200,
					flags: 0
				}
			],
			projectiles: [{ id: 201, x: 55, z: 122, vx: 10, vz: 20, ownerId: 100 }],
			crates: [{ id: 301, x: 200, z: 300, value: 50 }]
		};

		store.applySnapshot(snapshot, 1000);

		const self = store.getSelfState();
		expect(self?.shipId).toBe(100);
		expect(self?.gold).toBe(500);
		expect(self?.wood).toBe(25);

		expect(store.getShips().size).toBe(1);
		expect(store.getShips().get(101)?.speed).toBe(15);

		expect(store.getProjectiles().size).toBe(1);
		expect(store.getCrates().size).toBe(1);
	});

	it('prunes entities that are removed or left AOI in subsequent snapshots', () => {
		const store = new EntityStore();

		const snap1: MsgWorldSnapshot = {
			type: 'worldSnapshot',
			tick: 1,
			selfState: {
				shipId: 100,
				x: 0,
				z: 0,
				yaw: 0,
				speed: 0,
				health: 200,
				maxHealth: 200,
				wood: 0,
				gold: 0,
				flags: 0,
				controlledShipId: 100
			},
			ships: [],
			projectiles: [{ id: 201, x: 10, z: 10, vx: 5, vz: 5, ownerId: 100 }],
			crates: [{ id: 301, x: 50, z: 50, value: 15 }]
		};

		store.applySnapshot(snap1, 1000);
		expect(store.getProjectiles().size).toBe(1);
		expect(store.getCrates().size).toBe(1);

		// Cannonball landed and crate was hooked in snap2
		const snap2: MsgWorldSnapshot = {
			...snap1,
			tick: 2,
			projectiles: [],
			crates: []
		};

		store.applySnapshot(snap2, 1050);
		expect(store.getProjectiles().size).toBe(0);
		expect(store.getCrates().size).toBe(0);
	});
});

describe('EntityStore world frame', () => {
	it('defaults to the 8000-unit world until the welcome message arrives', () => {
		const store = new EntityStore();
		expect(store.getWorldSize()).toBe(8000);
		store.setWorldSize(4000);
		expect(store.getWorldSize()).toBe(4000);
	});
});

describe('EntityStore terrain', () => {
	it('stores static islands and sandbars from the welcome message', () => {
		const store = new EntityStore();
		expect(store.getIslands()).toEqual([]);
		expect(store.getSandbars()).toEqual([]);

		store.setTerrain({
			islands: [{ id: 1, name: 'Port Royal', x: 2800, z: 3200, radius: 200, dockRadius: 400 }],
			sandbars: [{ id: 1, x: 4200, z: 3900, radius: 180 }]
		});

		expect(store.getIslands()).toHaveLength(1);
		expect(store.getIslands()[0].name).toBe('Port Royal');
		expect(store.getSandbars()[0].radius).toBe(180);
	});

	it('keeps terrain when snapshots arrive (terrain is not subject to AOI)', () => {
		const store = new EntityStore();
		store.setTerrain({
			islands: [{ id: 1, name: 'Tortuga', x: 5500, z: 4900, radius: 250, dockRadius: 450 }],
			sandbars: []
		});
		store.applySnapshot(
			{
				type: 'worldSnapshot',
				tick: 5,
				ackInputSeq: 0,
				selfState: {
					shipId: 1,
					x: 100,
					z: 100,
					yaw: 0,
					speed: 0,
					health: 200,
					maxHealth: 200,
					wood: 0,
					gold: 0,
					flags: 0
				},
				ships: [],
				projectiles: [],
				crates: []
			} as unknown as MsgWorldSnapshot,
			0
		);
		expect(store.getIslands()).toHaveLength(1);
	});

	it('detects dockable island proximity and evaluates self docked and combat lockout flags', () => {
		const store = new EntityStore();
		store.setTerrain({
			islands: [
				{ id: 1, name: 'Tortuga', x: 1000, z: 1000, radius: 150, dockRadius: 350 },
				{ id: 2, name: 'Port Royal', x: 3000, z: 3000, radius: 200, dockRadius: 400 }
			],
			sandbars: []
		});

		// 200m from Tortuga (inside 350m dock radius)
		const isle1 = store.getNearbyDockableIsland(1000, 1200);
		expect(isle1).not.toBeNull();
		expect(isle1?.name).toBe('Tortuga');

		// Far from both islands
		const isleFar = store.getNearbyDockableIsland(2000, 2000);
		expect(isleFar).toBeNull();

		// Apply snapshot with ShipFlagDocked (0x01) and ShipFlagInCombat (0x02)
		store.applySnapshot(
			{
				type: 'worldSnapshot',
				tick: 10,
				ackInputSeq: 1,
				selfState: {
					shipId: 42,
					x: 1000,
					z: 1200,
					yaw: 0,
					speed: 0,
					health: 200,
					maxHealth: 200,
					wood: 50,
					gold: 1500,
					flags: 0x01 | 0x02
				},
				ships: [],
				projectiles: [],
				crates: []
			} as unknown as MsgWorldSnapshot,
			100
		);

		expect(store.isSelfDocked()).toBe(true);
		expect(store.isSelfInCombat()).toBe(true);
	});

	it('loads unified world manifest and populates coastlines and sandbar polygons', async () => {
		const store = new EntityStore();

		// Mock global fetch for /api/world/manifest
		const mockManifest = {
			version: 1,
			worldSeed: 12345,
			worldSize: 6000,
			generatorVersion: 2,
			islands: [
				{
					id: 1,
					name: 'San Juan',
					x: 500,
					z: 500,
					radius: 120,
					archetype: 'crescent',
					seed: 999,
					coastline: [
						[-50, -50],
						[50, -50],
						[50, 50],
						[-50, 50]
					] as [number, number][],
					boundary: [
						[-80, -80],
						[80, -80],
						[80, 80],
						[-80, 80]
					] as [number, number][]
				}
			],
			sandbars: [
				{
					id: 10,
					x: 800,
					z: 800,
					radius: 60,
					archetype: 's_ridge',
					seed: 777,
					crestDepth: -0.75,
					edgeDepth: -2.5,
					polygon: [
						[-30, -10],
						[30, -10],
						[30, 10],
						[-30, 10]
					] as [number, number][]
				}
			]
		};

		const originalFetch = global.fetch;
		global.fetch = async (url: RequestInfo | URL) => {
			if (String(url).includes('/api/world/manifest')) {
				return {
					ok: true,
					json: async () => mockManifest
				} as Response;
			}
			return { ok: false } as Response;
		};

		try {
			const success = await store.loadWorldManifest();
			expect(success).toBe(true);
			expect(store.getWorldSize()).toBe(6000);
			expect(store.getIslands().length).toBe(1);
			expect(store.getIslands()[0].coastline?.length).toBe(4);
			expect(store.getIslands()[0].boundary?.length).toBe(4);
			expect(store.getIslands()[0].archetype).toBe('crescent');

			expect(store.getSandbars().length).toBe(1);
			expect(store.getSandbars()[0].polygon?.length).toBe(4);
			expect(store.getSandbars()[0].crestDepth).toBe(-0.75);
		} finally {
			global.fetch = originalFetch;
		}
	});
});
