# Build stage
FROM golang:1.26-alpine AS builder

WORKDIR /src

# Download dependencies
COPY go.mod go.sum ./
RUN go mod download

# Build server binary
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build \
    -ldflags="-w -s -X github.com/LCmaster/corsair-io/server/internal/version.Version=docker" \
    -o /out/corsair-server ./cmd/server

# Runtime stage
FROM alpine:3.21

RUN apk add --no-cache ca-certificates tzdata

WORKDIR /app
COPY --from=builder /out/corsair-server /app/corsair-server
COPY config/session.example.json /app/config/session.json

ENV CORSAIR_ADDR=":8080" \
    CORSAIR_LOG_LEVEL="info" \
    CORSAIR_CONFIG="/app/config/session.json"

EXPOSE 8080
VOLUME ["/data"]

USER nobody:nobody

ENTRYPOINT ["/app/corsair-server"]
