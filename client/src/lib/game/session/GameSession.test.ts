import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GameSession } from './GameSession.svelte';
import { BinaryWriter } from '$lib/network/binary';
import { Opcode, ShipFlag } from '$lib/network/messages';

describe('GameSession', () => {
	let session: GameSession;

	beforeEach(() => {
		session = new GameSession();
	});

	it('initializes with default values', () => {
		expect(session.embarked).toBe(false);
		expect(session.isConnecting).toBe(false);
		expect(session.activeTool).toBe('cannon');
		expect(session.selfHp).toBe(200);
		expect(session.selfSpeed).toBe(0);
		expect(session.isDocked).toBe(false);
		expect(session.inCombat).toBe(false);
	});

	it('switches tools and notifies callbacks', () => {
		const onAimModeChange = vi.fn();
		session.callbacks.onAimModeChange = onAimModeChange;

		session.setTool('hook');
		expect(session.activeTool).toBe('hook');
		expect(onAimModeChange).toHaveBeenCalledWith('hook');

		session.toggleTool();
		expect(session.activeTool).toBe('cannon');
		expect(onAimModeChange).toHaveBeenCalledWith('cannon');
	});

	it('toggles camera and chart views', () => {
		expect(session.cameraMode).toBe('tactical');
		expect(session.toggleCamera()).toBe('chase');
		expect(session.cameraMode).toBe('chase');

		expect(session.chartOpen).toBe(false);
		session.toggleChart();
		expect(session.chartOpen).toBe(true);
	});

	it('handles welcome server message', () => {
		const onInitTerrain = vi.fn();
		session.callbacks.onInitTerrain = onInitTerrain;

		const writer = new BinaryWriter();
		writer.writeU8(Opcode.MsgWelcome);
		writer.writeU32(101); // playerId
		writer.writeU32(42); // shipId
		writer.writeU8(1); // role
		writer.writeU32(100); // tick
		writer.writeU32(4000); // worldSize
		writer.writeU32(50000); // bankCap
		writer.writeU8(0); // island count
		writer.writeU8(0); // sandbar count

		session.handleServerMessage(writer.toBuffer());

		expect(session.embarked).toBe(true);
		expect(session.selfShipId).toBe(42);
		expect(session.entityStore.getWorldSize()).toBe(4000);
		expect(onInitTerrain).toHaveBeenCalled();
	});

	it('updates ship telemetry from world snapshot', () => {
		const writer = new BinaryWriter();
		writer.writeU8(Opcode.MsgWorldSnapshot);
		writer.writeU32(100); // tick

		// Self State
		writer.writeU32(42); // shipId
		writer.writeF32(120.0); // x
		writer.writeF32(-340.0); // z
		writer.writeF32(1.57); // yaw
		writer.writeF32(12.5); // speed
		writer.writeU16(180); // health
		writer.writeU16(200); // maxHealth
		writer.writeU16(45); // wood
		writer.writeU32(1500); // gold
		writer.writeU8(ShipFlag.Docked); // flags

		// Entity counts
		writer.writeU16(0); // ships count
		writer.writeU16(0); // projectiles count
		writer.writeU16(0); // crates count

		session.handleServerMessage(writer.toBuffer());

		expect(session.selfSpeed).toBeCloseTo(12.5, 2);
		expect(session.selfHeading).toBeCloseTo(1.57, 2);
		expect(session.selfPos.x).toBeCloseTo(120, 2);
		expect(session.selfPos.z).toBeCloseTo(-340, 2);
		expect(session.selfHp).toBe(180);
		expect(session.selfGold).toBe(1500);
		expect(session.selfWood).toBe(45);
		expect(session.isDocked).toBe(true);
	});

	it('triggers loot popup notifications and auto-expires', () => {
		vi.useFakeTimers();

		session.triggerLootPopup(50, 10);
		expect(session.lootNotifications.length).toBe(1);
		expect(session.lootNotifications[0].text).toContain('+50 Gold');
		expect(session.lootNotifications[0].text).toContain('+10 Wood');

		vi.advanceTimersByTime(3000);
		expect(session.lootNotifications.length).toBe(0);

		vi.useRealTimers();
	});

	it('dispatches combat hit events to callbacks and triggers damage flash on self', () => {
		const onCannonHit = vi.fn();
		session.callbacks.onCannonHit = onCannonHit;
		session.selfShipId = 42;

		const writer = new BinaryWriter();
		writer.writeU8(Opcode.MsgCombatEvent);
		writer.writeU8(1); // eventType = CombatEventCannonHit
		writer.writeU32(10); // sourceId
		writer.writeU32(42); // targetId (self)
		writer.writeF32(50.0); // x
		writer.writeF32(-70.0); // z
		writer.writeU32(25); // gold
		writer.writeU16(0); // wood

		expect(session.isDamageFlash).toBe(false);
		session.handleServerMessage(writer.toBuffer());
		expect(onCannonHit).toHaveBeenCalledWith(50, -70, 25);
		expect(session.isDamageFlash).toBe(true);
	});

	it('handles ship repair triggering and combat repair tick messages', () => {
		const onShipRepair = vi.fn();
		session.callbacks.onShipRepair = onShipRepair;

		// Default state: hp=200, maxHp=200, wood=0
		session.selfHp = 200;
		session.selfMaxHp = 200;
		session.selfWood = 5;

		// Full health should reject repair
		expect(session.triggerRepair()).toBe(false);
		expect(session.lootNotifications.length).toBe(1);
		expect(session.lootNotifications[0].text).toContain('already at full integrity');

		// Damaged but no wood should reject
		session.selfHp = 100;
		session.selfWood = 0;
		expect(session.triggerRepair()).toBe(false);
		expect(session.lootNotifications[1].text).toContain('No wood planks');

		// Damaged with wood should succeed
		session.selfShipId = 42;
		session.selfWood = 3;
		expect(session.triggerRepair()).toBe(true);
		expect(session.repairCooldownMs).toBe(1000);

		// Cooldown prevents immediate re-trigger
		expect(session.triggerRepair()).toBe(false);

		// Receive CombatEventRepairTick from server
		const writer = new BinaryWriter();
		writer.writeU8(Opcode.MsgCombatEvent);
		writer.writeU8(5); // eventType = CombatEventRepairTick
		writer.writeU32(42); // sourceId
		writer.writeU32(42); // targetId (self)
		writer.writeF32(100.0); // x
		writer.writeF32(200.0); // z
		writer.writeU32(0); // gold
		writer.writeU16(1); // wood (1 wood consumed)

		session.handleServerMessage(writer.toBuffer());
		expect(onShipRepair).toHaveBeenCalledWith(100, 200, 10);
		const repairNotif = session.lootNotifications.find((n) => n.isRepair);
		expect(repairNotif).toBeDefined();
		expect(repairNotif?.text).toContain('+10 Hull HP (-1 Wood)');
	});
});
