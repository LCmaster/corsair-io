import { describe, it, expect } from 'vitest';
import { BinaryReader, BinaryWriter } from './binary.js';

describe('BinaryWriter and BinaryReader', () => {
	it('encodes and decodes unsigned integers (u8, u16, u32) little-endian', () => {
		const writer = new BinaryWriter();
		writer.writeU8(0x42);
		writer.writeU16(0x1234);
		writer.writeU32(0x87654321);

		const buffer = writer.toBuffer();
		expect(buffer.byteLength).toBe(1 + 2 + 4);

		const reader = new BinaryReader(buffer);
		expect(reader.readU8()).toBe(0x42);
		expect(reader.readU16()).toBe(0x1234);
		expect(reader.readU32()).toBe(0x87654321);
		expect(reader.isEOF()).toBe(true);
	});

	it('encodes and decodes signed integers (i8, i16, i32) little-endian', () => {
		const writer = new BinaryWriter();
		writer.writeI8(-12);
		writer.writeI16(-1234);
		writer.writeI32(-100000);

		const reader = new BinaryReader(writer.toBuffer());
		expect(reader.readI8()).toBe(-12);
		expect(reader.readI16()).toBe(-1234);
		expect(reader.readI32()).toBe(-100000);
	});

	it('encodes and decodes 32-bit floats (f32) little-endian', () => {
		const writer = new BinaryWriter();
		writer.writeF32(3.14159);
		writer.writeF32(-128.5);

		const reader = new BinaryReader(writer.toBuffer());
		expect(reader.readF32()).toBeCloseTo(3.14159, 4);
		expect(reader.readF32()).toBeCloseTo(-128.5, 4);
	});

	it('rejects non-finite floats (NaN, +Infinity, -Infinity)', () => {
		const writer = new BinaryWriter();
		expect(() => writer.writeF32(NaN)).toThrow(/non-finite float/);
		expect(() => writer.writeF32(Infinity)).toThrow(/non-finite float/);
		expect(() => writer.writeF32(-Infinity)).toThrow(/non-finite float/);
	});

	it('encodes and decodes UTF-8 strings with u8 length prefix', () => {
		const writer = new BinaryWriter();
		writer.writeStringU8('Tortuga');

		const reader = new BinaryReader(writer.toBuffer());
		expect(reader.readStringU8()).toBe('Tortuga');
	});

	it('encodes and decodes fixed-length strings with zero-padding', () => {
		const writer = new BinaryWriter();
		writer.writeFixedString('Port Royal', 24);

		const reader = new BinaryReader(writer.toBuffer());
		expect(reader.readFixedString(24)).toBe('Port Royal');
	});

	it('throws on truncated read', () => {
		const buffer = new Uint8Array([0x01, 0x02]).buffer;
		const reader = new BinaryReader(buffer);
		expect(() => reader.readU32()).toThrow(/truncated buffer/);
	});

	it('throws on string exceeding maximum length', () => {
		const writer = new BinaryWriter();
		const longString = 'A'.repeat(300);
		expect(() => writer.writeStringU8(longString)).toThrow(/exceeds max length/);
	});
});

