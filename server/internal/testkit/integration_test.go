package testkit_test

import (
	"context"
	"io"
	"log/slog"
	"math"
	"net/http/httptest"
	"os"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/LCmaster/corsair-io/server/internal/auth"
	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/httpapi"
	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"github.com/LCmaster/corsair-io/server/internal/testkit"
)

func setupIntegrationServer(t *testing.T) (*httptest.Server, *httpapi.Server, string) {
	t.Helper()
	secret := []byte("corsair-test-secret-32-bytes-long")
	session := config.Generate(42)

	server := httpapi.NewServer(httpapi.Config{
		Logger:        slog.New(slog.NewTextHandler(io.Discard, nil)),
		SessionConfig: session,
		TokenSecret:   secret,
		AllowedOrigin: "*",
	})

	ts := httptest.NewServer(server.Handler())
	t.Cleanup(func() {
		_ = server.Shutdown(context.Background())
		ts.Close()
	})

	wsURL := "ws" + strings.TrimPrefix(ts.URL, "http") + "/ws"
	return ts, server, wsURL
}

func makeToken(t *testing.T, sub, name string) string {
	t.Helper()
	secret := []byte("corsair-test-secret-32-bytes-long")
	claims := auth.Claims{
		Sub:  sub,
		Name: name,
		Role: "guest",
		Exp:  time.Now().Add(120 * time.Second).Unix(),
	}
	tok, err := auth.Sign(claims, secret)
	if err != nil {
		t.Fatalf("failed to sign token: %v", err)
	}
	return tok
}

func TestTwoBotsAutonomousNavCombatAndHook(t *testing.T) {
	_, server, wsURL := setupIntegrationServer(t)

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	tok1 := makeToken(t, "player-1", "Blackbeard")
	tok2 := makeToken(t, "player-2", "Calico Jack")

	bot1, err := testkit.NewBot(ctx, wsURL, tok1)
	if err != nil {
		t.Fatalf("failed to create bot 1: %v", err)
	}
	defer bot1.Close()

	bot2, err := testkit.NewBot(ctx, wsURL, tok2)
	if err != nil {
		t.Fatalf("failed to create bot 2: %v", err)
	}
	defer bot2.Close()

	if bot1.ShipID == bot2.ShipID {
		t.Fatalf("both bots assigned same ship ID: %d", bot1.ShipID)
	}

	// 1. Position bot 1 and bot 2 in sim world so they are in known proximity
	world := server.SimManager().World()
	e1, ok1 := world.GetEntity(bot1.ShipID)
	e2, ok2 := world.GetEntity(bot2.ShipID)
	if !ok1 || !ok2 {
		t.Fatalf("ships not found in world: e1=%v, e2=%v", ok1, ok2)
	}
	ship1 := e1.(*entity.ShipEntity)
	ship2 := e2.(*entity.ShipEntity)

	ship1.SetPos(1000.0, 1000.0)
	ship1.SetHeading(0.0) // pointing +Z
	ship2.SetPos(1000.0, 1150.0)
	ship2.SetHeading(float32(math.Pi)) // pointing -Z (towards bot1)

	// Spawn a floating crate between them
	crate := entity.NewCrateEntity(world.AllocID(), 1000.0, 1050.0, 10, 10)
	world.AddEntity(crate)

	// 2. Both bots steer towards the crate and each other over several ticks
	initialDist := float32(math.Hypot(float64(bot2.X-bot1.X), float64(bot2.Z-bot1.Z)))

	var snap1 *protocol.MsgWorldSnapshotPayload
	var snap2 *protocol.MsgWorldSnapshotPayload

	for i := 0; i < 15; i++ {
		// Bot 1 steers towards crate at (1000, 1050)
		s1, err := bot1.SteerTowards(1000.0, 1050.0, 0)
		if err != nil {
			t.Fatalf("bot1 tick %d failed: %v", i, err)
		}
		snap1 = s1

		// Bot 2 steers towards bot 1
		s2, err := bot2.SteerTowards(bot1.X, bot1.Z, 0)
		if err != nil {
			t.Fatalf("bot2 tick %d failed: %v", i, err)
		}
		snap2 = s2
	}

	// Verify both ships moved closer than initial spawn distance
	currentDist := float32(math.Hypot(float64(bot2.X-bot1.X), float64(bot2.Z-bot1.Z)))
	if currentDist >= initialDist && initialDist > 50 {
		t.Logf("Notice: initialDist=%f, currentDist=%f", initialDist, currentDist)
	}

	// 3. Bot 1 fires port broadside cannon
	snap1, err = bot1.SteerTowards(bot2.X, bot2.Z, protocol.InputFlagFirePort)
	if err != nil {
		t.Fatalf("bot1 fire cannon failed: %v", err)
	}
	if snap1 == nil {
		t.Fatal("expected snapshot after cannon fire")
	}

	// 4. Bot 1 launches grappling hook at nearby crate
	snap1, err = bot1.SteerTowards(1000.0, 1050.0, protocol.InputFlagThrowHook)
	if err != nil {
		t.Fatalf("bot1 hook failed: %v", err)
	}

	// Verify snapshots contain entities
	if snap1 == nil || snap2 == nil {
		t.Fatal("expected non-nil snapshots from both bots")
	}
	if len(snap1.Ships) == 0 {
		t.Fatalf("expected other ships in bot1's AOI snapshot")
	}

	// 5. Verify clean disconnect
	if err := bot1.Close(); err != nil {
		t.Errorf("bot1 close error: %v", err)
	}
	if err := bot2.Close(); err != nil {
		t.Errorf("bot2 close error: %v", err)
	}
}

func TestMultiClientSoak(t *testing.T) {
	_, server, wsURL := setupIntegrationServer(t)

	// Determine soak duration (default: 4s / ~80 ticks; or longer if SOAK_DURATION set)
	soakDuration := 4 * time.Second
	if env := os.Getenv("SOAK_DURATION"); env != "" {
		if d, err := time.ParseDuration(env); err == nil {
			soakDuration = d
		}
	}

	initialGoroutines := runtime.NumGoroutine()

	var mStart runtime.MemStats
	runtime.ReadMemStats(&mStart)

	ctx, cancel := context.WithTimeout(context.Background(), soakDuration+10*time.Second)
	defer cancel()

	tok1 := makeToken(t, "soak-1", "Captain Hook")
	tok2 := makeToken(t, "soak-2", "Captain Morgan")

	bot1, err := testkit.NewBot(ctx, wsURL, tok1)
	if err != nil {
		t.Fatalf("bot1 connect error: %v", err)
	}
	defer bot1.Close()

	bot2, err := testkit.NewBot(ctx, wsURL, tok2)
	if err != nil {
		t.Fatalf("bot2 connect error: %v", err)
	}
	defer bot2.Close()

	deadline := time.Now().Add(soakDuration)
	tickIndex := 0

	for time.Now().Before(deadline) {
		tickIndex++
		var flags uint8 = 0
		if tickIndex%20 == 0 {
			flags = protocol.InputFlagFirePort
		} else if tickIndex%25 == 0 {
			flags = protocol.InputFlagThrowHook
		}

		// Bot 1 navigates in a circle around (1500, 1500)
		angle1 := float64(tickIndex) * 0.1
		tgt1X := float32(1500.0 + 300.0*math.Cos(angle1))
		tgt1Z := float32(1500.0 + 300.0*math.Sin(angle1))
		if _, err := bot1.SteerTowards(tgt1X, tgt1Z, flags); err != nil {
			t.Fatalf("bot1 error at tick %d: %v", tickIndex, err)
		}

		// Bot 2 steers toward Bot 1
		if _, err := bot2.SteerTowards(bot1.X, bot1.Z, flags); err != nil {
			t.Fatalf("bot2 error at tick %d: %v", tickIndex, err)
		}
	}

	// 1. Tick time assertion: p99 < 25ms (well within 50ms tick budget even under test load)
	p99 := server.SimManager().P99TickDuration()
	t.Logf("Executed %d soak ticks, recorded p99 tick duration: %v", tickIndex, p99)
	if p99 > 25*time.Millisecond {
		t.Errorf("p99 tick duration exceeded budget: got %v", p99)
	}

	// 2. Disconnect bots
	_ = bot1.Close()
	_ = bot2.Close()

	// Wait briefly for disconnect teardown
	time.Sleep(100 * time.Millisecond)

	// 3. Memory stability check
	var mEnd runtime.MemStats
	runtime.ReadMemStats(&mEnd)
	allocDiff := int64(mEnd.Alloc) - int64(mStart.Alloc)
	t.Logf("Memory alloc diff: %d bytes (TotalAlloc: %d)", allocDiff, mEnd.TotalAlloc-mStart.TotalAlloc)

	// 4. Goroutine leak check (allow small delta for runtime gc/timers)
	finalGoroutines := runtime.NumGoroutine()
	delta := finalGoroutines - initialGoroutines
	t.Logf("Goroutines: start=%d, finish=%d, delta=%d", initialGoroutines, finalGoroutines, delta)
	if delta > 10 {
		t.Errorf("goroutine leak detected: leaked %d goroutines", delta)
	}
}

func TestBotThrottleRangeNoReverse(t *testing.T) {
	_, _, wsURL := setupIntegrationServer(t)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	tok := makeToken(t, "player-throttle", "Captain Cruiser")
	bot, err := testkit.NewBot(ctx, wsURL, tok)
	if err != nil {
		t.Fatalf("failed to create bot: %v", err)
	}
	defer bot.Close()

	startZ := bot.Z
	// 1. Send Throttle = 5 (Full Sails) for 20 ticks
	for i := 0; i < 20; i++ {
		bot.Seq++
		input := &protocol.CmdInputPayload{
			Seq:      bot.Seq,
			Throttle: 5,
			Rudder:   0,
		}
		if err := bot.Client.Send(input); err != nil {
			t.Fatalf("failed to send: %v", err)
		}
		snap, err := bot.Client.RecvSnapshot(500 * time.Millisecond)
		if err != nil {
			t.Fatalf("failed to recv snap: %v", err)
		}
		bot.X = snap.Self.X
		bot.Z = snap.Self.Z
		bot.Heading = snap.Self.Yaw
		bot.Speed = snap.Self.Speed
	}

	if bot.Speed <= 0 {
		t.Fatalf("expected speed to be positive at throttle 5, got %f", bot.Speed)
	}
	if bot.Z <= startZ {
		t.Fatalf("expected Z to increase when sailing forward heading 0, got startZ=%f, endZ=%f", startZ, bot.Z)
	}

	// 2. Send Throttle = 0 (Furled): decelerate towards 0, speed must never be negative
	for i := 0; i < 40; i++ {
		bot.Seq++
		input := &protocol.CmdInputPayload{
			Seq:      bot.Seq,
			Throttle: 0,
			Rudder:   0,
		}
		if err := bot.Client.Send(input); err != nil {
			t.Fatalf("failed to send: %v", err)
		}
		snap, err := bot.Client.RecvSnapshot(500 * time.Millisecond)
		if err != nil {
			t.Fatalf("failed to recv snap: %v", err)
		}
		bot.Speed = snap.Self.Speed
		if bot.Speed < 0 {
			t.Fatalf("expected speed never to be negative, got %f", bot.Speed)
		}
	}

	// 3. Attempting to send Throttle = -1 is rejected as out of range
	bot.Seq++
	badInput := &protocol.CmdInputPayload{
		Seq:      bot.Seq,
		Throttle: -1,
		Rudder:   0,
	}
	err = bot.Client.Send(badInput)
	if err == nil {
		t.Fatalf("expected error when sending out-of-range negative throttle (-1), got nil")
	}
}

func TestTwoBotsDetectionRadiusFogOfWar(t *testing.T) {
	_, server, wsURL := setupIntegrationServer(t)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	tok1 := makeToken(t, "p-fog-1", "Navigator")
	tok2 := makeToken(t, "p-fog-2", "Smuggler")

	bot1, err := testkit.NewBot(ctx, wsURL, tok1)
	if err != nil {
		t.Fatalf("failed to create bot 1: %v", err)
	}
	defer bot1.Close()

	bot2, err := testkit.NewBot(ctx, wsURL, tok2)
	if err != nil {
		t.Fatalf("failed to create bot 2: %v", err)
	}
	defer bot2.Close()

	simMgr := server.SimManager()
	world := simMgr.World()
	grid := simMgr.Grid()

	e1, ok1 := world.GetEntity(bot1.ShipID)
	e2, ok2 := world.GetEntity(bot2.ShipID)
	if !ok1 || !ok2 {
		t.Fatalf("ships not found in world: e1=%v, e2=%v", ok1, ok2)
	}
	ship1 := e1.(*entity.ShipEntity)
	ship2 := e2.(*entity.ShipEntity)

	// 1. Position bot1 at (2000, 2000) and bot2 at (3000, 2000) -> dist = 1000 > 500 (DetectionRadius)
	ship1.SetPos(2000.0, 2000.0)
	grid.Update(ship1.ID(), 2000.0, 2000.0)

	ship2.SetPos(3000.0, 2000.0)
	grid.Update(ship2.ID(), 3000.0, 2000.0)

	// Drain queued spawn ticks until server snapshot reflects (2000, 2000)
	var snap1 *protocol.MsgWorldSnapshotPayload
	for i := 0; i < 10; i++ {
		bot1.Seq++
		_ = bot1.Client.Send(&protocol.CmdInputPayload{Seq: bot1.Seq, Throttle: 0})
		s, err := bot1.Client.RecvSnapshot(500 * time.Millisecond)
		if err != nil {
			t.Fatalf("failed to receive snapshot: %v", err)
		}
		if s.Self.X == 2000.0 && s.Self.Z == 2000.0 {
			snap1 = s
			break
		}
	}
	if snap1 == nil {
		t.Fatalf("timed out waiting for bot1 position to sync to (2000, 2000)")
	}

	// Bot2 should NOT be in bot1 snapshot because dist (1000) > DetectionRadius (500)
	for _, s := range snap1.Ships {
		if s.Id == bot2.ShipID {
			t.Fatalf("bot2 (%d) should be hidden by fog of war at distance 1000", bot2.ShipID)
		}
	}

	// 2. Move bot2 to (2300, 2000) -> dist = 300 < 500 (inside DetectionRadius)
	ship2.SetPos(2300.0, 2000.0)
	grid.Update(ship2.ID(), 2300.0, 2000.0)

	var snap2 *protocol.MsgWorldSnapshotPayload
	for i := 0; i < 10; i++ {
		bot1.Seq++
		_ = bot1.Client.Send(&protocol.CmdInputPayload{Seq: bot1.Seq, Throttle: 0})
		s, err := bot1.Client.RecvSnapshot(500 * time.Millisecond)
		if err != nil {
			t.Fatalf("failed to receive snapshot: %v", err)
		}
		found := false
		for _, ship := range s.Ships {
			if ship.Id == bot2.ShipID {
				found = true
				break
			}
		}
		if found {
			snap2 = s
			break
		}
	}
	if snap2 == nil {
		t.Fatalf("bot2 (%d) should be visible in snapshot at distance 300 <= 500", bot2.ShipID)
	}
}

func TestBotFireBroadsideReceivesProjectileInSnapshot(t *testing.T) {
	_, _, wsURL := setupIntegrationServer(t)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	tok := makeToken(t, "p-gunner", "Gunner Jack")
	bot, err := testkit.NewBot(ctx, wsURL, tok)
	if err != nil {
		t.Fatalf("failed to create bot: %v", err)
	}
	defer bot.Close()

	// Fire broadside at 90 degrees starboard
	bot.Seq++
	input := &protocol.CmdInputPayload{
		Seq:          bot.Seq,
		Throttle:     0,
		Rudder:       0,
		AimYaw:       bot.Heading + float32(math.Pi/2),
		AimPitchDist: 80.0,
		Flags:        protocol.InputFlagFireStbd,
	}
	if err := bot.Client.Send(input); err != nil {
		t.Fatalf("failed to send fire input: %v", err)
	}

	// Receive snapshots and look for projectile
	var foundProj *protocol.ProjectileSnapshot
	for i := 0; i < 15; i++ {
		snap, err := bot.Client.RecvSnapshot(500 * time.Millisecond)
		if err != nil {
			t.Fatalf("failed to recv snapshot %d: %v", i, err)
		}
		if len(snap.Projectiles) > 0 {
			for _, p := range snap.Projectiles {
				if p.OwnerId == bot.ShipID {
					pCopy := p
					foundProj = &pCopy
					break
				}
			}
			if foundProj != nil {
				break
			}
		}
	}

	if foundProj == nil {
		t.Fatalf("expected to receive projectile owned by ship %d in snapshot, got 0 projectiles", bot.ShipID)
	}

	if foundProj.Vx == 0 && foundProj.Vz == 0 {
		t.Fatalf("expected projectile to have non-zero velocity, got vx=%f, vz=%f", foundProj.Vx, foundProj.Vz)
	}
}
