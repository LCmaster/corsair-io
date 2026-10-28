import { writable } from 'svelte/store';
import { ConnectionState } from '../network/socket.js';

export interface ConnectionStoreData {
	state: ConnectionState;
	ping: number;
	lastError: string | null;
}

export const connectionStore = writable<ConnectionStoreData>({
	state: ConnectionState.Idle,
	ping: 0,
	lastError: null
});

