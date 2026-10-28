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
});
