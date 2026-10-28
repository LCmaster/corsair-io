import { encodeCmdAuth, Opcode } from './messages.js';
import { decodeServerMessage, type ServerMessage } from './decoders.js';

export const ConnectionState = {
	Idle: 'idle',
	Connecting: 'connecting',
	Authenticating: 'authenticating',
	Connected: 'connected',
	Reconnecting: 'reconnecting',
	Closed: 'closed'
} as const;

export type ConnectionState = (typeof ConnectionState)[keyof typeof ConnectionState];

export interface SocketOptions {
	url: string;
	token?: string;
	protocolVersion?: number;
	maxReconnectAttempts?: number;
	initialBackoffMs?: number;
	maxBackoffMs?: number;
	wsFactory?: (url: string) => WebSocket;
	onMessage?: (msg: ServerMessage) => void;
	onStateChange?: (state: ConnectionState) => void;
}

export function calculateBackoff(
	attempt: number,
	baseMs = 1000,
	maxMs = 10000,
	jitterFactor = 0.2
): number {
	const exp = Math.min(maxMs, baseMs * Math.pow(2, attempt));
	if (jitterFactor <= 0) return exp;
	const jitter = exp * jitterFactor * (Math.random() * 2 - 1);
	return Math.min(maxMs, Math.max(baseMs, Math.round(exp + jitter)));
}

export class SocketManager {
	private state: ConnectionState = ConnectionState.Idle;
	private ws: WebSocket | null = null;
	private options: SocketOptions;
	private reconnectAttempts = 0;
	private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
	private isExplicitClose = false;

	constructor(options: SocketOptions) {
		this.options = {
			protocolVersion: 1,
			maxReconnectAttempts: 10,
			initialBackoffMs: 1000,
			maxBackoffMs: 10000,
			...options
		};
	}

	getState(): ConnectionState {
		return this.state;
	}

	private setState(newState: ConnectionState) {
		this.state = newState;
		this.options.onStateChange?.(newState);
	}

	connect(): void {
		if (
			this.state === ConnectionState.Connecting ||
			this.state === ConnectionState.Authenticating ||
			this.state === ConnectionState.Connected
		) {
			return;
		}

		this.isExplicitClose = false;
		this.setState(ConnectionState.Connecting);

		const factory = this.options.wsFactory || ((url: string) => new WebSocket(url));

		try {
			this.ws = factory(this.options.url);
			this.ws.binaryType = 'arraybuffer';

			this.ws.onopen = () => {
				this.setState(ConnectionState.Authenticating);
				// Send CmdAuth immediately
				const authPacket = encodeCmdAuth({
					protocolVersion: this.options.protocolVersion || 1,
					token: this.options.token || ''
				});
				this.ws?.send(authPacket);
			};

			this.ws.onmessage = (event: MessageEvent) => {
				if (event.data instanceof ArrayBuffer) {
					const msg = decodeServerMessage(event.data);
					if (msg) {
						if (this.state === ConnectionState.Authenticating && msg.type === 'welcome') {
							this.setState(ConnectionState.Connected);
							this.reconnectAttempts = 0;
						}
						this.options.onMessage?.(msg);
					}
				}
			};

			this.ws.onerror = () => {
				// Handled in onclose
			};

			this.ws.onclose = () => {
				this.ws = null;
				if (this.isExplicitClose) {
					this.setState(ConnectionState.Closed);
					return;
				}
				this.scheduleReconnect();
			};
		} catch (err) {
			this.scheduleReconnect();
		}
	}

	private scheduleReconnect(): void {
		const maxAttempts = this.options.maxReconnectAttempts ?? 10;
		if (this.reconnectAttempts >= maxAttempts) {
			this.setState(ConnectionState.Closed);
			return;
		}

		this.setState(ConnectionState.Reconnecting);
		const delay = calculateBackoff(
			this.reconnectAttempts,
			this.options.initialBackoffMs,
			this.options.maxBackoffMs
		);
		this.reconnectAttempts++;

		if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
		this.reconnectTimer = setTimeout(() => {
			this.connect();
		}, delay);
	}

	send(data: ArrayBuffer): void {
		if (this.state === ConnectionState.Connected && this.ws) {
			this.ws.send(data);
		}
	}

	disconnect(): void {
		this.isExplicitClose = true;
		if (this.reconnectTimer) {
			clearTimeout(this.reconnectTimer);
			this.reconnectTimer = null;
		}
		if (this.ws) {
			this.ws.close();
			this.ws = null;
		}
		this.setState(ConnectionState.Closed);
	}
}
