import { describe, expect, it } from 'vitest';
import { EntityStore } from './entity_store';
import type { MsgWorldSnapshot } from '../network/decoders';

describe('EntityStore', () => {
	it('updates self state and upserts entities from snapshot', () => {
		const store = new EntityStore();

		const snapshot: MsgWorldSnapshot = {
			type: 'worldSnapshot',
			tick: 1,
			ackInputSeq: 42,
			selfState: {
				controlledShipId: 100,
				role: 1,
				canFireCannon: 1,
				personalGold: 500,
				bankedGold: 1000,
				myBounty: 0,
				shipGoldChest: 50,
				sharedWood: 25,
				holdUsed: 3,
				holdMax: 10,
				vesselClass: 1,
				anchorState: 0,
				anchorTimerMs: 0,
				myCannonReloadMs: 0,
				myHookCooldownMs: 0
			},
			ships: [
				{
					id: 101,
					x: 50,
					z: 120,
					yaw: 1.57,
					speed: 15,
					hp: 200,
					maxHp: 200,
					vesselClass: 1,
					anchorState: 0
				}
			],
			projectiles: [{ id: 201, x: 55, z: 122, targetX: 60, targetZ: 130 }],
			crates: [{ id: 301, x: 200, z: 300, gold: 50, wood: 10 }]
		};

		store.applySnapshot(snapshot, 1000);

		const self = store.getSelfState();
		expect(self?.controlledShipId).toBe(100);
		expect(self?.personalGold).toBe(500);
		expect(self?.sharedWood).toBe(25);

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
			ackInputSeq: 1,
			selfState: {
				controlledShipId: 100,
				role: 1,
				canFireCannon: 1,
				personalGold: 0,
				bankedGold: 0,
				myBounty: 0,
				shipGoldChest: 0,
				sharedWood: 0,
				holdUsed: 0,
				holdMax: 10,
				vesselClass: 1,
				anchorState: 0,
				anchorTimerMs: 0,
				myCannonReloadMs: 0,
				myHookCooldownMs: 0
			},
			ships: [],
			projectiles: [{ id: 201, x: 10, z: 10, targetX: 20, targetZ: 20 }],
			crates: [{ id: 301, x: 50, z: 50, gold: 10, wood: 5 }]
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
