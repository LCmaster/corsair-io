package testkit

import (
	"context"
	"fmt"
	"time"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/coder/websocket"
)

// Client is a WebSocket test harness client for end-to-end testing.
type Client struct {
	conn *websocket.Conn
	ctx  context.Context
}

// Connect dials the WebSocket server at wsURL.
func Connect(ctx context.Context, wsURL string) (*Client, error) {
	conn, _, err := websocket.Dial(ctx, wsURL, nil)
	if err != nil {
		return nil, fmt.Errorf("dial failed: %w", err)
	}
	conn.SetReadLimit(protocol.MaxPacketSize)
	return &Client{
		conn: conn,
		ctx:  ctx,
	}, nil
}

// Handshake sends CmdAuth and expects MsgWelcome.
func (c *Client) Handshake(token string) (*protocol.MsgWelcomePayload, error) {
	authPkt, err := (&protocol.CmdAuthPayload{
		ProtocolVersion: protocol.Version,
		Token:           token,
	}).Encode()
	if err != nil {
		return nil, err
	}

	writeCtx, cancel := context.WithTimeout(c.ctx, 2*time.Second)
	defer cancel()
	if err := c.conn.Write(writeCtx, websocket.MessageBinary, authPkt); err != nil {
		return nil, fmt.Errorf("write auth failed: %w", err)
	}

	readCtx, cancelRead := context.WithTimeout(c.ctx, 2*time.Second)
	defer cancelRead()
	msgType, data, err := c.conn.Read(readCtx)
	if err != nil {
		return nil, fmt.Errorf("read welcome failed: %w", err)
	}
	if msgType != websocket.MessageBinary {
		return nil, fmt.Errorf("expected binary frame, got %v", msgType)
	}

	msg, err := protocol.Decode(data)
	if err != nil {
		return nil, fmt.Errorf("decode welcome failed: %w", err)
	}

	welcome, ok := msg.(*protocol.MsgWelcomePayload)
	if !ok {
		return nil, fmt.Errorf("expected *MsgWelcomePayload, got %T", msg)
	}
	return welcome, nil
}

// Send encodes and writes a protocol message.
func (c *Client) Send(msg protocol.Message) error {
	pkt, err := msg.Encode()
	if err != nil {
		return err
	}

	writeCtx, cancel := context.WithTimeout(c.ctx, 2*time.Second)
	defer cancel()
	return c.conn.Write(writeCtx, websocket.MessageBinary, pkt)
}

// Recv reads and decodes the next message within the given timeout.
func (c *Client) Recv(timeout time.Duration) (protocol.Message, error) {
	readCtx, cancel := context.WithTimeout(c.ctx, timeout)
	defer cancel()

	_, data, err := c.conn.Read(readCtx)
	if err != nil {
		return nil, err
	}

	return protocol.Decode(data)
}

// RecvSnapshot reads messages until a MsgWorldSnapshotPayload is received or timeout expires.
func (c *Client) RecvSnapshot(timeout time.Duration) (*protocol.MsgWorldSnapshotPayload, error) {
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		remaining := time.Until(deadline)
		msg, err := c.Recv(remaining)
		if err != nil {
			return nil, err
		}
		if snap, ok := msg.(*protocol.MsgWorldSnapshotPayload); ok {
			return snap, nil
		}
	}
	return nil, fmt.Errorf("timeout waiting for snapshot")
}

// Close closes the WebSocket connection.
func (c *Client) Close() error {
	return c.conn.Close(websocket.StatusNormalClosure, "test finished")
}
