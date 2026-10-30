package wsapi

import (
	"context"
	"errors"
	"log/slog"
	"sync"
	"sync/atomic"
	"time"

	"github.com/LCmaster/corsair-io/server/internal/auth"
	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/coder/websocket"
)

type ConnectionState int32

const (
	StateAwaitingAuth ConnectionState = iota
	StateAuthenticated
	StateClosing
)

var idCounter uint32 = 100

// Connection manages the lifecycle of a single WebSocket client.
type Connection struct {
	id         uint32
	conn       *websocket.Conn
	state      atomic.Int32
	manager    *Manager
	logger     *slog.Logger
	remoteAddr string
	sendQueue  chan []byte
	ctx        context.Context
	cancel     context.CancelFunc
	closeOnce  sync.Once
	playerId   uint32
	shipId     uint32
	playerName string
	playerSub  string
}

func newConnection(ctx context.Context, ws *websocket.Conn, mgr *Manager, remoteAddr string) *Connection {
	connCtx, cancel := context.WithCancel(ctx)
	cid := atomic.AddUint32(&idCounter, 1)

	c := &Connection{
		id:         cid,
		conn:       ws,
		manager:    mgr,
		logger:     mgr.logger.With("cid", cid, "remote", remoteAddr),
		remoteAddr: remoteAddr,
		sendQueue:  make(chan []byte, 128),
		ctx:        connCtx,
		cancel:     cancel,
		playerId:   cid,
		shipId:     cid,
	}
	c.state.Store(int32(StateAwaitingAuth))
	return c
}

// Run begins the reader and writer loops.
func (c *Connection) Run() {
	var wg sync.WaitGroup
	wg.Add(2)

	go func() {
		defer wg.Done()
		c.writerLoop()
	}()

	go func() {
		defer wg.Done()
		c.readerLoop()
	}()

	wg.Wait()
	c.Close(CloseNormalClosure, "connection closed")
}

func (c *Connection) writerLoop() {
	for {
		select {
		case <-c.ctx.Done():
			return
		case msg, ok := <-c.sendQueue:
			if !ok {
				return
			}
			writeCtx, writeCancel := context.WithTimeout(c.ctx, 3*time.Second)
			err := c.conn.Write(writeCtx, websocket.MessageBinary, msg)
			writeCancel()
			if err != nil {
				c.logger.Debug("write error", "error", err)
				c.Close(CloseSlowConsumer, "write timeout or failure")
				return
			}
		}
	}
}

func (c *Connection) readerLoop() {
	// 5-second auth timeout
	authTimer := time.AfterFunc(5*time.Second, func() {
		if c.state.Load() == int32(StateAwaitingAuth) {
			c.logger.Warn("handshake timeout: no CmdAuth received")
			c.Close(CloseAuthTimeout, "handshake timeout")
		}
	})
	defer authTimer.Stop()

	for {
		msgType, data, err := c.conn.Read(c.ctx)
		if err != nil {
			if !errors.Is(err, context.Canceled) {
				c.logger.Debug("read finished or failed", "error", err)
			}
			return
		}

		if msgType != websocket.MessageBinary {
			c.logger.Warn("rejected non-binary WebSocket frame")
			c.Close(ClosePolicyViolation, "binary frames only")
			return
		}

		if c.state.Load() == int32(StateAwaitingAuth) {
			authTimer.Stop()
			if err := c.handleAuth(data); err != nil {
				return
			}
			continue
		}

		// Handle authenticated message
		msg, err := protocol.Decode(data)
		if err != nil {
			c.logger.Warn("packet decode error", "error", err)
			continue
		}
		c.manager.handlePacket(c, msg)
	}
}

func (c *Connection) handleAuth(data []byte) error {
	if len(data) == 0 || protocol.Opcode(data[0]) != protocol.CmdAuth {
		c.logger.Warn("first packet was not CmdAuth")
		c.Close(ClosePolicyViolation, "first packet must be CmdAuth")
		return errors.New("not CmdAuth")
	}

	authPayload, err := protocol.DecodeCmdAuth(data)
	if err != nil {
		if errors.Is(err, protocol.ErrBadVersion) {
			c.logger.Warn("protocol version mismatch")
			c.Close(CloseBadProtocolVersion, "protocol version mismatch")
			return err
		}
		c.logger.Warn("invalid CmdAuth payload", "error", err)
		c.Close(CloseAuthFailed, "malformed auth payload")
		return err
	}

	claims, err := auth.Verify(authPayload.Token, c.manager.tokenSecret)
	if err != nil {
		c.logger.Warn("auth verification failed", "error", err)
		c.Close(CloseAuthFailed, "invalid or expired token")
		return err
	}

	c.playerName = claims.Name
	c.playerSub = claims.Sub
	c.state.Store(int32(StateAuthenticated))
	c.logger.Info("client authenticated successfully", "player", claims.Name, "sub", claims.Sub)

	// Bind player to Sloop in simulation
	if c.manager.simManager != nil {
		ship, err := c.manager.simManager.SessionManager().HandlePlayerJoin(claims.Sub, claims.Name)
		if err == nil {
			c.shipId = ship.ID()
			c.manager.simManager.RegisterClient(c.shipId, func(snap *protocol.MsgWorldSnapshotPayload) {
				_ = c.SendMessage(snap)
			})
			c.manager.simManager.RegisterEventSink(c.shipId, func(ev *protocol.MsgCombatEventPayload) {
				_ = c.SendMessage(ev)
			})
		}
	}

	// Send MsgWelcome
	welcome := c.manager.buildWelcomeMessage(c.playerId, c.shipId)
	pkt, err := welcome.Encode()
	if err != nil {
		c.logger.Error("failed to encode MsgWelcome", "error", err)
		c.Close(CloseNormalClosure, "internal error")
		return err
	}
	c.Send(pkt)
	return nil
}

// SendMessage encodes and queues a protocol message for transmission.
func (c *Connection) SendMessage(msg protocol.Message) error {
	data, err := msg.Encode()
	if err != nil {
		return err
	}
	if !c.Send(data) {
		return errors.New("failed to enqueue message: buffer full")
	}
	return nil
}

// Send enqueues a binary packet for sending.
func (c *Connection) Send(data []byte) bool {
	select {
	case <-c.ctx.Done():
		return false
	case c.sendQueue <- data:
		return true
	default:
		c.logger.Warn("send queue full, dropping slow consumer")
		c.Close(CloseSlowConsumer, "send queue overflow")
		return false
	}
}

// Close closes the connection cleanly.
func (c *Connection) Close(code websocket.StatusCode, reason string) {
	c.closeOnce.Do(func() {
		c.state.Store(int32(StateClosing))
		c.cancel()
		_ = c.conn.Close(code, reason)
		c.manager.removeConnection(c)
	})
}
