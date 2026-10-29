import { BinaryWriter } from './binary.js';

export const Opcode = {
	CmdAuth: 0x00,
	CmdInput: 0x01,
	CmdPortAction: 0x02,
	CmdChat: 0x03,
	CmdSocial: 0x04,
	CmdAdminMod: 0x05,

	MsgWelcome: 0x10,
	MsgWorldSnapshot: 0x11,
	MsgCombatEvent: 0x12,
	MsgLeaderboard: 0x13,
	MsgPortMarket: 0x14,
	MsgChat: 0x15,
	MsgSocialEvent: 0x16,
	MsgAdminModEvent: 0x17
} as const;

export type Opcode = (typeof Opcode)[keyof typeof Opcode];

export const ShipFlag = {
	Docked: 1 << 0, // 0x01: Moored in safe harbor, immune to cannon damage
	InCombat: 1 << 1 // 0x02: In combat lockout (within 10s of combat action)
} as const;

export type ShipFlag = (typeof ShipFlag)[keyof typeof ShipFlag];

export const PortActionType = {
	BuyGood: 1,
	SellGood: 2,
	DepositChest: 3,
	InstantRepair: 4,
	UpgradeStat: 5,
	CustomizeShip: 6,
	BuyVessel: 7,
	BankDeposit: 8,
	BankWithdraw: 9,
	PlaceBounty: 10,
	LeaveCrew: 11,
	Unanchor: 12,
	BuyWood: 13,
	SellWood: 14,
	JettisonCargo: 15
} as const;

export type PortActionType = (typeof PortActionType)[keyof typeof PortActionType];

export const SocialSubType = {
	ReqJoinCrew: 1,
	RespondCrew: 2,
	AppointFirstMate: 3,
	PassOwnership: 4,
	DischargeCrew: 5,
	AppointHelmsman: 6,
	RespondHelmsman: 7,
	ReclaimHelm: 8,
	LeaveCrew: 9
} as const;

export type SocialSubType = (typeof SocialSubType)[keyof typeof SocialSubType];

export interface CmdAuthPayload {
	protocolVersion: number;
	token: string;
}

export function encodeCmdAuth(payload: CmdAuthPayload): ArrayBuffer {
	const writer = new BinaryWriter();
	writer.writeU8(Opcode.CmdAuth);
	writer.writeU16(payload.protocolVersion);
	writer.writeStringU8(payload.token);
	return writer.toBuffer();
}

export interface CmdInputPayload {
	seq: number;
	throttle: number; // 0 (Furled) to 5 (Full)
	rudder: number; // -1, 0, 1
	aimYaw: number;
	aimPitchDist: number;
	flags: number;
}

export function encodeCmdInput(payload: CmdInputPayload): ArrayBuffer {
	const writer = new BinaryWriter(16);
	writer.writeU8(Opcode.CmdInput);
	writer.writeU32(payload.seq);
	writer.writeI8(payload.throttle);
	writer.writeI8(payload.rudder);
	writer.writeF32(payload.aimYaw);
	writer.writeF32(payload.aimPitchDist);
	writer.writeU8(payload.flags);
	return writer.toBuffer();
}

export interface CmdPortActionPayload {
	actionType: number;
	itemIdOrTargetId: number;
	quantityOrAmount: number;
}

export function encodeCmdPortAction(payload: CmdPortActionPayload): ArrayBuffer {
	const writer = new BinaryWriter(10);
	writer.writeU8(Opcode.CmdPortAction);
	writer.writeU8(payload.actionType);
	writer.writeU32(payload.itemIdOrTargetId);
	writer.writeU32(payload.quantityOrAmount);
	return writer.toBuffer();
}

export interface CmdChatPayload {
	channel: number;
	text: string;
}

export function encodeCmdChat(payload: CmdChatPayload): ArrayBuffer {
	const writer = new BinaryWriter();
	writer.writeU8(Opcode.CmdChat);
	writer.writeU8(payload.channel);
	writer.writeStringU8(payload.text);
	return writer.toBuffer();
}

export interface CmdSocialPayload {
	subType: number;
	targetId: number;
	tagOrData: Uint8Array;
}

export function encodeCmdSocial(payload: CmdSocialPayload): ArrayBuffer {
	const writer = new BinaryWriter(14);
	writer.writeU8(Opcode.CmdSocial);
	writer.writeU8(payload.subType);
	writer.writeU32(payload.targetId);
	const fixed = new Uint8Array(8);
	fixed.set(payload.tagOrData.subarray(0, 8));
	writer.writeBytes(fixed);
	return writer.toBuffer();
}
