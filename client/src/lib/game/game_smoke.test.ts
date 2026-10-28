import { describe, it, expect } from 'vitest';
import { encodeCmdAuth, encodeCmdInput, Opcode } from '$lib/network/messages.js';
import { EntityStore } from './entity_store.js';
import { InputController, InputFlag } from './input.js';

describe('Milestone 1 Game Integration & Smoke Test', () => {
	it('encodes CmdAuth and CmdInput and processes snapshots into EntityStore', () => {
		// 1. Client creates auth packet
		const authBuffer = encodeCmdAuth({
			protocolVersion: 1,
			token: 'test-jwt-token'
		});
		expect(authBuffer.byteLength).toBeGreaterThan(0);
		const authView = new DataView(authBuffer);
		expect(authView.getUint8(0)).toBe(Opcode.CmdAuth);

		// 2. Client samples input
		const inputCtrl = new InputController();
		inputCtrl.handleKeyDown('KeyW');
		inputCtrl.handleKeyDown('KeyD');
		inputCtrl.setFlag(InputFlag.FirePort, true);
		const inputPayload = inputCtrl.sampleCommand({
			aimYaw: 1.57,
			aimPitchDist: 180.0
		});

		expect(inputPayload.throttle).toBe(1);
		expect(inputPayload.rudder).toBe(1);
		expect(inputPayload.aimYaw).toBe(1.57);
		expect(inputPayload.flags).toBe(InputFlag.FirePort);

		const inputBuffer = encodeCmdInput(inputPayload);
		const inputView = new DataView(inputBuffer);
		expect(inputView.getUint8(0)).toBe(Opcode.CmdInput);

		// 3. EntityStore receives and synchronizes world snapshots
		const store = new EntityStore();

		store.applySnapshot(
			{
				type: 'worldSnapshot',
				tick: 100,
				ackInputSeq: 1,
				selfState: {
					controlledShipId: 42,
					role: 1,
					canFireCannon: 1,
					personalGold: 150,
					bankedGold: 500,
					myBounty: 0,
					shipGoldChest: 100,
					sharedWood: 20,
					holdUsed: 2,
					holdMax: 10,
					vesselClass: 1,
					anchorState: 0,
					anchorTimerMs: 0,
					myCannonReloadMs: 0,
					myHookCooldownMs: 0
				},
				ships: [
					{
						id: 42,
						x: 500,
						z: 600,
						yaw: 0.5,
						speed: 12.5,
						hp: 100,
						maxHp: 100,
						vesselClass: 1,
						anchorState: 0
					},
					{
						id: 88,
						x: 550,
						z: 650,
						yaw: 1.0,
						speed: 15.0,
						hp: 80,
						maxHp: 100,
						vesselClass: 1,
						anchorState: 0
					}
				],
				projectiles: [],
				crates: [
					{
						id: 999,
						x: 520,
						z: 620,
						gold: 10,
						wood: 5
					}
				]
			},
			1000
		);

		const self = store.getSelfState();
		expect(self?.controlledShipId).toBe(42);
		expect(self?.personalGold).toBe(150);
		expect(self?.sharedWood).toBe(20);

		expect(store.getShips().size).toBe(2);
		expect(store.getShips().get(42)?.speed).toBe(12.5);
		expect(store.getShips().get(88)?.speed).toBe(15.0);

		expect(store.getCrates().size).toBe(1);
		expect(store.getCrates().get(999)?.gold).toBe(10);
	});
});
