# Corsair.io — Game Design Document (GDD)

> **Version:** 1.0.0 (Consolidated)  
> **Genre:** Multiplayer Top-Down / Chase-Cam Naval Action (.io / Session-Based MMO)  
> **Art Style:** Stylized Low-Poly Caribbean Fantasy (*Wind Waker* / *Sea of Thieves*)  
> **Platform:** Modern Web Browsers (WebGL 2.0 / WebSockets / WebAssembly)  
> **Architecture:** Server-Authoritative Go (20 Hz) + Three.js / Svelte Client  

---

## 1. High Concept & Player Fantasy

**Corsair.io** drops players into a vibrant, sun-drenched Caribbean archipelago where high-seas naval combat, trade-route plunder, and captaincy progression collide in fast-paced session gameplay.

Players start at the helm of a humble vessel, navigating crystal-clear turquoise waters and treacherous coral reefs. By sinking rivals, plundering merchant crates, and trading island commodities, players amass gold and glory to upgrade their ship from a flimsy raft into a formidable Galleon.

### Core Experience Pillars
1. **PvP-First Naval Combat:** Broadside duels, omnidirectional cannon fire, and grappling hook boarding form the pulse of the game. Risk equals reward; high-value waters yield fortune or a watery grave.
2. **Tactile Sailing & Seamanship:** Ship handling feels nautical and physical—riding ocean roller swells, timing rudder turns, managing sail wind angles, and cutting across shallow sandbars.
3. **Living Stylized Caribbean World:** Luminous turquoise shallows revealing underwater coral reefs, majestic drifting cumulus cloud banks, sun-baked sandbanks, and smoking volcanic islands.
4. **Accessible Yet Deep Progression:** Instant jump-in browser gameplay with emergent crew delegation, commodity trade routes, safe-haven island vaults, and permanent session ranking.

---

## 2. Artistic Vision & Aesthetic Tone

### 2.1 Visual Style Guide
- **Aesthetic:** Stylized low-poly realism. Crisp geometric silhouettes combined with soft, painterly lighting, dynamic water caustics, and vivid tropical hues.
- **Color Palette:**
  - **Deep Ocean:** Rich nautical dark-turquoise/azure (`#0b3d59` to `#13658d`).
  - **Lagoon Shallows:** Crystal clear turquoise (`#2eb8d5` to `#1ec3d4`).
  - **Reefs & Sandbanks:** Near-transparent pale light-blue (`#9ee8f8`) revealing golden coral sand (`#f4dcb4`).
  - **Flora & Props:** Emerald palm crowns (`#2e7d32`), mangrove stilt roots (`#4e342e`), vibrant coral polyps (coral pink `#ff8a80`, lilac `#ce93d8`, seafoam `#80cbc4`, amber `#ffab91`).
  - **Atmosphere:** Caribbean azure sky dome (`#1565c0`) with warm golden sun glow (`#fff8e7`), pale horizon haze (`#b2ebf2`), and soft cumulus billboard cloud banks.

### 2.2 Concept Art & Ship Progression Tiers
The naval progression spans five distinct vessel tiers designed to balance speed, firepower, and crew capacity:

| Tier | Vessel Class | Crew Capacity | Cannons | Role & Fantasy | Visual Reference |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **0** | **Survival Raft** | 1 Player | 0 (Small swivel) | Makeshift driftwood raft with patched canvas sail. Agile, low profile, fragile. | [`corsair_raft.jpg`](concept-art/corsair_raft.jpg) |
| **1** | **Coastal Fishing Boat** | 1–2 Players | 1 Light Cannon | Small cedar skiff with sprit-sail and fishing gear. Ideal for coastal scouting. | [`corsair_fishing_boat.jpg`](concept-art/corsair_fishing_boat.jpg) |
| **2** | **Sloop** | 1–2 Players | 2 Cannons (Port/Stbd) | Fast single-masted warship with square-rigged sail and jibs. Backbone of solo captains. | In-engine primary hull (`SloopMesh.ts`) |
| **3** | **Brigantine** | 1–3 Players | 4 Cannons (2 Port, 2 Stbd) | Twin-masted raider balanced between speed, hull armor, and devastating broadsides. | Production pipeline |
| **4** | **Galleon** | 1–5 Players | 8 Cannons (4 Port, 4 Stbd) | Massive 3-masted floating fortress with elevated poop deck and overwhelming firepower. | Production pipeline |

```mermaid
flowchart LR
    Raft["Tier 0: Survival Raft<br/>(Scavenger)"] --> Fishing["Tier 1: Fishing Skiff<br/>(Coastal Trader)"]
    Fishing --> Sloop["Tier 2: Sloop<br/>(Agile Privateer)"]
    Sloop --> Brig["Tier 3: Brigantine<br/>(Raider)"]
    Brig --> Galleon["Tier 4: Galleon<br/>(Flagship Dreadnought)"]
```

---

## 3. World Architecture & Biomes

The world is a bounded ocean territory ($L \times L$, default $6000\,\text{m} \times 6000\,\text{m}$) enclosed by a nautical buoy perimeter.

```
+-------------------------------------------------------+
|  [BUOY PERIMETER]                                    |
|                                                       |
|       (Volcanic Crag)              (Deep Trench)      |
|             ▲                          ~~~~           |
|            / \                        ~~~~~~          |
|                                                       |
|                     (Slopping Atoll)                  |
|                        .---.                          |
|                       /     \                         |
|                      | PORT  |                        |
|                       \     /                         |
|                        '---'                          |
|                                                       |
|    (Submerged Sandbars)               (Coral Reefs)   |
|         ~~~~~~                            ***         |
|                                          *****        |
+-------------------------------------------------------+
```

### 3.1 Biome Archetypes
1. **The Deep Blue (Ocean Trenches):**
   - Seabed drops to $-12\,\text{m}$. Water is dark-turquoise, deep, and heavy with rolling $58\,\text{m}$ ocean swells. High visibility for long-range broadside artillery duels.
2. **Tropical Atolls & Island Ports:**
   - Sloping white sand beaches rising to palm-covered plateaus. Safe harbor zones allow ships to dock, visit trade posts, and access secure gold vaults.
3. **Submerged Sandbanks & Shoals:**
   - Crescent sandbars rising to $-2.5\,\text{m}$ to $-0.5\,\text{m}$ underwater. Water turns crystalline and near-transparent light-blue. High-speed sloops can skim over them, but heavier hulls risk beaching.
4. **Volcanic Hazard Reefs:**
   - Jagged obsidian rocks and colorful coral heads jutting from the surf. Narrow channels reward skilled helmsmen while penalizing clumsy pursuers.

---

## 4. Core Game Loop & Progression

```mermaid
flowchart TD
    Spawn["1. Spawn as Sloop / Skiff<br/>(5s Invulnerability)"] --> Navigate["2. Sail & Scout Archipelago<br/>(Gerstner Ocean, Minimap, Wind)"]
    Navigate --> Encounter{"3. Encounter"}
    
    Encounter -->|PvP Duel| Combat["4a. Naval Combat<br/>(360° Cannon Fire & Grapple)"]
    Encounter -->|Trade Route| Trade["4b. Commodity Trading<br/>(Port Delivery & Arbitrage)"]
    Encounter -->|Flotsam| Salvage["4c. Salvage Floating Crates<br/>(Plunder from Sunken Ships)"]
    
    Combat --> Sunk["Target Sinks -> Spawns Gold Crate (80% Cargo)"]
    Sunk --> Loot["Scoop Crate into Hold"]
    Trade --> Profit["Gold Earned at Trade Post"]
    Salvage --> Profit
    
    Profit --> Bank["5. Secure Gold in Island Vault<br/>(Safe from Sinking Loss)"]
    Bank --> Upgrade["6. Ship Upgrades & Tier Unlocks<br/>(Hulls, Cannons, Rigging)"]
    Upgrade --> Navigate
```

### 4.1 Plunder & Sinking Rules
- When a ship's hull HP hits `0`, the vessel breaks apart and sinks, leaving a **floating cargo crate**.
- Commodities in the hold instantly convert into floating gold at **80% of the session floor price**.
- Any surviving ship can sail through the crate to claim the spoils.

### 4.2 Safe Harbor, Banking & Docking Protection
- **Last-Hit Rule:** A vessel cannot dock at an island port if it has fired weapons or taken cannon damage within the last 10 seconds.
- **Personal Vault:** Players can deposit gold into island vaults up to the session `BankCap`. Vault gold persists across sessions and cannot be plundered upon sinking.

---

## 5. UI, HUD & Player Feedback

### 5.1 Tactical Diegetic HUD
- **Masthead Health Bar:** Floating cleanly above the main mast ($Y = 21.5\,\text{m}$) without text clutter, displaying remaining hull HP with dynamic green $\rightarrow$ amber $\rightarrow$ red shading.
- **360° Omnidirectional Aim Arc:** Fluid trajectory ribbon projected on the sea surface showing cannonball flight range and shell impact landing zone.
- **Circular Radar Minimap:** Fixed North-Up circular radar with 500m fog-of-war detection range showing island contours, sandbanks, and spotted enemy vessels.
- **Full-Screen Nautical Chart:** Toggled with `M`, overlaying the entire archipelago chart without pausing real-time sailing or combat.

### 5.2 Aesthetic Theme
- Weathered nautical parchment, charred dark wood borders, burnished brass dials, and classic serif typography (`Cinzel`, `Georgia`).

