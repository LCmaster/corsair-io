import { BinaryReader } from './binary.js';
import { Opcode } from './messages.js';

export interface IslandData {
	id: number;
	name: string;
	x: number;
	z: number;
	radius: number;
	dockRadius: number;
	archetype?: string;
	seed?: number;
	coastline?: [number, number][];
	boundary?: [number, number][];
}

export interface SandbarData {
	id: number;
	x: number;
	z: number;
	radius: number;
	archetype?: string;
	seed?: number;
	crestDepth?: number;
	edgeDepth?: number;
	polygon?: [number, number][];
}

export interface IslandManifestEntry {
	id: number;
	name: string;
	x: number;
	z: number;
	radius: number;
	dockRadius?: number;
	archetype?: string;
	seed?: number;
	coastline: [number, number][];
	boundary: [number, number][];
}

export interface SandbarManifestEntry {
	id: number;
	x: number;
	z: number;
	radius: number;
	archetype?: string;
	seed?: number;
	crestDepth: number;
	edgeDepth: number;
	polygon: [number, number][];
}

export interface WorldManifest {
	version: number;
	worldSeed: number;
	worldSize: number;
	generatorVersion: number;
	islands: IslandManifestEntry[];
	sandbars: SandbarManifestEntry[];
}

export interface MsgWelcome {
	type: 'welcome';
	playerId: number;
	shipId: number;
	role: number;
	tick: number;
	worldSize: number;
	bankCap: number;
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
	shipId: number;
	x: number;
	z: number;
	yaw: number;
	speed: number;
	health: number;
	maxHealth: number;
	wood: number;
	gold: number;
	flags: number;
	controlledShipId?: number;
}

export interface ShipSnapshot {
	id: number;
	x: number;
	z: number;
	yaw: number;
	speed: number;
	health: number;
	maxHealth: number;
	flags: number;
}

export interface ProjectileSnapshot {
	id: number;
	x: number;
	z: number;
	vx: number;
	vz: number;
	ownerId: number;
}

export interface CrateSnapshot {
	id: number;
	x: number;
	z: number;
	value: number;
	flags?: number;
	isGolden?: boolean;
	gold?: number;
	wood?: number;
}

export interface MsgWorldSnapshot {
	type: 'worldSnapshot';
	tick: number;
	selfState: SelfState;
	ships: ShipSnapshot[];
	projectiles: ProjectileSnapshot[];
	crates: CrateSnapshot[];
	ackInputSeq?: number;
}

export interface CargoItemData {
	commodityId: number;
	quantity: number;
}

export interface MarketCatalogItem {
	commodityId: number;
	buyPrice: number;
	sellPrice: number;
}

export interface MsgPortMarket {
	type: 'portMarket';
	islandId: number;
	bankGold: number;
	bankCap: number;
	variantId: number;
	hullTier: number;
	riggingTier: number;
	cannonTier: number;
	cargoSlotsUsed: number;
	maxCargoSlots: number;
	cargo: CargoItemData[];
	catalog: MarketCatalogItem[];
	woodBuyPrice: number;
	woodSellPrice: number;
}

export type ServerMessage = MsgWelcome | MsgCombatEvent | MsgWorldSnapshot | MsgPortMarket;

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
		case Opcode.MsgPortMarket:
			return decodeMsgPortMarket(reader);
		default:
			return null;
	}
}

function decodeMsgWelcome(reader: BinaryReader): MsgWelcome {
	const playerId = reader.readU32();
	const shipId = reader.readU32();
	const role = reader.readU8();
	const tick = reader.readU32();
	const worldSize = reader.readU32();
	const bankCap = reader.readU32();

	const islandCount = reader.readU8();
	const islands: IslandData[] = [];
	for (let i = 0; i < islandCount; i++) {
		const id = reader.readU8();
		const name = reader.readStringU8();
		const x = reader.readF32();
		const z = reader.readF32();
		const radius = reader.readF32();
		const dockRadius = reader.readF32();
		islands.push({ id, name, x, z, radius, dockRadius });
	}

	const sandbarCount = reader.readU8();
	const sandbars: SandbarData[] = [];
	for (let i = 0; i < sandbarCount; i++) {
		const id = reader.readU8();
		const x = reader.readF32();
		const z = reader.readF32();
		const radius = reader.readF32();
		sandbars.push({ id, x, z, radius });
	}

	return {
		type: 'welcome',
		playerId,
		shipId,
		role,
		tick,
		worldSize,
		bankCap,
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

	const shipId = reader.readU32();
	const x = reader.readF32();
	const z = reader.readF32();
	const yaw = reader.readF32();
	const speed = reader.readF32();
	const health = reader.readU16();
	const maxHealth = reader.readU16();
	const wood = reader.readU16();
	const gold = reader.readU32();
	const flags = reader.readU8();

	const selfState: SelfState = {
		shipId,
		x,
		z,
		yaw,
		speed,
		health,
		maxHealth,
		wood,
		gold,
		flags,
		controlledShipId: shipId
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
			health: reader.readU16(),
			maxHealth: reader.readU16(),
			flags: reader.readU8()
		});
	}

	const projCount = reader.readU16();
	const projectiles: ProjectileSnapshot[] = [];
	for (let i = 0; i < projCount; i++) {
		projectiles.push({
			id: reader.readU32(),
			x: reader.readF32(),
			z: reader.readF32(),
			vx: reader.readF32(),
			vz: reader.readF32(),
			ownerId: reader.readU32()
		});
	}

	const crateCount = reader.readU16();
	const crates: CrateSnapshot[] = [];
	for (let i = 0; i < crateCount; i++) {
		const id = reader.readU32();
		const x = reader.readF32();
		const z = reader.readF32();
		const value = reader.readU32();
		const flags = reader.remaining > 0 ? reader.readU8() : 0;
		const isGolden = (flags & 0x01) !== 0 || value >= 5000;
		crates.push({
			id,
			x,
			z,
			value,
			flags,
			isGolden
		});
	}

	return {
		type: 'worldSnapshot',
		tick,
		selfState,
		ships,
		projectiles,
		crates
	};
}

function decodeMsgPortMarket(reader: BinaryReader): MsgPortMarket {
	const islandId = reader.readU8();
	const bankGold = reader.readU32();
	const bankCap = reader.readU32();
	const variantId = reader.readU8();
	const hullTier = reader.readU8();
	const riggingTier = reader.readU8();
	const cannonTier = reader.readU8();
	const cargoSlotsUsed = reader.readU16();
	const maxCargoSlots = reader.readU16();

	const cargoCount = reader.readU16();
	const cargo: CargoItemData[] = [];
	for (let i = 0; i < cargoCount; i++) {
		cargo.push({
			commodityId: reader.readU8(),
			quantity: reader.readU16()
		});
	}

	const catalogCount = reader.readU16();
	const catalog: MarketCatalogItem[] = [];
	for (let i = 0; i < catalogCount; i++) {
		catalog.push({
			commodityId: reader.readU8(),
			buyPrice: reader.readU16(),
			sellPrice: reader.readU16()
		});
	}

	const woodBuyPrice = reader.readU16();
	const woodSellPrice = reader.readU16();

	return {
		type: 'portMarket',
		islandId,
		bankGold,
		bankCap,
		variantId,
		hullTier,
		riggingTier,
		cannonTier,
		cargoSlotsUsed,
		maxCargoSlots,
		cargo,
		catalog,
		woodBuyPrice,
		woodSellPrice
	};
}
