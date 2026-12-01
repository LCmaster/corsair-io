SHELL := /usr/bin/env bash
export PATH := $(HOME)/go/bin:$(HOME)/.local/bin:$(PATH)

# Load .env entries without overwriting already-exported variables (avoids '#' for GNU Make).
LOAD_ENV = if [[ -f .env ]]; then \
	while IFS= read -r line || [[ -n "$$line" ]]; do \
		if [[ "$$line" =~ ^[[:space:]]*([A-Za-z_][A-Za-z0-9_]*)[[:space:]]*=(.*)$$ ]]; then \
			name="$${BASH_REMATCH[1]}"; \
			val="$${BASH_REMATCH[2]}"; \
			val="$$(printf '%s' "$$val" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$$//' -e 's/^"\(.*\)"$$/\1/' -e "s/^'\(.*\)'$$/\1/")"; \
			if [[ -z "$${!name:-}" ]]; then export "$$name=$$val"; fi; \
		fi; \
	done < .env; \
fi

.PHONY: help install test test-all test\:all lint build run watch dev dev-all dev\:all client-test client\:test client-lint client\:lint client-build client\:build client-dev client\:dev

help: ## Show available targets
	@grep -E '^[a-zA-Z0-9_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}'

install: ## Install client npm dependencies
	cd client && npm install

test: ## Run Go server tests (with race detector if gcc is available)
	@$(LOAD_ENV); \
	echo "==> Running server tests..."; \
	cd server && \
	if command -v gcc >/dev/null 2>&1 && [[ "$${CGO_ENABLED:-1}" != "0" ]]; then \
		go test ./... -race -count=1 $(ARGS); \
	else \
		go test ./... -count=1 $(ARGS); \
	fi

test-all: ## Run both server (Go) and client (Vitest) test suites
	@$(MAKE) test
	@$(MAKE) client-test

test\:all: test-all

lint: ## Run Go format and vet checks
	@$(LOAD_ENV); \
	echo "==> Running format and vet checks..."; \
	cd server && \
	unformatted="$$(gofmt -l .)" && \
	if [[ -n "$$unformatted" ]]; then \
		echo "Error: Files need formatting:" >&2; \
		echo "$$unformatted" >&2; \
		exit 1; \
	fi && \
	go vet ./... && \
	echo "All lint checks passed."

build: ## Build Go server binary to server/bin/corsair-server
	@$(LOAD_ENV); \
	echo "==> Building server binary..."; \
	cd server && \
	mkdir -p bin && \
	COMMIT="$$(git rev-parse --short HEAD 2>/dev/null || echo 'unknown')" && \
	go build -ldflags "-X github.com/LCmaster/corsair-io/server/internal/version.Version=dev -X github.com/LCmaster/corsair-io/server/internal/version.Commit=$$COMMIT" -o bin/corsair-server ./cmd/server && \
	echo "Built: server/bin/corsair-server"

run: build ## Build and run the Go server
	@$(LOAD_ENV); \
	echo "==> Running server..."; \
	exec ./server/bin/corsair-server $(ARGS)

watch: ## Start Go server with Air live-reload
	@$(LOAD_ENV); \
	echo "==> Starting server with Air (live reload)..."; \
	cd server && exec air $(ARGS)

dev: watch ## Start Go server with Air live-reload

dev-all: ## Start Go server (Air) and Vite client dev server together
	@$(LOAD_ENV); \
	echo "==> Starting server (Air) and client (Vite) dev servers..."; \
	trap 'kill 0 2>/dev/null' INT TERM EXIT; \
	(cd server && exec air) & \
	(cd client && exec npm run dev) & \
	wait

dev\:all: dev-all

client-test: ## Run client unit tests (Vitest)
	@$(LOAD_ENV); \
	echo "==> Running client unit tests (Vitest)..."; \
	cd client && npm test -- $(ARGS)

client\:test: client-test

client-lint: ## Run client TypeScript checks and ESLint/Prettier
	@$(LOAD_ENV); \
	echo "==> Checking client types and linting..."; \
	cd client && npm run check && npm run lint

client\:lint: client-lint

client-build: ## Build client static bundle to client/build
	@$(LOAD_ENV); \
	echo "==> Building client static bundle..."; \
	cd client && npm run build

client\:build: client-build

client-dev: ## Start Vite client development server
	@$(LOAD_ENV); \
	echo "==> Starting client Vite dev server..."; \
	cd client && exec npm run dev -- $(ARGS)

client\:dev: client-dev
