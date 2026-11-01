package wsapi

import (
	"log/slog"
	"math"
	"net"
	"net/http"
	"strconv"
	"sync"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/LCmaster/corsair-io/server/internal/sim"
	"github.com/LCmaster/corsair-io/server/internal/sim/economy"
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"github.com/coder/websocket"
)

// ManagerConfig holds dependencies for the WebSocket manager.
type ManagerConfig struct {
	TokenSecret   []byte
	SessionConfig *config.Session
	SimManager    *sim.Manager
	Logger        *slog.Logger
	AllowedOrigin string
	MaxConns      int
	MaxPerIP      int
}

// Manager orchestrates all WebSocket clients and routing.
type Manager struct {
	tokenSecret   []byte
	sessionConfig *config.Session
	simManager    *sim.Manager
	logger        *slog.Logger
	allowedOrigin string
	maxConns      int
	maxPerIP      int

	mu           sync.RWMutex
	conns        map[uint32]*Connection
	ipCount      map[string]int
	shuttingDown bool
}

// NewManager creates a WebSocket manager instance.
func NewManager(cfg ManagerConfig) *Manager {
	if cfg.Logger == nil {
		cfg.Logger = slog.Default()
	}
	if cfg.MaxConns <= 0 {
		cfg.MaxConns = 32
	}
	if cfg.MaxPerIP <= 0 {
		cfg.MaxPerIP = 10
	}

	if cfg.SessionConfig != nil && cfg.SimManager != nil && len(cfg.SessionConfig.Islands) > 0 {
		cfg.SimManager.World().SetIslands(cfg.SessionConfig.Islands)
	}

	return &Manager{
		tokenSecret:   cfg.TokenSecret,
		sessionConfig: cfg.SessionConfig,
		simManager:    cfg.SimManager,
		logger:        cfg.Logger,
		allowedOrigin: cfg.AllowedOrigin,
		maxConns:      cfg.MaxConns,
		maxPerIP:      cfg.MaxPerIP,
		conns:         make(map[uint32]*Connection),
		ipCount:       make(map[string]int),
	}
}

// ServeHTTP handles the WebSocket upgrade request.
func (m *Manager) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}

	m.mu.Lock()
	if m.shuttingDown {
		m.mu.Unlock()
		http.Error(w, "server is shutting down", http.StatusServiceUnavailable)
		return
	}
	if len(m.conns) >= m.maxConns {
		m.mu.Unlock()
		http.Error(w, "server connection limit reached", http.StatusServiceUnavailable)
		return
	}
	if m.ipCount[host] >= m.maxPerIP {
		m.mu.Unlock()
		http.Error(w, "per-IP connection limit reached", http.StatusTooManyRequests)
		return
	}
	m.ipCount[host]++
	m.mu.Unlock()

	opts := &websocket.AcceptOptions{
		OriginPatterns: []string{"*"},
	}
	if m.allowedOrigin != "" && m.allowedOrigin != "*" {
		opts.OriginPatterns = []string{m.allowedOrigin}
	}

	ws, err := websocket.Accept(w, r, opts)
	if err != nil {
		m.mu.Lock()
		m.ipCount[host]--
		if m.ipCount[host] <= 0 {
			delete(m.ipCount, host)
		}
		m.mu.Unlock()
		return
	}

	ws.SetReadLimit(protocol.MaxPacketSize)

	conn := newConnection(r.Context(), ws, m, r.RemoteAddr)
	m.mu.Lock()
	m.conns[conn.id] = conn
	m.mu.Unlock()

	conn.Run()
}

func (m *Manager) removeConnection(c *Connection) {
	if m.simManager != nil && c.shipId != 0 {
		m.simManager.UnregisterClient(c.shipId)
		m.simManager.SessionManager().HandlePlayerDisconnect(c.playerSub)
	}

	host, _, err := net.SplitHostPort(c.remoteAddr)
	if err != nil {
		host = c.remoteAddr
	}

	m.mu.Lock()
	delete(m.conns, c.id)
	m.ipCount[host]--
	if m.ipCount[host] <= 0 {
		delete(m.ipCount, host)
	}
	m.mu.Unlock()
}

func (m *Manager) handlePacket(c *Connection, msg protocol.Message) {
	switch msg.Opcode() {
	case protocol.CmdInput:
		if m.simManager != nil {
			input := msg.(*protocol.CmdInputPayload)
			if input.Flags&protocol.InputFlagRespawn != 0 {
				_, shipExists := m.simManager.World().GetEntity(c.shipId)
				if !shipExists {
					captainName := c.playerName
					if captainName == "" {
						captainName = "Captain"
					}
					sub := c.playerSub
					if sub == "" {
						sub = strconv.FormatUint(uint64(c.playerId), 10)
					}
					newShip, err := m.simManager.SessionManager().RespawnPlayer(sub, captainName)
					if err == nil && newShip != nil {
						m.simManager.UnregisterClient(c.shipId)
						c.shipId = newShip.ID()
						m.simManager.RegisterClient(c.shipId, func(snap *protocol.MsgWorldSnapshotPayload) {
							_ = c.SendMessage(snap)
						})
						m.simManager.RegisterEventSink(c.shipId, func(ev *protocol.MsgCombatEventPayload) {
							_ = c.SendMessage(ev)
						})
					}
					return
				}
			}

			if c.shipId != 0 {
				if ent, ok := m.simManager.World().GetEntity(c.shipId); ok && ent.Type() == entity.EntityShip {
					ship := ent.(*entity.ShipEntity)
					if input.Flags&protocol.InputFlagToggleDock != 0 {
					docked, _ := economy.ToggleDock(m.simManager.World().Islands(), ship)
					if docked {
						bankCap := uint32(10000)
						if m.sessionConfig != nil && m.sessionConfig.BankCap > 0 {
							bankCap = m.sessionConfig.BankCap
						}
						portHandler := economy.NewPortHandler(m.simManager.World(), bankCap)
						if marketPayload, err := portHandler.BuildPortMarketPayload(ship); err == nil && marketPayload != nil {
							_ = c.SendMessage(marketPayload)
						}
					}
				}
				if ship.IsDocked() {
					ship.SetThrottle(0)
					ship.SetRudder(0)
				} else {
					ship.SetThrottle(input.Throttle)
					ship.SetRudder(input.Rudder)
				}
				if (input.Flags&0x01 != 0 || input.Flags&0x02 != 0) && !ship.IsDocked() {
					_, _ = sim.FireBroadside(m.simManager.World(), ship, input.AimYaw, input.AimPitchDist)
				}
				if input.Flags&0x04 != 0 && !ship.IsDocked() {
					aimYaw := input.AimYaw
					aimDist := input.AimPitchDist
					if aimDist <= 0 || aimDist > sim.HookMaxRange {
						aimDist = sim.HookMaxRange
					}
					targetX := ship.X() + float32(math.Sin(float64(aimYaw)))*aimDist
					targetZ := ship.Z() + float32(math.Cos(float64(aimYaw)))*aimDist

					var bestCrate *entity.CrateEntity
					var bestDistSq float32 = 25.0 * 25.0 // within 25m of cursor target point

					for _, cr := range m.simManager.World().Crates() {
						dx := cr.X() - ship.X()
						dz := cr.Z() - ship.Z()
						if dx*dx+dz*dz <= (sim.HookMaxRange+10.0)*(sim.HookMaxRange+10.0) {
							cdx := cr.X() - targetX
							cdz := cr.Z() - targetZ
							tDistSq := cdx*cdx + cdz*cdz
							if tDistSq < bestDistSq {
								bestDistSq = tDistSq
								bestCrate = cr
							}
						}
					}

					// Fallback: if no crate near cursor, find nearest crate within 70m of ship
					if bestCrate == nil {
						var closestShipDistSq float32 = sim.HookMaxRange * sim.HookMaxRange
						for _, cr := range m.simManager.World().Crates() {
							dx := cr.X() - ship.X()
							dz := cr.Z() - ship.Z()
							dSq := dx*dx + dz*dz
							if dSq <= closestShipDistSq {
								closestShipDistSq = dSq
								bestCrate = cr
							}
						}
					}

					if bestCrate != nil {
						_ = sim.LaunchHook(m.simManager.World(), ship, bestCrate.ID())
					} else if ship.HookState() == entity.HookStateIdle && ship.HookCooldownSec() <= 0 {
						ship.SetHookState(entity.HookStateCooldown)
						ship.SetHookCooldownSec(sim.HookCooldownDurationSec)
					}
				}
				if input.Flags&protocol.InputFlagToggleRepair != 0 {
					_, _ = sim.RepairShip(m.simManager.World(), ship)
				}
			}
		}
	}
	case protocol.CmdChat:
		// Echo/relay in future milestone
	case protocol.CmdPortAction:
		if m.simManager != nil && c.shipId != 0 {
			if ent, ok := m.simManager.World().GetEntity(c.shipId); ok && ent.Type() == entity.EntityShip {
				ship := ent.(*entity.ShipEntity)
				action := msg.(*protocol.CmdPortActionPayload)
				bankCap := uint32(10000)
				if m.sessionConfig != nil && m.sessionConfig.BankCap > 0 {
					bankCap = m.sessionConfig.BankCap
				}
				portHandler := economy.NewPortHandler(m.simManager.World(), bankCap)
				reply, err := portHandler.HandlePortAction(ship, action)
				if err != nil {
					c.logger.Debug("port action rejected", "action", action.ActionType, "error", err)
				} else if reply != nil {
					_ = c.SendMessage(reply)
				}
			}
		}
	default:
		c.logger.Debug("received message", "opcode", msg.Opcode())
	}
}

func (m *Manager) buildWelcomeMessage(playerId, shipId uint32) *protocol.MsgWelcomePayload {
	var islands []protocol.IslandSnapshot
	var sandbars []protocol.SandbarSnapshot
	var worldSize float32 = 8000
	var bankCap uint32 = 10000

	if m.sessionConfig != nil {
		worldSize = m.sessionConfig.WorldSize
		bankCap = m.sessionConfig.BankCap
		for _, isle := range m.sessionConfig.Islands {
			islands = append(islands, protocol.IslandSnapshot{
				Id:         isle.Id,
				Name:       isle.Name,
				X:          isle.X,
				Z:          isle.Z,
				Radius:     isle.Radius,
				DockRadius: isle.DockRadius,
			})
		}
		for _, sb := range m.sessionConfig.Sandbars {
			sandbars = append(sandbars, protocol.SandbarSnapshot{
				Id:     sb.Id,
				X:      sb.X,
				Z:      sb.Z,
				Radius: sb.Radius,
			})
		}
	}

	return &protocol.MsgWelcomePayload{
		PlayerId:    playerId,
		ShipId:      shipId,
		Role:        protocol.RoleCaptain,
		CurrentTick: 1,
		WorldSize:   uint32(worldSize),
		BankCap:     bankCap,
		Islands:     islands,
		Sandbars:    sandbars,
	}
}

// CloseAll gracefully terminates all active WebSocket connections.
func (m *Manager) CloseAll() {
	m.mu.Lock()
	m.shuttingDown = true
	conns := make([]*Connection, 0, len(m.conns))
	for _, c := range m.conns {
		conns = append(conns, c)
	}
	m.mu.Unlock()

	for _, c := range conns {
		c.Close(CloseServerShuttingDown, "server shutting down")
	}
}

// ActiveConnections returns the number of currently open WebSocket connections.
func (m *Manager) ActiveConnections() int {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return len(m.conns)
}

// MaxConns returns the configured maximum concurrent connection limit.
func (m *Manager) MaxConns() int {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.maxConns
}
