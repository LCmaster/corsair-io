import { BinaryReader } from './binary.js';
import { Opcode } from './messages.js';

export interface IslandData {
	id: number;
	x: number;
	z: number;
	radius: number;
	dockRadius: number;
	name: string;
}

export interface SandbarData {
	x: number;
	z: number;
	radius: number;
}

export interface MsgWelcome {
	type: 'welcome';
	playerId: number;
	shipId: number;
	role: number;
	tick: number;
	worldSize: number;
	commodities: string[];
	islands: IslandData[];
	sandbars: SandbarData[];
}

export interface MsgCombatEvent {
	type: 'combatEvent';
	eventType: number;
	sourceId: number;
	targetId: number;
	x: number;
	z: number;
	gold: number;
	wood: number;
}

export interface SelfState {
	controlledShipId: number;
	role: number;
	canFireCannon: number;
	personalGold: number;
	bankedGold: number;
	myBounty: number;
	shipGoldChest: number;
	sharedWood: number;
	holdUsed: number;
	holdMax: number;
	vesselClass: number;
	anchorState: number;
	anchorTimerMs: number;
	myCannonReloadMs: number;
	myHookCooldownMs: number;
}

export interface ShipSnapshot {
	id: number;
	x: number;
	z: number;
	yaw: number;
	speed: number;
	hp: number;
	maxHp: number;
	vesselClass: number;
	anchorState: number;
}

export interface ProjectileSnapshot {
	id: number;
	x: number;
	z: number;
	targetX: number;
	targetZ: number;
}

export interface CrateSnapshot {
	id: number;
	x: number;
	z: number;
	gold: number;
	wood: number;
}

export interface MsgWorldSnapshot {
	type: 'worldSnapshot';
	tick: number;
	ackInputSeq: number;
	selfState: SelfState;
	ships: ShipSnapshot[];
	projectiles: ProjectileSnapshot[];
	crates: CrateSnapshot[];
}

export type ServerMessage = MsgWelcome | MsgCombatEvent | MsgWorldSnapshot;

export function decodeServerMessage(buffer: ArrayBuffer | Uint8Array): ServerMessage | null {
	const reader = new BinaryReader(buffer);
	const opcode = reader.readU8();

	switch (opcode) {
		case Opcode.MsgWelcome:
			return decodeMsgWelcome(reader);
		case Opcode.MsgCombatEvent:
			return decodeMsgCombatEvent(reader);
		case Opcode.MsgWorldSnapshot:
			return decodeMsgWorldSnapshot(reader);
		default:
			return null;
	}
}

function decodeMsgWelcome(reader: BinaryReader): MsgWelcome {
	const playerId = reader.readU32();
	const shipId = reader.readU32();
	const role = reader.readU8();
	const tick = reader.readU32();
	const worldSize = reader.readF32();

	const goodCount = reader.readU8();
	const commodities: string[] = [];
	for (let i = 0; i < goodCount; i++) {
		commodities.push(reader.readStringU8());
	}

	const islandCount = reader.readU8();
	const islands: IslandData[] = [];
	for (let i = 0; i < islandCount; i++) {
		islands.push({
			id: reader.readU8(),
			x: reader.readF32(),
			z: reader.readF32(),
			radius: reader.readF32(),
			dockRadius: reader.readF32(),
			name: reader.readFixedString(24)
		});
	}

	const sandbarCount = reader.readU8();
	const sandbars: SandbarData[] = [];
	for (let i = 0; i < sandbarCount; i++) {
		sandbars.push({
			x: reader.readF32(),
			z: reader.readF32(),
			radius: reader.readF32()
		});
	}

	return {
		type: 'welcome',
		playerId,
		shipId,
		role,
		tick,
		worldSize,
		commodities,
		islands,
		sandbars
	};
}

function decodeMsgCombatEvent(reader: BinaryReader): MsgCombatEvent {
	return {
		type: 'combatEvent',
		eventType: reader.readU8(),
		sourceId: reader.readU32(),
		targetId: reader.readU32(),
		x: reader.readF32(),
		z: reader.readF32(),
		gold: reader.readU32(),
		wood: reader.readU16()
	};
}

function decodeMsgWorldSnapshot(reader: BinaryReader): MsgWorldSnapshot {
	const tick = reader.readU32();
	const ackInputSeq = reader.readU32();

	const selfState: SelfState = {
		controlledShipId: reader.readU32(),
		role: reader.readU8(),
		canFireCannon: reader.readU8(),
		personalGold: reader.readU32(),
		bankedGold: reader.readU32(),
		myBounty: reader.readU32(),
		shipGoldChest: reader.readU32(),
		sharedWood: reader.readU16(),
		holdUsed: reader.readU16(),
		holdMax: reader.readU16(),
		vesselClass: reader.readU8(),
		anchorState: reader.readU8(),
		anchorTimerMs: reader.readU16(),
		myCannonReloadMs: reader.readU16(),
		myHookCooldownMs: reader.readU16()
	};

	const shipCount = reader.readU16();
	const ships: ShipSnapshot[] = [];
	for (let i = 0; i < shipCount; i++) {
		ships.push({
			id: reader.readU32(),
			x: reader.readF32(),
			z: reader.readF32(),
			yaw: reader.readF32(),
			speed: reader.readF32(),
			hp: reader.readU16(),
			maxHp: reader.readU16(),
			vesselClass: reader.readU8(),
			anchorState: reader.readU8()
		});
	}

	const projCount = reader.readU16();
	const projectiles: ProjectileSnapshot[] = [];
	for (let i = 0; i < projCount; i++) {
		projectiles.push({
			id: reader.readU32(),
			x: reader.readF32(),
			z: reader.readF32(),
			targetX: reader.readF32(),
			targetZ: reader.readF32()
		});
	}

	const crateCount = reader.readU16();
	const crates: CrateSnapshot[] = [];
	for (let i = 0; i < crateCount; i++) {
		crates.push({
			id: reader.readU32(),
			x: reader.readF32(),
			z: reader.readF32(),
			gold: reader.readU32(),
			wood: reader.readU16()
		});
	}

	return {
		type: 'worldSnapshot',
		tick,
		ackInputSeq,
		selfState,
		ships,
		projectiles,
		crates
	};
}
