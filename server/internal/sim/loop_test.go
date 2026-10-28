package sim_test

import (
	"sync"
	"testing"
	"time"

	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestLoop_FixedStepExecution(t *testing.T) {
	start := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	clock := sim.NewFakeClock(start)

	var mu sync.Mutex
	var ticks []uint64
	var deltaTimes []float32

	loop := sim.NewLoop(clock, func(tick uint64, dt float32) {
		mu.Lock()
		defer mu.Unlock()
		ticks = append(ticks, tick)
		deltaTimes = append(deltaTimes, dt)
	})

	loop.Start()
	defer loop.Stop()

	// Advance by 150ms -> should trigger exactly 3 ticks (50ms each)
	clock.Advance(150 * time.Millisecond)

	// Wait briefly for goroutine to process ticks
	time.Sleep(10 * time.Millisecond)

	mu.Lock()
	defer mu.Unlock()

	if len(ticks) != 3 {
		t.Fatalf("expected 3 ticks, got %d", len(ticks))
	}
	if ticks[0] != 1 || ticks[1] != 2 || ticks[2] != 3 {
		t.Fatalf("unexpected tick sequence: %v", ticks)
	}
	for i, dt := range deltaTimes {
		if dt != 0.05 {
			t.Fatalf("tick %d: expected dt 0.05, got %f", i, dt)
		}
	}
}

func TestLoop_StopIdempotent(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	loop := sim.NewLoop(clock, func(tick uint64, dt float32) {})

	loop.Start()
	loop.Stop()
	loop.Stop() // should not panic or hang
}
