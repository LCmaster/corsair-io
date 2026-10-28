package sim

import (
	"sync"
	"sync/atomic"
	"time"
)

const (
	// TickRate defines simulation frequency (20 Hz).
	TickRate = 20
	// TickInterval is 50ms per step.
	TickInterval = 50 * time.Millisecond
	// TickDT is fixed dt in seconds.
	TickDT = float32(0.05)
)

// StepFunc is invoked on each simulation tick.
type StepFunc func(tick uint64, dt float32)

// Loop drives the fixed 20 Hz simulation tick.
type Loop struct {
	clock    Clock
	stepFn   StepFunc
	ticker   Ticker
	stopCh   chan struct{}
	doneCh   chan struct{}
	tick     atomic.Uint64
	overruns atomic.Uint64
	running  sync.Mutex
	isRun    bool
}

// NewLoop creates a Loop driven by the provided Clock.
func NewLoop(clock Clock, stepFn StepFunc) *Loop {
	return &Loop{
		clock:  clock,
		stepFn: stepFn,
	}
}

// Start begins the simulation loop in a background goroutine.
func (l *Loop) Start() {
	l.running.Lock()
	defer l.running.Unlock()

	if l.isRun {
		return
	}
	l.isRun = true
	l.stopCh = make(chan struct{})
	l.doneCh = make(chan struct{})
	l.ticker = l.clock.NewTicker(TickInterval)

	go l.run()
}

// Stop halts the simulation loop gracefully.
func (l *Loop) Stop() {
	l.running.Lock()
	if !l.isRun {
		l.running.Unlock()
		return
	}
	l.isRun = false
	close(l.stopCh)
	l.ticker.Stop()
	l.running.Unlock()

	<-l.doneCh
}

// Tick returns the current tick number.
func (l *Loop) Tick() uint64 {
	return l.tick.Load()
}

// Overruns returns the total count of lagged/skipped ticks.
func (l *Loop) Overruns() uint64 {
	return l.overruns.Load()
}

func (l *Loop) run() {
	defer close(l.doneCh)

	for {
		select {
		case <-l.stopCh:
			return
		case _, ok := <-l.ticker.C():
			if !ok {
				return
			}
			t := l.tick.Add(1)
			l.stepFn(t, TickDT)
		}
	}
}
