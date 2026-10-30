import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { encodeCmdPortAction, PortActionType, Opcode } from './messages.js';
import { BinaryReader } from './binary.js';

describe('Cross-language protocol fixtures', () => {
	it('matches cmd_port_action.hex byte for byte', () => {
		const fixturePath = path.resolve('../docs/fixtures/cmd_port_action.hex');
		const hexString = fs.readFileSync(fixturePath, 'utf-8').trim();

		const expectedBytes = new Uint8Array(
			hexString.match(/.{1,2}/g)!.map((byte) => parseInt(byte, 16))
		);

		const buffer = encodeCmdPortAction({
			actionType: PortActionType.DepositGold,
			itemIdOrTargetId: 3,
			quantityOrAmount: 20
		});

		const actualBytes = new Uint8Array(buffer);
		expect(actualBytes.length).toBe(10);
		expect(actualBytes).toEqual(expectedBytes);

		// Test roundtrip decoding
		const reader = new BinaryReader(buffer);
		expect(reader.readU8()).toBe(Opcode.CmdPortAction);
		expect(reader.readU8()).toBe(PortActionType.DepositGold);
		expect(reader.readU32()).toBe(3);
		expect(reader.readU32()).toBe(20);
		expect(reader.isEOF()).toBe(true);
	});
});
