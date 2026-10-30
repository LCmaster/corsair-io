# Corsair.io — Island Port Interface Implementation Roadmap

> **Specification Reference:** Aligned with `docs/game_design_document.md`, `docs/game_mechanics.md`, and the `/grill-me` architectural design interview.  
> **Scope:** Full-stack implementation of the **Island Port Ledger** interface (`Shipyard`, `Market`, `Bank`) replacing the legacy moored HUD indicator, with complete client-server authority over binary WebSockets.

---

## 1. System Architecture & Lifecycle

```mermaid
flowchart TD
    subgraph Client ["Client (SvelteKit / Three.js)"]
        UI["IslandPortModal.svelte (Parchment & Brass Modal)"]
        Tab1["ShipyardTab (Repairs, Vessels, Upgrades)"]
        Tab2["MarketTab (Commodity Catalog, Cargo Hold)"]
        Tab3["BankTab (Pirate Vault, Deposit/Withdraw)"]
        ES["EntityStore / PortState"]
        WSClient["WebSocket Dispatcher & Action Encoders"]
        UI --> Tab1
        UI --> Tab2
        UI --> Tab3
    end

    subgraph Protocol ["Binary Protocol (WebSocket)"]
        CPA["CmdPortAction (0x02) - Exact 9B: ActionType, ItemId, Qty"]
        MPM["MsgPortMarket (0x14) - Catalog, Prices, Bank & Cargo"]
    end

    subgraph Server ["Server (Go 20 Hz Simulation)"]
        WSMgr["wsapi.Manager / Connection"]
        PortSim["sim.PortHandler (Authoritative Port Logic)"]
        ShipEnt["sim.ShipEntity (Cargo Hold, Bank Vault, Upgrades)"]
        Config["config.Island & config.Commodity"]
    end

    Tab1 & Tab2 & Tab3 -->|User Action| WSClient
    WSClient -->|CmdPortAction| CPA
    CPA --> WSMgr
    WSMgr --> PortSim
    PortSim --> ShipEnt
    ShipEnt --> MPM
    MPM -->|MsgPortMarket| ES
    ES -->|Reactivity| UI
```

### 1.1 State Machine & Docking Lifecycle
- **Docking Trigger:** Completing the 5-second anchor drop sequence (`⚓ Dropping Anchor...`) at any port island transitions the ship to `isDocked === true`.
- **Modal-Locked Port Experience:** The legacy off-center banner is completely removed. Upon mooring, the **Island Port Ledger** (`IslandPortModal.svelte`) automatically opens and remains active while moored.
- **Cast Off Transition:** Clicking **Cast Off**, pressing `[E]`, or pressing `[Esc]` immediately closes the window, unmoors the vessel, and triggers a gentle outward impulse ($3.0\,\text{m/s}$) along the vector from island center to ship position, orienting the bow toward open sea.
- **Immunity & Disarmament:** Safe harbor immunity remains active while docked; weapons and salvage tools are disarmed.

---

## 2. File Change Matrix

| File | Layer | Planned Changes |
| :--- | :--- | :--- |
| `server/internal/protocol/messages.go` | Protocol | Align `PortActionType` constants (`DepositGold`, `WithdrawGold`, `RepairWood`, `RepairGold`, `BuyCommodity`, `SellCommodity`, `BuyShip`, `UpgradeShip`). Add codec validation tests. |
| `server/internal/protocol/server_messages.go` | Protocol | Implement binary encoder and decoder for `MsgPortMarket` (Opcode 0x14) conveying island catalog prices, bank vault balance, cargo inventory, and ship variant/upgrades. |
| `server/internal/sim/world.go` | Sim Engine | Extend `ShipEntity` with `bankGold uint32`, `cargo map[uint8]uint16`, `maxCargoSlots uint16`, `shipVariant uint8`, and `upgrades [3]uint8`. Sinking drops onboard gold/wood, preserving vault gold. |
| `server/internal/sim/port.go` (new) | Sim Engine | Implement authoritative port business logic: `HandleDeposit`, `HandleWithdraw`, `HandleRepair` (wood vs gold), `HandleBuyCommodity`, `HandleSellCommodity`, `HandleBuyShip` (60% trade-in rebate + cargo transfer validation), and `HandleUpgrade`. |
| `server/internal/sim/dock.go` | Sim Engine | Implement gentle outward unmooring physics impulse on undock (`requestToggleDock`). |
| `server/internal/wsapi/manager.go` | WS API | Route incoming `CmdPortAction` to `sim.PortHandler` and reply with `MsgPortMarket`. Send initial `MsgPortMarket` upon successful mooring. |
| `client/src/lib/network/messages.ts` | Client Net | Align `PortActionType` constants with server; export `encodeCmdPortAction`. |
| `client/src/lib/network/decoders.ts` | Client Net | Implement decoder for `MsgPortMarket` (Opcode 0x14) extracting market catalog, player vault balance, cargo contents, and ship upgrades. |
| `client/src/lib/game/entity_store.ts` | Client State | Add reactive stores for `portState` (catalog, bank balance, cargo inventory, active upgrades). Expose action helpers to dispatch port commands. |
| `client/src/lib/components/game/IslandPortModal.svelte` (new) | Client UI | Construct the aged parchment & brass ledger window with fixed header, `[E]` Cast Off button, and 3 tab panels (`ShipyardTab.svelte`, `MarketTab.svelte`, `BankTab.svelte`). |
| `client/src/lib/components/game/port/ShipyardTab.svelte` (new) | Client UI | Dual-currency hull repair station, ship variant showroom (stats comparisons + 60% trade-in preview), and 3-tier upgrade trees (Hull, Rigging, Cannons). |
| `client/src/lib/components/game/port/MarketTab.svelte` (new) | Client UI | Island commodity trading ledger with local buy/sell spreads, slot meter, cargo hold breakdown, and bulk wood buying/selling. |
| `client/src/lib/components/game/port/BankTab.svelte` (new) | Client UI | Pirate bank vault interface: quick percentage deposit/withdraw buttons (25%, 50%, All), risk alert for onboard gold vs vault, bank cap progress meter. |
| `client/src/lib/components/game/DockPrompt.svelte` | Client UI | Remove legacy off-center moored banner (keep approach countdown pill and dropping anchor channel gauge). Mount `IslandPortModal` when `isDocked === true`. |
| `client/src/routes/play/+page.svelte` | Client Main | Wire `IslandPortModal`, hotkey handlers (`E` and `Esc` to cast off), and input suppression while port modal is focused. |

---

## 3. Phase-by-Phase Implementation Plan

### Phase 1: Protocol Alignment & Server Port State
- [x] **S1.1: Unify Protocol Constants**
  - Update `server/internal/protocol/messages.go` and `client/src/lib/network/messages.ts` to share identical `PortAction` constants:
    ```go
    const (
        PortActionDepositGold   uint8 = 1
        PortActionWithdrawGold  uint8 = 2
        PortActionRepairWood    uint8 = 3
        PortActionRepairGold    uint8 = 4
        PortActionBuyCommodity  uint8 = 5
        PortActionSellCommodity uint8 = 6
        PortActionBuyShip       uint8 = 7
        PortActionUpgradeShip   uint8 = 8
    )
    ```
  - Verify codec tests in `server/internal/protocol/messages_test.go` and `client/src/lib/network/messages.test.ts`.
- [x] **S1.2: Implement `MsgPortMarket` (Opcode 0x14) Codec**
  - Define binary serialization in `server/internal/protocol/server_messages.go`:
    - Header: Opcode (`0x14`), IslandId (`uint8`).
    - Bank: BankGold (`uint32`), BankCap (`uint32`).
    - Ship: VariantId (`uint8`), HullTier (`uint8`), RiggingTier (`uint8`), CannonTier (`uint8`), CargoSlotsUsed (`uint16`), MaxCargoSlots (`uint16`).
    - Cargo Inventory: Count $N$, followed by $N \times [\text{CommodityId} (\text{uint8}), \text{Quantity} (\text{uint16})]$.
    - Market Catalog: Count $M$, followed by $M \times [\text{CommodityId} (\text{uint8}), \text{BuyPrice} (\text{uint16}), \text{SellPrice} (\text{uint16})]$.
    - Bulk Wood: WoodBuyPrice (`uint16`), WoodSellPrice (`uint16`).
  - Add test coverage in `server/internal/protocol/server_messages_test.go`.
- [x] **S1.3: Extend `ShipEntity` Data Model**
  - In `server/internal/sim/world.go`, add fields and thread-safe accessors:
    - `bankGold uint32`
    - `cargo map[uint8]uint16`
    - `shipVariant uint8` (0 = Sloop Scout, 1 = Sloop War, 2 = Sloop Trader, 3 = Raider Brig, 4 = Heavy Brig, 5 = War Galleon, 6 = Trade Galleon)
    - `upgrades [3]uint8` (Index 0: Hull, Index 1: Rigging, Index 2: Cannons)
  - Ensure sinking penalty in `sim/cannon.go` drops onboard gold & wood into salvage crates, but strictly preserves `bankGold`.

---

### Phase 2: Authoritative Server Port Logic & Simulation
- [x] **S2.1: Implement `sim.PortHandler` (`server/internal/sim/port.go`)**
  - **Proximity Validation:** Reject actions if the ship is not docked at the island's safe harbor perimeter.
  - **Bank Operations:**
    - `Deposit`: Validates `ship.Gold() >= amount` and `bankGold + amount <= bankCap`. Deducts onboard gold, increments vault gold.
    - `Withdraw`: Validates `bankGold >= amount`. Deducts vault gold, increments onboard gold.
  - **Hull Repairs:**
    - `RepairWood`: Consumes Wood planks at $1\,\text{Wood} : 10\,\text{HP}$.
    - `RepairGold`: Consumes Gold at $5\,\text{Gold} : 10\,\text{HP}$.
  - **Market Trading:**
    - `BuyCommodity`: Enforces slot capacity ($\text{used} + \text{qty} \le \text{maxSlots}$) and funds ($\text{gold} \ge \text{qty} \times \text{buyPrice}$).
    - `SellCommodity`: Enforces inventory ($\text{cargo}[\text{id}] \ge \text{qty}$) and credits $\text{qty} \times \text{sellPrice}$ to onboard gold.
    - `BuyWood` / `SellWood`: Uses bulk wood price rules.
  - **Shipyard Purchasing & Upgrades:**
    - `BuyShip`: Calculates 60% trade-in rebate on current vessel + installed upgrades. Ensures existing cargo fits in target ship hold. Upgrades base HP, top speed, and slot limits.
    - `UpgradeShip`: Enforces linear tier progression (I $\to$ II $\to$ III) and gold cost. Updates ship max HP, speed, or cannon cooldowns.
- [x] **S2.2: Outward Unmooring Impulse (`server/internal/sim/dock.go`)**
  - When undocking (`requestToggleDock`), calculate radial unit vector from island center toward ship:
    $$\mathbf{d} = \text{normalize}(\mathbf{p}_{\text{ship}} - \mathbf{p}_{\text{island}})$$
  - Apply gentle outward impulse ($3.0\,\text{m/s}$) along $\mathbf{d}$ and set ship heading outward toward open sea, preventing shoreline re-collision.
- [x] **S2.3: Wire WS Manager & Write Sim Tests**
  - In `server/internal/wsapi/manager.go`, route `CmdPortAction` to `sim.PortHandler` and reply with `MsgPortMarket`.
  - Create `server/internal/sim/port_test.go` covering edge cases: overdrawn bank, overfull cargo, insufficient wood/gold for repairs, invalid trade-in when over capacity.

---

### Phase 3: Client Protocol Decoders & Reactive Store
- [x] **C3.1: Client Decoders (`client/src/lib/network/decoders.ts`)**
  - Implement binary decoder for `MsgPortMarket` (0x14) into TypeScript interface `PortMarketData`.
  - Add unit tests in `client/src/lib/network/decoders.test.ts`.
- [x] **C3.2: Store Integration (`client/src/lib/game/entity_store.ts`)**
  - Add reactive `$state` / observable fields for `portMarket`:
    - `islandId`, `bankGold`, `bankCap`, `cargoSlotsUsed`, `maxCargoSlots`, `cargoItems`, `marketCatalog`, `woodPrices`.
  - Add action helper methods to encode and dispatch `CmdPortAction` packets via the active WebSocket.

---

### Phase 4: Svelte UI Implementation (`IslandPortModal.svelte`)
- [x] **C4.1: Modal Shell & Global Header (`client/src/lib/components/game/IslandPortModal.svelte`)**
  - Aged parchment background (`#faedd2`) with dark wood frame, brass corner rivets, and backdrop blur.
  - Fixed status header:
    - Island name, port crest, and `🛡️ Safe Harbor Protected` badge.
    - Dual Gold counters: `🪙 Onboard Gold` (with danger pill) and `🏦 Bank Vault Gold` (with safe pill).
    - Hull HP integrity bar, Wood plank counter, and Cargo slot gauge.
    - Top-right burnished brass `Cast Off [E]` departure button.
  - Tab switcher strip with nautical icons: `🔨 Shipyard`, `⚖️ Market`, `🏦 Bank`.
- [x] **C4.2: 🔨 Shipyard Tab (`client/src/lib/components/game/port/ShipyardTab.svelte`)**
  - **Repair Station:**
    - Current hull integrity with damage percentage.
    - Button 1: "Repair with Wood" (shows wood cost & stock).
    - Button 2: "Repair with Gold" (shows gold cost & coins).
    - "Quick Full Repair" button.
  - **Ship Showroom:**
    - Interactive carousel of vessel variants across tiers (Sloops, Brigantines, Galleons).
    - Stat comparison bars (Max HP, Top Speed, Cargo Slots, Cannons).
    - Purchase cost with live **"60% Trade-In Credit"** deducted from current vessel.
    - Capacity warning banner if current cargo exceeds target ship's hold.
  - **Vessel Upgrades Station:**
    - 3 upgrade tracks: Reinforced Hull (I-III), Bespoke Rigging (I-III), Master Cannons (I-III).
    - Displays current tier, next tier bonuses, and upgrade cost.
- [x] **C4.3: ⚖️ Market Tab (`client/src/lib/components/game/port/MarketTab.svelte`)**
  - **Market Catalog Table:**
    - Displays goods traded at this port (Rum, Spices, Tobacco, Silk, etc.) plus Wood planks.
    - Columns: Commodity Name & Icon, Local Buy Price, Local Sell Price, You Own.
    - Action controls: `Buy 1`, `Buy Max`, `Sell 1`, `Sell All`.
  - **Cargo Hold Side Panel:**
    - Visual inventory grid representing ship's cargo slots (16 slots on Sloop, 200 on Galleon).
    - Total cargo market value indicator.
- [x] **C4.4: 🏦 Bank Tab (`client/src/lib/components/game/port/BankTab.svelte`)**
  - Pirate Vault safe visual representation.
  - Comparison cards: "Onboard Ship (Vulnerable to sinking)" vs "Iron Vault (100% Insured)".
  - Quick action percentage buttons: `25%`, `50%`, `All`, and numeric amount slider/input.
  - Deposit and Withdraw buttons with instant transaction feedback.

---

### Phase 5: Integration, UX Polish & Verification
- [x] **C5.1: Replace Legacy Moored Banner**
  - In `client/src/lib/components/game/DockPrompt.svelte`, remove the old `top-16` banner.
  - Mount `IslandPortModal` when docked (`isDocked === true`).
  - Keep the centered dropping anchor channeling countdown gauge.
- [x] **C5.2: Keyboard & Interaction Controls**
  - Pressing `KeyE` or `Escape` while in the port window immediately triggers Cast Off, closes the window, and sets sail.
  - Typing in numeric inputs (e.g. custom gold amount) cleanly prevents ship hotkey triggers (`W/A/S/D`).
- [x] **V5.3: Automated Test Verification**
  - Server tests: `cd server && go test -v ./...` (all passing).
  - Client tests: `cd client && npm test` (all passing).
  - Manual verification: Embark, sail to port island, drop anchor (5s channel), verify automatic port modal launch, test repair, commodity trading, bank transactions, ship purchases, and unmooring outward nudge.

