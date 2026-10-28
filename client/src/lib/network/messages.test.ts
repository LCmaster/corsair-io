import { describe, it, expect } from 'vitest';
import {
	Opcode,
	encodeCmdAuth,
	encodeCmdInput,
	encodeCmdPortAction,
	encodeCmdChat,
	encodeCmdSocial,
	PortActionType,
	SocialSubType
} from './messages.js';
import { BinaryReader } from './binary.js';

describe('Client to Server Message Encoders', () => {
	it('encodes CmdAuth (0x00)', () => {
		const buffer = encodeCmdAuth({
			protocolVersion: 1,
			token: 'test-jwt-token'
		});

		const reader = new BinaryReader(buffer);
		expect(reader.readU8()).toBe(Opcode.CmdAuth);
		expect(reader.readU16()).toBe(1);
		expect(reader.readStringU8()).toBe('test-jwt-token');
		expect(reader.isEOF()).toBe(true);
	});

	it('encodes CmdInput (0x01) with exact 15 bytes total payload', () => {
		// opcode (1) + seq (4) + throttle (1) + rudder (1) + aimYaw (4) + aimPitchDist (4) + flags (1) = 16 bytes frame
		const buffer = encodeCmdInput({
			seq: 1042,
			throttle: 1,
			rudder: -1,
			aimYaw: 1.5708,
			aimPitchDist: 250.0,
			flags: 0b00000001
		});

		expect(buffer.byteLength).toBe(1 + 15);

		const reader = new BinaryReader(buffer);
		expect(reader.readU8()).toBe(Opcode.CmdInput);
		expect(reader.readU32()).toBe(1042);
		expect(reader.readI8()).toBe(1);
		expect(reader.readI8()).toBe(-1);
		expect(reader.readF32()).toBeCloseTo(1.5708, 4);
		expect(reader.readF32()).toBeCloseTo(250.0, 4);
		expect(reader.readU8()).toBe(1);
		expect(reader.isEOF()).toBe(true);
	});

	it('encodes CmdPortAction (0x02) with exact 9 bytes payload (10 bytes frame)', () => {
		// opcode (1) + actionType (1) + itemIdOrTargetId (4) + quantityOrAmount (4) = 10 bytes frame
		const buffer = encodeCmdPortAction({
			actionType: PortActionType.BuyGood,
			itemIdOrTargetId: 3, // Rum
			quantityOrAmount: 20
		});

		expect(buffer.byteLength).toBe(1 + 9);

		const reader = new BinaryReader(buffer);
		expect(reader.readU8()).toBe(Opcode.CmdPortAction);
		expect(reader.readU8()).toBe(PortActionType.BuyGood);
		expect(reader.readU32()).toBe(3);
		expect(reader.readU32()).toBe(20);
		expect(reader.isEOF()).toBe(true);
	});

	it('encodes CmdChat (0x03)', () => {
		const buffer = encodeCmdChat({
			channel: 1, // Crew
			text: 'Ahoy, matey!'
		});

		const reader = new BinaryReader(buffer);
		expect(reader.readU8()).toBe(Opcode.CmdChat);
		expect(reader.readU8()).toBe(1);
		expect(reader.readStringU8()).toBe('Ahoy, matey!');
		expect(reader.isEOF()).toBe(true);
	});

	it('encodes CmdSocial (0x04) with exact 13 bytes payload (14 bytes frame)', () => {
		// opcode (1) + subType (1) + targetId (4) + tagOrData (8 bytes) = 14 bytes frame
		const data = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
		const buffer = encodeCmdSocial({
			subType: SocialSubType.AppointHelmsman,
			targetId: 42,
			tagOrData: data
		});

		expect(buffer.byteLength).toBe(1 + 13);

		const reader = new BinaryReader(buffer);
		expect(reader.readU8()).toBe(Opcode.CmdSocial);
		expect(reader.readU8()).toBe(SocialSubType.AppointHelmsman);
		expect(reader.readU32()).toBe(42);
		expect(reader.readBytes(8)).toEqual(data);
		expect(reader.isEOF()).toBe(true);
	});
});

