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
		expect(inputPayload.rudder).toBe(-1); // Starboard rudder from KeyD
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
				selfState: {
					shipId: 42,
					x: 500,
					z: 600,
					yaw: 0.5,
					speed: 12.5,
					health: 200,
					maxHealth: 200,
					wood: 20,
					gold: 150,
					flags: 0,
					controlledShipId: 42
				},
				ships: [
					{
						id: 88,
						x: 550,
						z: 650,
						yaw: 1.0,
						speed: 15.0,
						health: 80,
						maxHealth: 100,
						flags: 0
					}
				],
				projectiles: [],
				crates: [
					{
						id: 999,
						x: 520,
						z: 620,
						value: 10
					}
				]
			},
			1000
		);

		const self = store.getSelfState();
		expect(self?.shipId).toBe(42);
		expect(self?.gold).toBe(150);
		expect(self?.wood).toBe(20);

		expect(store.getShips().size).toBe(1);
		expect(store.getShips().get(88)?.speed).toBe(15.0);

		expect(store.getCrates().size).toBe(1);
		expect(store.getCrates().get(999)?.value).toBe(10);
	});
});
