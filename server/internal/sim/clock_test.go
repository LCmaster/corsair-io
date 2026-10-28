package sim_test

import (
	"testing"
	"time"

	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestFakeClock_AdvanceAndNow(t *testing.T) {
	start := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	clock := sim.NewFakeClock(start)

	if got := clock.Now(); !got.Equal(start) {
		t.Fatalf("expected Now() = %v, got %v", start, got)
	}

	clock.Advance(50 * time.Millisecond)
	expected := start.Add(50 * time.Millisecond)
	if got := clock.Now(); !got.Equal(expected) {
		t.Fatalf("expected Now() after advance = %v, got %v", expected, got)
	}
}

func TestFakeClock_Ticker(t *testing.T) {
	start := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	clock := sim.NewFakeClock(start)

	step := 50 * time.Millisecond
	ticker := clock.NewTicker(step)
	defer ticker.Stop()

	// Initially, no ticks should be queued.
	select {
	case <-ticker.C():
		t.Fatal("unexpected tick before advancing")
	default:
	}

	// Advance less than step -> no tick
	clock.Advance(20 * time.Millisecond)
	select {
	case <-ticker.C():
		t.Fatal("unexpected tick before step duration")
	default:
	}

	// Advance past step -> tick fired
	clock.Advance(30 * time.Millisecond)
	select {
	case now := <-ticker.C():
		if !now.Equal(start.Add(50 * time.Millisecond)) {
			t.Fatalf("unexpected tick time: %v", now)
		}
	default:
		t.Fatal("expected tick after advancing full step")
	}
}
