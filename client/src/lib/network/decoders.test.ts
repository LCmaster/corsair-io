import { describe, it, expect } from 'vitest';
import {
	decodeServerMessage,
	type MsgWelcome,
	type MsgCombatEvent,
	type MsgWorldSnapshot
} from './decoders.js';
import { BinaryWriter } from './binary.js';
import { Opcode } from './messages.js';

describe('Server to Client Message Decoders', () => {
	it('decodes MsgWelcome (0x10)', () => {
		const writer = new BinaryWriter();
		writer.writeU8(Opcode.MsgWelcome);
		writer.writeU32(101); // playerId
		writer.writeU32(505); // shipId
		writer.writeU8(1); // role (1=Player)
		writer.writeU32(1000); // tick
		writer.writeF32(8000.0); // worldSize

		// Commodity count + names
		writer.writeU8(2);
		writer.writeStringU8('Molasses');
		writer.writeStringU8('Rum');

		// Island count + islands
		writer.writeU8(1);
		writer.writeU8(1); // id
		writer.writeF32(200.0); // x
		writer.writeF32(300.0); // z
		writer.writeF32(60.0); // radius
		writer.writeF32(150.0); // dockRadius
		writer.writeFixedString('Tortuga', 24);

		// Sandbar count + sandbars
		writer.writeU8(1);
		writer.writeF32(100.0); // x
		writer.writeF32(150.0); // z
		writer.writeF32(80.0); // radius

		const msg = decodeServerMessage(writer.toBuffer()) as MsgWelcome;
		expect(msg.type).toBe('welcome');
		expect(msg.playerId).toBe(101);
		expect(msg.shipId).toBe(505);
		expect(msg.role).toBe(1);
		expect(msg.tick).toBe(1000);
		expect(msg.worldSize).toBe(8000.0);
		expect(msg.commodities).toEqual(['Molasses', 'Rum']);
		expect(msg.islands.length).toBe(1);
		expect(msg.islands[0].name).toBe('Tortuga');
		expect(msg.sandbars.length).toBe(1);
		expect(msg.sandbars[0].radius).toBe(80.0);
	});

	it('decodes MsgCombatEvent (0x12)', () => {
		const writer = new BinaryWriter();
		writer.writeU8(Opcode.MsgCombatEvent);
		writer.writeU8(2); // eventType (2=hit)
		writer.writeU32(10); // sourceId
		writer.writeU32(20); // targetId
		writer.writeF32(120.5); // x
		writer.writeF32(-45.0); // z
		writer.writeU32(50); // gold
		writer.writeU16(2); // wood

		const msg = decodeServerMessage(writer.toBuffer()) as MsgCombatEvent;
		expect(msg.type).toBe('combatEvent');
		expect(msg.eventType).toBe(2);
		expect(msg.sourceId).toBe(10);
		expect(msg.targetId).toBe(20);
		expect(msg.x).toBeCloseTo(120.5, 4);
		expect(msg.z).toBeCloseTo(-45.0, 4);
		expect(msg.gold).toBe(50);
		expect(msg.wood).toBe(2);
	});

	it('decodes MsgWorldSnapshot (0x11)', () => {
		const writer = new BinaryWriter();
		writer.writeU8(Opcode.MsgWorldSnapshot);
		writer.writeU32(500); // tick
		writer.writeU32(42); // ackInputSeq

		// Self State
		writer.writeU32(505); // controlledShipId
		writer.writeU8(1); // role
		writer.writeU8(1); // canFireCannon
		writer.writeU32(150); // personalGold
		writer.writeU32(1000); // bankedGold
		writer.writeU32(0); // myBounty
		writer.writeU32(200); // shipGoldChest
		writer.writeU16(5); // sharedWood
		writer.writeU16(10); // holdUsed
		writer.writeU16(25); // holdMax
		writer.writeU8(1); // vesselClass (Sloop)
		writer.writeU8(0); // anchorState (Sailing)
		writer.writeU16(0); // anchorTimerMs
		writer.writeU16(0); // myCannonReloadMs
		writer.writeU16(0); // myHookCooldownMs

		// Ships count + 1 ship
		writer.writeU16(1);
		writer.writeU32(505); // id
		writer.writeF32(100.0); // x
		writer.writeF32(200.0); // z
		writer.writeF32(0.5); // yaw
		writer.writeF32(8.5); // speed
		writer.writeU16(180); // hp
		writer.writeU16(200); // maxHp
		writer.writeU8(1); // vesselClass
		writer.writeU8(0); // anchorState

		// Projectiles count + 0
		writer.writeU16(0);

		// Crates count + 0
		writer.writeU16(0);

		const msg = decodeServerMessage(writer.toBuffer()) as MsgWorldSnapshot;
		expect(msg.type).toBe('worldSnapshot');
		expect(msg.tick).toBe(500);
		expect(msg.ackInputSeq).toBe(42);
		expect(msg.selfState.controlledShipId).toBe(505);
		expect(msg.selfState.holdUsed).toBe(10);
		expect(msg.ships.length).toBe(1);
		expect(msg.ships[0].hp).toBe(180);
	});

	it('returns null on unknown opcode without throwing', () => {
		const buffer = new Uint8Array([0xfe, 0x00, 0x00]).buffer;
		expect(decodeServerMessage(buffer)).toBeNull();
	});

	it('handles truncated packets gracefully without unhandled exception', () => {
		const buffer = new Uint8Array([Opcode.MsgCombatEvent, 0x01]).buffer;
		expect(() => decodeServerMessage(buffer)).toThrow(/truncated/);
	});
});

