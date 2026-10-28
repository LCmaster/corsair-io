package wsapi

import "github.com/coder/websocket"

// WebSocket custom close codes.
const (
	// Standard WebSocket close status
	CloseNormalClosure   = websocket.StatusNormalClosure   // 1000
	ClosePolicyViolation = websocket.StatusPolicyViolation // 1008

	// Application-specific close codes (4000-4999)
	CloseAuthTimeout        = websocket.StatusCode(4001)
	CloseBadProtocolVersion = websocket.StatusCode(4002)
	CloseAuthFailed         = websocket.StatusCode(4003)
	CloseRateLimitExceeded  = websocket.StatusCode(4004)
	CloseSlowConsumer       = websocket.StatusCode(4005)
	CloseProtocolViolation  = websocket.StatusCode(4006)
	CloseServerShuttingDown = websocket.StatusCode(4007)
)
