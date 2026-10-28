# Corsair.io Binary Protocol Specification

## 1. Overview

Corsair.io uses a versioned, little-endian binary protocol over WebSocket for low-latency authoritative multiplayer gameplay.

- **Current Version:** `1` (`protocol.Version`)
- **Byte Order:** Little-Endian for all multi-byte integers and IEEE 754 floating-point values.
- **Max Packet Size:** `65,536` bytes (64 KB). Packets exceeding this or their opcode-specific limit are rejected with `ErrOversize`.
- **String Format:** 1-byte length prefix (`uint8`) followed by UTF-8 bytes.

---

## 2. Opcode Registry

### 2.1 Client → Server Commands (0x00 - 0x0F)

| Opcode | Name | Max Size | Description |
|---|---|---|---|
| `0x00` | `CmdAuth` | 1024 B | Connection handshake with session/guest token |
| `0x01` | `CmdInput` | 16 B | Client ship control inputs (exact 15 B payload) |
| `0x02` | `CmdPortAction` | 10 B | Island market transaction (exact 9 B payload) |
| `0x03` | `CmdChat` | 256 B | Text chat message (max 120 bytes UTF-8) |
| `0x04` | `CmdSocial` | 32 B | Crew and helm management (exact 13 B payload) |
| `0x05` | `CmdAdminMod` | 512 B | Moderation command (kick, ban, mute, broadcast) |

### 2.2 Server → Client Messages (0x10 - 0x1F)

| Opcode | Name | Max Size | Description |
|---|---|---|---|
| `0x10` | `MsgWelcome` | 64 KB | World geometry, player & ship identity, static topology |
| `0x11` | `MsgWorldSnapshot` | 64 KB | Authoritative 20 Hz tick state (self, ships, projectiles, crates) |
| `0x12` | `MsgCombatEvent` | 32 B | High-impact events: cannon hits, sinkings, hookings (exact 24 B payload) |
| `0x13` | `MsgLeaderboard` | 4 KB | Session bounty and score standings |
| `0x14` | `MsgPortMarket` | 4 KB | Dynamic market supply, demand, and prices |
| `0x15` | `MsgChat` | 512 B | Relayed chat messages |
| `0x16` | `MsgSocialEvent` | 512 B | Crew notifications, helm delegation requests |
| `0x17` | `MsgAdminModEvent` | 512 B | Administrative broadcast announcements and notices |

---

## 3. Message Wire Layouts

### 3.1 `CmdAuth` (0x00)
- `opcode`: `uint8` (`0x00`)
- `protocolVersion`: `uint16` (LE)
- `tokenLen`: `uint8`
- `token`: `[tokenLen]byte` (UTF-8)

### 3.2 `CmdInput` (0x01) — Exact 15B Payload (16B Total)
- `opcode`: `uint8` (`0x01`)
- `seq`: `uint32` (LE)
- `throttle`: `int8` (stepped forward sail notch $[0, 5]$: `0` = furled/coast, `1` = slow, `2` = cruising, `3` = battle sails, `4` = fast, `5` = full sails; reverse course is strictly prohibited)
- `rudder`: `int8` (`1` = port / steer left, `0` = neutral, `-1` = starboard / steer right)
- `aimYaw`: `float32` (LE, radians, finite)
- `aimPitchDist`: `float32` (LE, world units, finite)
- `flags`: `uint8` bitmask:
  - bit 0 (`0x01`): `FirePort`
  - bit 1 (`0x02`): `FireStbd`
  - bit 2 (`0x04`): `ThrowHook`
  - bit 3 (`0x08`): `ReelHook`
  - bit 4 (`0x10`): `ToggleDock`
  - bit 5 (`0x20`): `ToggleRepair`

### 3.3 `CmdPortAction` (0x02) — Exact 9B Payload (10B Total)
- `opcode`: `uint8` (`0x02`)
- `actionType`: `uint8` (`1`=BuyCargo, `2`=SellCargo, `3`=DepositGold, `4`=WithdrawGold, `5`=BuyWood, `6`=RepairHull, `7`=UpgradeShip)
- `itemIdOrTargetId`: `uint32` (LE)
- `quantityOrAmount`: `uint32` (LE)

### 3.4 `CmdChat` (0x03)
- `opcode`: `uint8` (`0x03`)
- `channel`: `uint8` (`0`=Global, `1`=Crew, `2`=Direct)
- `msgLen`: `uint8` (<= 120)
- `text`: `[msgLen]byte` (valid UTF-8)

### 3.5 `CmdSocial` (0x04) — Exact 13B Payload (14B Total)
- `opcode`: `uint8` (`0x04`)
- `subType`: `uint8` (`1`=InviteCrew, `2`=AcceptCrew, `3`=LeaveCrew, `4`=KickCrew, `5`=AppointHelmsman, `6`=RespondHelmsman, `7`=ReclaimHelm)
- `targetId`: `uint32` (LE)
- `data`: `[8]byte`

### 3.6 `MsgCombatEvent` (0x12) — Exact 24B Payload (25B Total)
- `opcode`: `uint8` (`0x12`)
- `eventType`: `uint8` (`1`=CannonHit, `2`=ShipSunk, `3`=HookAttached, `4`=HookDetached, `5`=RepairTick)
- `sourceId`: `uint32` (LE)
- `targetId`: `uint32` (LE)
- `x`: `float32` (LE)
- `z`: `float32` (LE)
- `gold`: `uint32` (LE)
- `wood`: `uint16` (LE)
- `padding`: `uint8` (`0x00`)

---

## 4. WebSocket Close Codes

When the server terminates a WebSocket connection, it returns a standard or application-specific status code:

| Code | Constant | Meaning |
|---|---|---|
| `1000` | `CloseNormalClosure` | Clean disconnection or graceful server shutdown |
| `1008` | `ClosePolicyViolation` | Protocol violation (non-binary frame, packet without auth) |
| `4001` | `CloseAuthTimeout` | Handshake timeout (no `CmdAuth` received within 5 seconds) |
| `4002` | `CloseBadProtocolVersion` | Client protocol version does not match server version |
| `4003` | `CloseAuthFailed` | Token signature invalid, expired, or malformed |
| `4004` | `CloseRateLimitExceeded` | Message flooding or per-connection rate limit exceeded |
| `4005` | `CloseSlowConsumer` | Client outbound queue full (write timeout/slow consumer) |
| `4006` | `CloseProtocolViolation` | Malformed binary packet structure |
| `4007` | `CloseServerShuttingDown` | Server draining connections for graceful restart |

---

## 5. Handshake & Connection Lifecycle

```text
Client                              Server
  |                                   |
  | -------- WebSocket Upgrade -----> | (Checks origin, limits)
  | <------- 101 Switching Protocols- |
  |                                   | [State: AwaitingAuth, 5s timer]
  |                                   |
  | -------- CmdAuth (0x00) --------> | (Verifies token & version)
  | <------- MsgWelcome (0x10) ------ | [State: Authenticated]
  |                                   |
  | <======= Authoritative Tick ===== | (MsgWorldSnapshot @ 20 Hz)
  | =======> Client Controls =======> | (CmdInput)
```

---

## 6. Binary Fixtures & Cross-Language Testing

Hex fixtures are stored under `docs/fixtures/` and verified across both Go (`server/internal/protocol/fixtures_test.go`) and TypeScript (`client/src/lib/network/fixtures.test.ts`).

- `cmd_port_action.hex`: Validates little-endian decoding of `CmdPortAction` (`0x02`, action `0x01` BuyCargo, itemId `3`, quantity `20`).

---

## 7. Interest Management (Detection Radius)

`MsgWorldSnapshot` is built per client. Besides `self`, it contains only ships, projectiles and crates within `sim.DetectionRadius` (**500 world units**) of the client's ship, found through the server `SpatialGrid`. Nothing outside that radius is ever transmitted, so the minimap fog of war cannot be bypassed by a modified client.

- Static terrain (islands, sandbars, `worldSize`) is **not** subject to the radius. It is sent once in `MsgWelcome` and is always visible on the map.
- The client mirrors the value as `DETECTION_RADIUS` (`client/src/lib/game/constants.ts`). A Vitest test parses the Go constant and fails if they diverge, so the wire format and protocol version are unchanged.
- Coordinates in every message use the world frame `[0, worldSize]` with the origin at the south-west corner.