# Server M0 — Step-by-Step Task List

Fine-grained breakdown of **Milestone 0** from [roadmap_server_v1.md](../roadmap_server_v1.md). Rules come from [implementation_plan.md](../implementation_plan.md).

**How to use:** work top to bottom. Each step is small enough for one commit. TDD steps are written as **Red** (failing test), **Green** (minimum code), **Refactor**. Tick the box when the step is done and committed. Steps marked ⛔ block later steps.

**Environment detected:** Go 1.26.1, Node 22.20.0, Git 2.46.2. Pin Go to `1.26` in `go.mod` unless you choose otherwise.

---

## Phase A — Repository & Tooling

### A1. Server module
- [x] A1.1 Create `server/` and run `go mod init github.com/<owner>/corsair-io/server` (decide module path first).
- [x] A1.2 Set `go 1.26` in `go.mod`.
- [x] A1.3 Create `server/cmd/server/main.go` that prints the version and exits.
- [x] A1.4 Run `go build ./...` and `go vet ./...`. Commit: `chore(server): init Go module`.

### A2. Build and quality commands
- [x] A2.1 Create `dev.ps1` at the repo root with commands: `test`, `lint`, `build`, `run`.
- [x] A2.2 `test` runs `go test ./... -race -count=1` in `server/`.
- [x] A2.3 `lint` runs `gofmt -l` (fail if output is non-empty) and `go vet ./...`.
- [x] A2.4 Add `staticcheck` (install via `go install`) and call it from `lint`.
- [x] A2.5 `build` outputs the binary to `server/bin/corsair-server.exe`.
- [x] A2.6 Verify `server/bin/` is ignored by git. Commit: `chore: add dev script`.

### A3. Version info
- [x] A3.1 Add `internal/version/version.go` with `Version`, `Commit` variables set via `-ldflags`.
- [x] A3.2 Print them from `main.go` for `-version`.
- [x] A3.3 Test: default value is `dev`.

### A4. CI
- [x] A4.1 Create `.github/workflows/server.yml` triggered on push and pull request touching `server/**`.
- [x] A4.2 Steps: checkout, `actions/setup-go` with the version from `go.mod`, `go vet`, `gofmt` check, `staticcheck`, `go test -race ./...`, `go build ./...`.
- [x] A4.3 Enable Go module and build caching.
- [x] A4.4 Push (when a remote exists) and confirm the workflow goes green. Commit: `ci(server): add workflow`.
- [x] A4.5 Add a deliberately failing test locally and confirm `dev.ps1 test` fails; remove it.

---

## Phase B — Logging, Flags & Health ⛔ (needed by everything)

### B1. Flags and config bootstrap
- [ ] B1.1 **Red:** test `ParseFlags` returns defaults (`-addr :8080`, `-log-level info`, `-config ""`).
- [ ] B1.2 **Green:** implement `internal/app/flags.go` using the `flag` package, taking `args []string` so it is testable.
- [ ] B1.3 **Red:** test environment fallback (`CORSAIR_ADDR`, etc.) with precedence flag > env > default.
- [ ] B1.4 **Green:** implement it. **Refactor:** keep one `Options` struct.

### B2. Logging
- [ ] B2.1 Use `log/slog` with a JSON handler for production and a text handler for dev.
- [ ] B2.2 **Red/Green:** test that `-log-level` accepts `debug|info|warn|error` and rejects other values.
- [ ] B2.3 Add a redaction helper for values named `token`, `password`, `secret` and test it.

### B3. HTTP server and health
- [ ] B3.1 **Red:** `httptest` test: `GET /api/health` returns `200` and JSON with `status`, `version`, `protocolVersion`, `uptimeSeconds`.
- [ ] B3.2 **Green:** implement `internal/httpapi/server.go` with `http.ServeMux` and the health handler.
- [ ] B3.3 Set read, write and idle timeouts, and a max header size.
- [ ] B3.4 **Red:** test that non-GET methods return `405`.
- [ ] B3.5 Add a request logging middleware; test it does not log query strings containing `token`.
- [ ] B3.6 Add panic-recovery middleware; test a panicking handler returns `500` and the server stays up.

### B4. Graceful shutdown
- [ ] B4.1 In `main.go`, listen for SIGINT and SIGTERM with `signal.NotifyContext`.
- [ ] B4.2 On signal, call `http.Server.Shutdown` with a 10s timeout.
- [ ] B4.3 **Test:** start the server on `:0`, cancel the context, assert `Run` returns without error and the port is closed.
- [ ] B4.4 Manual check: `dev.ps1 run`, press Ctrl+C, confirm a clean log line. Commit: `feat(server): health endpoint and graceful shutdown`.

---

## Phase C — Protocol Package ⛔ (client depends on the fixtures)

### C1. Foundations
- [ ] C1.1 Create `internal/protocol` with `const Version uint16 = 1`.
- [ ] C1.2 Define `type Opcode uint8` and constants from the plan (§5): `CmdAuth 0x00`, `CmdInput 0x01`, … `MsgAdminModEvent 0x17`.
- [ ] C1.3 Define `MaxPacketSize` (per direction) and per-opcode max sizes in a table.
- [ ] C1.4 Define typed errors: `ErrTruncated`, `ErrUnknownOpcode`, `ErrInvalidEnum`, `ErrOversize`, `ErrBadVersion`, `ErrInvalidValue`.
- [ ] C1.5 **Test:** every opcode constant has a name and a max size (table-driven completeness test).

### C2. Reader and writer helpers
- [ ] C2.1 **Red:** tests for a `Reader` that reads `u8/u16/u32/i8/f32` little-endian and returns `ErrTruncated` instead of panicking.
- [ ] C2.2 **Green:** implement `Reader` over a `[]byte` with an offset.
- [ ] C2.3 **Red:** tests for string readers with a length prefix and a max length (`ErrOversize`).
- [ ] C2.4 **Green:** implement them; validate UTF-8.
- [ ] C2.5 **Red/Green:** a `Writer` with the same primitives and a pre-sized buffer; test round-trips.
- [ ] C2.6 **Red/Green:** reject non-finite floats (`NaN`, `±Inf`) in `f32` reads for client messages, with a test.

### C3. Client → server messages (one at a time)
For each message: **Red** (fixture round-trip + malformed cases), **Green** (encode/decode), **Refactor**.

- [ ] C3.1 `CmdAuth`: `protocolVersion u16`, `tokenLen u8`, `token`. Test: wrong version → `ErrBadVersion`; empty token → `ErrInvalidValue`.
- [ ] C3.2 `CmdInput` (**15 B**): `seq u32`, `throttle i8`, `rudder i8`, `aimYaw f32`, `aimPitchDist f32`, `flags u8`. Test: exact size 15; throttle/rudder range; NaN rejected; unknown flag bits rejected.
- [ ] C3.3 `CmdPortAction` (**9 B**): `actionType u8`, `itemIdOrTargetId u32`, `quantityOrAmount u32`. Test: exact size 9; unknown action type rejected.
- [ ] C3.4 `CmdChat`: `channel u8`, `len u8`, `utf8 ≤120`. Test: invalid channel; 121 bytes rejected; invalid UTF-8 rejected.
- [ ] C3.5 `CmdSocial` (**14 B**): `subType u8`, `targetId u32`, `data[8]`. Test: all sub-types incl. `appointHelmsman`, `respondHelmsman`, `reclaimHelm`.
- [ ] C3.6 `CmdAdminMod`: `actionType`, `targetUserId`, `value`, `reasonLen`, `reason`. Test limits.

### C4. Server → client messages (decode in tests only to prove round-trips)
- [ ] C4.1 `MsgWelcome`: ids, role, tick, world size, goods, islands, sandbars. Test: counts bounded; strings bounded (island name 24 B).
- [ ] C4.2 `MsgWorldSnapshot` header and `selfState`. Start with the M1 fields only; leave extension room via a documented layout version.
- [ ] C4.3 Snapshot entity lists: ships, projectiles, crates, each with `u16` counts and max-count limits.
- [ ] C4.4 `MsgCombatEvent` (**24 B**): event type, source, target, x, z, gold, wood. Test exact size and enum range.
- [ ] C4.5 `MsgLeaderboard`, `MsgPortMarket`, `MsgChat`, `MsgSocialEvent`, `MsgAdminModEvent`: define the byte layout and tests now, implement encoders as stubs returning `ErrNotImplemented` until their milestone.

### C5. Dispatcher
- [ ] C5.1 **Red:** `Decode(data []byte) (Message, error)` test table: empty input, 1 byte, unknown opcode, valid packets.
- [ ] C5.2 **Green:** implement via a switch on opcode and a per-opcode size check before parsing.
- [ ] C5.3 Test that decoding never allocates more than the packet length (benchmark with `-benchmem`).

### C6. Fuzzing
- [ ] C6.1 Add `FuzzDecode` seeded with all valid fixtures.
- [ ] C6.2 Run `go test -fuzz=FuzzDecode -fuzztime=60s`; fix any panic or hang.
- [ ] C6.3 Commit the generated interesting corpus under `testdata/fuzz`.
- [ ] C6.4 Add a CI step that runs each fuzz target for 20s.

### C7. Fixtures for the client
- [ ] C7.1 Write a generator test (`go test -run TestWriteFixtures -update`) that writes one `.hex` file per message to `docs/fixtures/` (hex text plus a `.json` describing the field values).
- [ ] C7.2 Add a test that regenerates in memory and fails if `docs/fixtures/` differs (prevents drift).
- [ ] C7.3 Add `docs/protocol.md` describing versioning, size limits and every message layout. Commit: `feat(protocol): codecs, fixtures and fuzzing`.

---

## Phase D — Session Config ⛔ (editor depends on it)

### D1. Types and loading
- [ ] D1.1 Define structs in `internal/config`: `Session`, `World`, `Island`, `Sandbar`, `Commodity`, `Prices`, `Economy`, `Spawn`.
- [ ] D1.2 Decide and document units: world size (default 8000×8000 per v8; confirm for M1), radii in world units.
- [ ] D1.3 **Red:** test loading `testdata/valid.json` into the structs; unknown fields rejected (`DisallowUnknownFields`).
- [ ] D1.4 **Green:** implement `Load(path)` and `Parse([]byte)`.
- [ ] D1.5 Create `server/config/session.example.json` matching the tests (2 islands, 3 commodities).

### D2. Validation (one rule per test)
For each rule: **Red** (a bad config fixture and the exact error), **Green**.

- [ ] D2.1 World size within sane limits.
- [ ] D2.2 Island IDs unique; names non-empty and ≤24 bytes.
- [ ] D2.3 Island inside world bounds (including radius).
- [ ] D2.4 Islands do not overlap (distance ≥ sum of radii + margin).
- [ ] D2.5 Dock radius > island radius and ≤ a max.
- [ ] D2.6 Sandbars inside bounds; do not cover an island's dock zone entirely.
- [ ] D2.7 Commodity IDs unique; names non-empty.
- [ ] D2.8 Each island's catalog references existing commodities only.
- [ ] D2.9 Prices are integers > 0 and fit `u16`.
- [ ] D2.10 Every commodity is traded by at least one island.
- [ ] D2.11 Bank cap > 0; shipwreck min ≤ max and both > 0.
- [ ] D2.12 Collect **all** errors, not just the first, as a list with JSON-pointer-style paths (`/islands/1/radius`).

### D3. Derived data
- [ ] D3.1 **Red:** test `FloorPrice` per commodity = minimum across islands that trade it.
- [ ] D3.2 **Green:** compute at load; store on the validated `Session`.
- [ ] D3.3 Test determinism: same config → same result; order of islands does not matter.
- [ ] D3.4 Test a commodity traded by only one island (floor = that price).

### D4. Overrides and defaults
- [ ] D4.1 **Red:** test precedence flag > file > default for `bank-cap`, `shipwreck-min`, `shipwreck-max`.
- [ ] D4.2 **Green:** implement `ApplyOverrides(session, opts)` and re-validate after applying.
- [ ] D4.3 Test: an override that produces an invalid config returns an error.

### D5. Fallback generator
- [ ] D5.1 **Red:** with `-config ""` and a seed, `Generate(seed)` returns a valid config with 6–8 islands from the pirate-lore name list.
- [ ] D5.2 **Green:** seeded `math/rand/v2`; place islands with rejection sampling to satisfy D2.4.
- [ ] D5.3 Test: same seed → identical config; different seeds → different configs; always passes validation (run 1000 seeds).
- [ ] D5.4 Keep it simple for now: pricing and long-haul margins arrive in M6; use fixed starter prices for 3 commodities.

### D6. Wire into the server
- [ ] D6.1 `main.go`: load config (or generate), validate, log a summary (islands, commodities, floor prices).
- [ ] D6.2 Fail fast with a readable multi-line error list on invalid config.
- [ ] D6.3 **Test:** boot the app with an invalid config file and assert a non-zero exit and message.
- [ ] D6.4 Commit: `feat(config): session config, validation and floor prices`.

---

## Phase E — Config HTTP Endpoints (for the client editor)

- [ ] E1. **Red:** `POST /api/config/validate` with a valid body → `200 {valid:true, floorPrices:{…}}`.
- [ ] E2. **Red:** invalid body → `200 {valid:false, errors:[{path, message}]}` (validation failure is a normal result, not an HTTP error).
- [ ] E3. **Red:** malformed JSON → `400`; body larger than 1 MiB → `413`; wrong content type → `415`.
- [ ] E4. **Green:** implement the handler reusing `config.Validate` (the same function as startup).
- [ ] E5. **Red/Green:** `GET /api/config/current` returns the active session config (including floor prices).
- [ ] E6. Add CORS handling for the Vite dev server origin only, configurable by flag; test that other origins are rejected.
- [ ] E7. Rate-limit these endpoints per IP (simple token bucket); test the `429` path.
- [ ] E8. Commit: `feat(api): config validate and current endpoints`.

---

## Phase F — WebSocket Skeleton & Auth Handshake

### F1. Dependency and upgrade
- [ ] F1.1 Choose the library (`github.com/coder/websocket` recommended; document the choice).
- [ ] F1.2 **Red:** test that `GET /ws` with a normal HTTP request returns `400/426`.
- [ ] F1.3 **Green:** implement the upgrade handler with origin checks (allowed origins configurable).
- [ ] F1.4 Set `SetReadLimit` to the max packet size.

### F2. Guest tokens
- [ ] F2.1 **Red:** `POST /api/auth/guest` with `{name}` returns `{token, expiresInSeconds}`.
- [ ] F2.2 **Test:** names are trimmed, 3–16 chars, restricted charset; profanity filter deferred.
- [ ] F2.3 **Green:** HMAC-SHA256 token (claims: `sub`, `name`, `role=guest`, `exp` 60s validity for connection use).
- [ ] F2.4 Secret from env `CORSAIR_TOKEN_SECRET`; if unset in dev, generate a random one at boot and log a warning; refuse to start in production mode without it.
- [ ] F2.5 Tests: expired token rejected; tampered token rejected; wrong-signature token rejected.

### F3. First-message handshake
- [ ] F3.1 **Red:** connect, send a valid `CmdAuth` → receive a placeholder `MsgWelcome`.
- [ ] F3.2 **Red:** no `CmdAuth` within 5s → connection closed with a policy-violation code.
- [ ] F3.3 **Red:** oversized first frame → closed; non-binary frame → closed.
- [ ] F3.4 **Red:** wrong protocol version → close with a specific code and reason.
- [ ] F3.5 **Red:** invalid or expired token → closed with an auth failure code.
- [ ] F3.6 **Green:** implement the handshake state machine per connection: `awaitingAuth → authenticated → closing`.
- [ ] F3.7 Define close codes in one place (`internal/wsapi/codes.go`) and document them in `docs/protocol.md`.

### F4. Connection hygiene
- [ ] F4.1 Ping/pong keepalive with a read deadline; test that a silent client is dropped.
- [ ] F4.2 Write deadline on every send; a bounded outbound queue per connection; test that a slow client is disconnected rather than blocking others.
- [ ] F4.3 Global and per-IP connection limits; test the rejection path.
- [ ] F4.4 Per-connection message rate limit (token bucket); test that flooding closes the connection.
- [ ] F4.5 Unknown or invalid packets after auth: count violations, close after N (configurable); test.
- [ ] F4.6 Ensure each connection has exactly one reader and one writer goroutine; add a goroutine-leak test (open and close 100 connections, assert goroutine count returns to baseline).

### F5. Harness client (reused in every later milestone)
- [ ] F5.1 Create `internal/testkit/client.go`: a Go WebSocket client that does guest auth, handshake, and exposes `Send(msg)` and `Recv(timeout)`.
- [ ] F5.2 Use it to rewrite the F3 tests; keep them passing.
- [ ] F5.3 Commit: `feat(ws): handshake, guest tokens and connection hygiene`.

---

## Phase G — M0 Wrap-Up

- [ ] G1. Write `docs/game-rules.md`: condense plan §2 and §4 into a versioned rules reference (decisions D1–D15).
- [ ] G2. Finish `docs/protocol.md` with the close codes, limits and fixture instructions.
- [ ] G3. Add a `Dockerfile` (multi-stage: Go build → minimal runtime) and `docker-compose.yml` with a `/data` volume and the env vars.
- [ ] G4. Test: `docker compose up` and `curl /api/health` return OK; container stops cleanly on `docker stop`.
- [ ] G5. Update `README.md` Getting Started with real commands (`dev.ps1 test`, `dev.ps1 run`).
- [ ] G6. Verify from a clean clone: run documented steps; fix anything undocumented.
- [ ] G7. Run the 60s fuzz again and the full test suite with `-race`.
- [ ] G8. Tick all M0 boxes in `roadmap_server_v1.md`; tag `server-m0`.

### M0 exit gate
- [ ] CI green on a clean checkout.
- [ ] Fuzzing runs 60s with no failures.
- [ ] Config validation matrix passes (every rule D2.x has a test).
- [ ] Handshake tests pass over a real WebSocket.
- [ ] `docs/fixtures/` is committed and up to date.

---

## Suggested Order & Commit Plan

| Order | Phase | Commit |
|---|---|---|
| 1 | A | `chore(server): init Go module`, `chore: add dev script`, `ci(server): add workflow` |
| 2 | B | `feat(server): health endpoint and graceful shutdown` |
| 3 | C | `feat(protocol): codecs, fixtures and fuzzing` |
| 4 | D | `feat(config): session config, validation and floor prices` |
| 5 | E | `feat(api): config validate and current endpoints` |
| 6 | F | `feat(ws): handshake, guest tokens and connection hygiene` |
| 7 | G | `docs: game rules and protocol`, `build: Dockerfile and compose` |

Phases C and D are independent and can run in parallel once B is done. E needs D; F needs C and B.

## Decisions Needed Before Starting

1. **Go module path:** for example `github.com/<your-user>/corsair-io/server`. Needed in A1.1.
2. **World size:** 8000×8000 (v8 default) or smaller for M1 playtests (D1.2).
3. **WebSocket library:** `coder/websocket` (recommended) or `gorilla/websocket`.
4. **CI host:** GitHub Actions assumed. There is no remote yet.

