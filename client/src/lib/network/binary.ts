const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/**
 * BinaryWriter provides little-endian serialization into an ArrayBuffer.
 */
export class BinaryWriter {
	private buffer: Uint8Array;
	private view: DataView;
	private offset: number = 0;

	constructor(initialCapacity = 256) {
		this.buffer = new Uint8Array(initialCapacity);
		this.view = new DataView(this.buffer.buffer);
	}

	private ensureCapacity(neededBytes: number): void {
		if (this.offset + neededBytes <= this.buffer.length) {
			return;
		}
		const newCap = Math.max(this.buffer.length * 2, this.offset + neededBytes);
		const newBuffer = new Uint8Array(newCap);
		newBuffer.set(this.buffer);
		this.buffer = newBuffer;
		this.view = new DataView(this.buffer.buffer);
	}

	writeU8(value: number): void {
		this.ensureCapacity(1);
		this.view.setUint8(this.offset, value);
		this.offset += 1;
	}

	writeI8(value: number): void {
		this.ensureCapacity(1);
		this.view.setInt8(this.offset, value);
		this.offset += 1;
	}

	writeU16(value: number): void {
		this.ensureCapacity(2);
		this.view.setUint16(this.offset, value, true);
		this.offset += 2;
	}

	writeI16(value: number): void {
		this.ensureCapacity(2);
		this.view.setInt16(this.offset, value, true);
		this.offset += 2;
	}

	writeU32(value: number): void {
		this.ensureCapacity(4);
		this.view.setUint32(this.offset, value, true);
		this.offset += 4;
	}

	writeI32(value: number): void {
		this.ensureCapacity(4);
		this.view.setInt32(this.offset, value, true);
		this.offset += 4;
	}

	writeF32(value: number): void {
		if (!Number.isFinite(value)) {
			throw new Error(`cannot write non-finite float: ${value}`);
		}
		this.ensureCapacity(4);
		this.view.setFloat32(this.offset, value, true);
		this.offset += 4;
	}

	writeBytes(bytes: Uint8Array): void {
		this.ensureCapacity(bytes.length);
		this.buffer.set(bytes, this.offset);
		this.offset += bytes.length;
	}

	writeStringU8(str: string): void {
		const bytes = textEncoder.encode(str);
		if (bytes.length > 255) {
			throw new Error(`string length ${bytes.length} exceeds max length 255`);
		}
		this.writeU8(bytes.length);
		this.writeBytes(bytes);
	}

	writeFixedString(str: string, fixedLength: number): void {
		const bytes = textEncoder.encode(str);
		this.ensureCapacity(fixedLength);
		const copyLen = Math.min(bytes.length, fixedLength);
		this.buffer.set(bytes.subarray(0, copyLen), this.offset);
		// Zero-fill remainder
		for (let i = copyLen; i < fixedLength; i++) {
			this.buffer[this.offset + i] = 0;
		}
		this.offset += fixedLength;
	}

	toBuffer(): ArrayBuffer {
		return this.buffer.buffer.slice(0, this.offset) as ArrayBuffer;
	}

	get length(): number {
		return this.offset;
	}
}

/**
 * BinaryReader provides bounds-checked little-endian deserialization from an ArrayBuffer.
 */
export class BinaryReader {
	private view: DataView;
	private offset: number = 0;

	constructor(buffer: ArrayBuffer | Uint8Array) {
		if (buffer instanceof Uint8Array) {
			this.view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
		} else {
			this.view = new DataView(buffer);
		}
	}

	private assertAvailable(bytes: number): void {
		if (this.offset + bytes > this.view.byteLength) {
			throw new Error(
				`truncated buffer: requested ${bytes} bytes at offset ${this.offset}, total length is ${this.view.byteLength}`
			);
		}
	}

	readU8(): number {
		this.assertAvailable(1);
		const val = this.view.getUint8(this.offset);
		this.offset += 1;
		return val;
	}

	readI8(): number {
		this.assertAvailable(1);
		const val = this.view.getInt8(this.offset);
		this.offset += 1;
		return val;
	}

	readU16(): number {
		this.assertAvailable(2);
		const val = this.view.getUint16(this.offset, true);
		this.offset += 2;
		return val;
	}

	readI16(): number {
		this.assertAvailable(2);
		const val = this.view.getInt16(this.offset, true);
		this.offset += 2;
		return val;
	}

	readU32(): number {
		this.assertAvailable(4);
		const val = this.view.getUint32(this.offset, true);
		this.offset += 4;
		return val;
	}

	readI32(): number {
		this.assertAvailable(4);
		const val = this.view.getInt32(this.offset, true);
		this.offset += 4;
		return val;
	}

	readF32(): number {
		this.assertAvailable(4);
		const val = this.view.getFloat32(this.offset, true);
		this.offset += 4;
		return val;
	}

	readBytes(length: number): Uint8Array {
		this.assertAvailable(length);
		const slice = new Uint8Array(this.view.buffer, this.view.byteOffset + this.offset, length);
		this.offset += length;
		return slice;
	}

	readStringU8(): string {
		const len = this.readU8();
		const bytes = this.readBytes(len);
		return textDecoder.decode(bytes);
	}

	readFixedString(fixedLength: number): string {
		const bytes = this.readBytes(fixedLength);
		// Find null terminator if present
		let end = bytes.indexOf(0);
		if (end === -1) end = fixedLength;
		return textDecoder.decode(bytes.subarray(0, end));
	}

	isEOF(): boolean {
		return this.offset >= this.view.byteLength;
	}

	get remaining(): number {
		return Math.max(0, this.view.byteLength - this.offset);
	}
}
