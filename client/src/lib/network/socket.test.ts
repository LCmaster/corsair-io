import { describe, it, expect, vi } from 'vitest';
import { ConnectionState, calculateBackoff, SocketManager, type SocketOptions } from './socket.js';
import { Opcode } from './messages.js';

describe('calculateBackoff', () => {
	it('calculates exponential backoff with limits', () => {
		const b0 = calculateBackoff(0, 1000, 10000, 0); // attempt 0, no jitter
		expect(b0).toBe(1000);

		const b1 = calculateBackoff(1, 1000, 10000, 0); // attempt 1
		expect(b1).toBe(2000);

		const b2 = calculateBackoff(2, 1000, 10000, 0); // attempt 2
		expect(b2).toBe(4000);

		const b3 = calculateBackoff(3, 1000, 10000, 0); // attempt 3: 8000
		expect(b3).toBe(8000);

		const b4 = calculateBackoff(4, 1000, 10000, 0); // attempt 4: capped at max 10000
		expect(b4).toBe(10000);
	});
});

describe('SocketManager State Machine', () => {
	it('starts in idle state', () => {
		const socket = new SocketManager({ url: 'ws://localhost:8080/ws', token: 'test-token' });
		expect(socket.getState()).toBe(ConnectionState.Idle);
	});

	it('transitions to connecting and authenticating on connect', () => {
		let sentData: ArrayBuffer | null = null;
		const mockWs = {
			binaryType: 'arraybuffer',
			send: (data: ArrayBuffer) => {
				sentData = data;
			},
			close: vi.fn(),
			onopen: null as any,
			onmessage: null as any,
			onerror: null as any,
			onclose: null as any
		};

		const socket = new SocketManager({
			url: 'ws://localhost:8080/ws',
			token: 'my-jwt-token',
			wsFactory: () => mockWs as any
		});

		socket.connect();
		expect(socket.getState()).toBe(ConnectionState.Connecting);

		// Trigger onopen
		mockWs.onopen({} as any);
		expect(socket.getState()).toBe(ConnectionState.Authenticating);

		// Verify CmdAuth was sent
		expect(sentData).not.toBeNull();
		const view = new DataView(sentData!);
		expect(view.getUint8(0)).toBe(Opcode.CmdAuth);
		expect(view.getUint16(1, true)).toBe(1); // protocol version
	});

	it('transitions to connected when receiving MsgWelcome', () => {
		const mockWs = {
			binaryType: 'arraybuffer',
			send: vi.fn(),
			close: vi.fn(),
			onopen: null as any,
			onmessage: null as any,
			onerror: null as any,
			onclose: null as any
		};

		const socket = new SocketManager({
			url: 'ws://localhost:8080/ws',
			token: 'my-jwt-token',
			wsFactory: () => mockWs as any
		});

		socket.connect();
		mockWs.onopen({} as any);

		// Send fake welcome buffer (opcode 0x10)
		const welcomeBuf = new Uint8Array([
			Opcode.MsgWelcome,
			1,
			0,
			0,
			0, // playerId
			2,
			0,
			0,
			0, // shipId
			1, // role
			0,
			0,
			0,
			0, // tick
			0,
			0,
			0,
			0, // worldSize
			0, // goodCount
			0, // islandCount
			0 // sandbarCount
		]).buffer;

		mockWs.onmessage({ data: welcomeBuf } as any);
		expect(socket.getState()).toBe(ConnectionState.Connected);
	});

	it('transitions to closed on explicit disconnect', () => {
		const mockWs = {
			binaryType: 'arraybuffer',
			send: vi.fn(),
			close: vi.fn(),
			onopen: null as any,
			onmessage: null as any,
			onerror: null as any,
			onclose: null as any
		};

		const socket = new SocketManager({
			url: 'ws://localhost:8080/ws',
			token: 'my-jwt-token',
			wsFactory: () => mockWs as any
		});

		socket.connect();
		socket.disconnect();
		expect(socket.getState()).toBe(ConnectionState.Closed);
		expect(mockWs.close).toHaveBeenCalled();
	});
});
