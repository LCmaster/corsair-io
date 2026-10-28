package sim

import (
	"sync"
	"time"
)

// Clock abstracts time for deterministic simulation testing.
type Clock interface {
	Now() time.Time
	NewTicker(d time.Duration) Ticker
}

// Ticker wraps a channel that delivers clock ticks.
type Ticker interface {
	C() <-chan time.Time
	Stop()
}

// RealClock implements Clock using the standard time package.
type RealClock struct{}

func NewRealClock() *RealClock {
	return &RealClock{}
}

func (r *RealClock) Now() time.Time {
	return time.Now()
}

func (r *RealClock) NewTicker(d time.Duration) Ticker {
	t := time.NewTicker(d)
	return &realTicker{t: t}
}

type realTicker struct {
	t *time.Ticker
}

func (rt *realTicker) C() <-chan time.Time {
	return rt.t.C
}

func (rt *realTicker) Stop() {
	rt.t.Stop()
}

// FakeClock allows manual advancement of time for deterministic tests.
type FakeClock struct {
	mu      sync.Mutex
	now     time.Time
	tickers []*fakeTicker
}

func NewFakeClock(start time.Time) *FakeClock {
	return &FakeClock{
		now: start,
	}
}

func (fc *FakeClock) Now() time.Time {
	fc.mu.Lock()
	defer fc.mu.Unlock()
	return fc.now
}

func (fc *FakeClock) Advance(d time.Duration) {
	fc.mu.Lock()
	defer fc.mu.Unlock()

	fc.now = fc.now.Add(d)
	for _, t := range fc.tickers {
		t.maybeTick(fc.now)
	}
}

func (fc *FakeClock) NewTicker(d time.Duration) Ticker {
	fc.mu.Lock()
	defer fc.mu.Unlock()

	ft := &fakeTicker{
		interval: d,
		nextTick: fc.now.Add(d),
		c:        make(chan time.Time, 100),
		clock:    fc,
	}
	fc.tickers = append(fc.tickers, ft)
	return ft
}

func (fc *FakeClock) removeTicker(ft *fakeTicker) {
	fc.mu.Lock()
	defer fc.mu.Unlock()

	for i, t := range fc.tickers {
		if t == ft {
			fc.tickers = append(fc.tickers[:i], fc.tickers[i+1:]...)
			break
		}
	}
}

type fakeTicker struct {
	interval time.Duration
	nextTick time.Time
	c        chan time.Time
	clock    *FakeClock
	stopped  bool
}

func (ft *fakeTicker) C() <-chan time.Time {
	return ft.c
}

func (ft *fakeTicker) Stop() {
	ft.stopped = true
	ft.clock.removeTicker(ft)
}

func (ft *fakeTicker) maybeTick(now time.Time) {
	if ft.stopped {
		return
	}
	for !now.Before(ft.nextTick) {
		select {
		case ft.c <- ft.nextTick:
		default:
		}
		ft.nextTick = ft.nextTick.Add(ft.interval)
	}
}
