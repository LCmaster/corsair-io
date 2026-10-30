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
		writer.writeU32(8000); // worldSize
		writer.writeU32(50000); // bankCap

		// Island count + islands
		writer.writeU8(1);
		writer.writeU8(1); // id
		writer.writeStringU8('Tortuga');
		writer.writeF32(200.0); // x
		writer.writeF32(300.0); // z
		writer.writeF32(60.0); // radius
		writer.writeF32(150.0); // dockRadius

		// Sandbar count + sandbars
		writer.writeU8(1);
		writer.writeU8(1); // id
		writer.writeF32(100.0); // x
		writer.writeF32(150.0); // z
		writer.writeF32(80.0); // radius

		const msg = decodeServerMessage(writer.toBuffer()) as MsgWelcome;
		expect(msg.type).toBe('welcome');
		expect(msg.playerId).toBe(101);
		expect(msg.shipId).toBe(505);
		expect(msg.role).toBe(1);
		expect(msg.tick).toBe(1000);
		expect(msg.worldSize).toBe(8000);
		expect(msg.bankCap).toBe(50000);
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

		// Self State
		writer.writeU32(505); // shipId
		writer.writeF32(100.0); // x
		writer.writeF32(200.0); // z
		writer.writeF32(0.5); // yaw
		writer.writeF32(8.5); // speed
		writer.writeU16(180); // health
		writer.writeU16(200); // maxHealth
		writer.writeU16(5); // wood
		writer.writeU32(150); // gold
		writer.writeU8(0); // flags

		// Ships count + 1 ship
		writer.writeU16(1);
		writer.writeU32(606); // id
		writer.writeF32(150.0); // x
		writer.writeF32(250.0); // z
		writer.writeF32(1.2); // yaw
		writer.writeF32(10.0); // speed
		writer.writeU16(200); // health
		writer.writeU16(200); // maxHealth
		writer.writeU8(0); // flags

		// Projectiles count + 0
		writer.writeU16(0);

		// Crates count: 2 (1 normal, 1 golden)
		writer.writeU16(2);
		// Normal crate
		writer.writeU32(101);
		writer.writeF32(50.0);
		writer.writeF32(75.0);
		writer.writeU32(25);
		writer.writeU8(0);
		// Golden crate
		writer.writeU32(102);
		writer.writeF32(400.0);
		writer.writeF32(600.0);
		writer.writeU32(8500);
		writer.writeU8(1);

		const msg = decodeServerMessage(writer.toBuffer()) as MsgWorldSnapshot;
		expect(msg.type).toBe('worldSnapshot');
		expect(msg.tick).toBe(500);
		expect(msg.selfState.shipId).toBe(505);
		expect(msg.selfState.wood).toBe(5);
		expect(msg.selfState.gold).toBe(150);
		expect(msg.ships.length).toBe(1);
		expect(msg.ships[0].health).toBe(200);
		expect(msg.crates.length).toBe(2);
		expect(msg.crates[0].id).toBe(101);
		expect(msg.crates[0].isGolden).toBe(false);
		expect(msg.crates[1].id).toBe(102);
		expect(msg.crates[1].isGolden).toBe(true);
		expect(msg.crates[1].value).toBe(8500);
	});

	it('decodes MsgPortMarket (0x14)', () => {
		const writer = new BinaryWriter();
		writer.writeU8(Opcode.MsgPortMarket);
		writer.writeU8(2); // islandId
		writer.writeU32(2500); // bankGold
		writer.writeU32(10000); // bankCap
		writer.writeU8(1); // variantId (Sloop War)
		writer.writeU8(1); // hullTier
		writer.writeU8(0); // riggingTier
		writer.writeU8(2); // cannonTier
		writer.writeU16(12); // cargoSlotsUsed
		writer.writeU16(20); // maxCargoSlots

		// Cargo count + items
		writer.writeU16(1);
		writer.writeU8(4); // commodityId
		writer.writeU16(12); // quantity

		// Catalog count + items
		writer.writeU16(2);
		writer.writeU8(1); // commodity 1
		writer.writeU16(40); // buyPrice
		writer.writeU16(34); // sellPrice
		writer.writeU8(4); // commodity 4
		writer.writeU16(70); // buyPrice
		writer.writeU16(59); // sellPrice

		writer.writeU16(5); // woodBuyPrice
		writer.writeU16(3); // woodSellPrice

		const msg = decodeServerMessage(writer.toBuffer());
		expect(msg).not.toBeNull();
		if (msg && msg.type === 'portMarket') {
			expect(msg.islandId).toBe(2);
			expect(msg.bankGold).toBe(2500);
			expect(msg.bankCap).toBe(10000);
			expect(msg.variantId).toBe(1);
			expect(msg.hullTier).toBe(1);
			expect(msg.riggingTier).toBe(0);
			expect(msg.cannonTier).toBe(2);
			expect(msg.cargoSlotsUsed).toBe(12);
			expect(msg.maxCargoSlots).toBe(20);
			expect(msg.cargo.length).toBe(1);
			expect(msg.cargo[0].commodityId).toBe(4);
			expect(msg.cargo[0].quantity).toBe(12);
			expect(msg.catalog.length).toBe(2);
			expect(msg.catalog[0].buyPrice).toBe(40);
			expect(msg.catalog[0].sellPrice).toBe(34);
			expect(msg.woodBuyPrice).toBe(5);
			expect(msg.woodSellPrice).toBe(3);
		}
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
