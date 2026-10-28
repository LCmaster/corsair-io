param (
    [Parameter(Position = 0)]
    [ValidateSet(
        "test", "test:all", "lint", "build", "run", "watch", "dev",
        "client:test", "client:lint", "client:build", "client:dev"
    )]
    [string]$Command = "build",

    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$RemainingArgs
)

$ErrorActionPreference = "Stop"
$RootDir = $PSScriptRoot
$ServerDir = Join-Path $RootDir "server"
$ClientDir = Join-Path $RootDir "client"

# Load .env if present
$EnvFile = Join-Path $RootDir ".env"
if (Test-Path $EnvFile) {
    Get-Content $EnvFile | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
            $parts = $line.Split("=", 2)
            $name = $parts[0].Trim()
            $val = $parts[1].Trim().Trim('"').Trim("'")
            if (-not [System.Environment]::GetEnvironmentVariable($name)) {
                [System.Environment]::SetEnvironmentVariable($name, $val)
            }
        }
    }
}

switch ($Command) {
    "test" {
        Write-Host "==> Running server tests..." -ForegroundColor Cyan
        Push-Location $ServerDir
        try {
            $hasGcc = (Get-Command gcc -ErrorAction SilentlyContinue) -ne $null
            if ($hasGcc -and $env:CGO_ENABLED -ne "0") {
                go test ./... -race -count=1
            } else {
                go test ./... -count=1
            }
        } finally {
            Pop-Location
        }
    }
    "test:all" {
        & "$PSScriptRoot\dev.ps1" test
        & "$PSScriptRoot\dev.ps1" client:test
    }
    "lint" {
        Write-Host "==> Running format and vet checks..." -ForegroundColor Cyan
        Push-Location $ServerDir
        try {
            $unformatted = gofmt -l .
            if ($unformatted) {
                Write-Error "Files need formatting:`n$unformatted"
                exit 1
            }
            go vet ./...
            Write-Host "All lint checks passed." -ForegroundColor Green
        } finally {
            Pop-Location
        }
    }
    "build" {
        Write-Host "==> Building server binary..." -ForegroundColor Cyan
        Push-Location $ServerDir
        try {
            if (-not (Test-Path "bin")) {
                New-Item -ItemType Directory -Path "bin" | Out-Null
            }
            go build -ldflags "-X github.com/LCmaster/corsair-io/server/internal/version.Version=dev -X github.com/LCmaster/corsair-io/server/internal/version.Commit=$(git rev-parse --short HEAD 2>$null)" -o bin/corsair-server.exe ./cmd/server
            Write-Host "Built: server/bin/corsair-server.exe" -ForegroundColor Green
        } finally {
            Pop-Location
        }
    }
    "run" {
        & "$PSScriptRoot\dev.ps1" build
        Write-Host "==> Running server..." -ForegroundColor Cyan
        & "$ServerDir\bin\corsair-server.exe" @RemainingArgs
    }
    "watch" {
        Write-Host "==> Starting server with Air (live reload)..." -ForegroundColor Cyan
        Push-Location $ServerDir
        try {
            air @RemainingArgs
        } finally {
            Pop-Location
        }
    }
    "dev" {
        Write-Host "==> Starting server with Air (live reload)..." -ForegroundColor Cyan
        Push-Location $ServerDir
        try {
            air @RemainingArgs
        } finally {
            Pop-Location
        }
    }
    "client:test" {
        Write-Host "==> Running client unit tests (Vitest)..." -ForegroundColor Cyan
        Push-Location $ClientDir
        try {
            npm test
        } finally {
            Pop-Location
        }
    }
    "client:lint" {
        Write-Host "==> Checking client types and linting..." -ForegroundColor Cyan
        Push-Location $ClientDir
        try {
            npm run check
            npm run lint
        } finally {
            Pop-Location
        }
    }
    "client:build" {
        Write-Host "==> Building client static bundle..." -ForegroundColor Cyan
        Push-Location $ClientDir
        try {
            npm run build
        } finally {
            Pop-Location
        }
    }
    "client:dev" {
        Write-Host "==> Starting client Vite dev server..." -ForegroundColor Cyan
        Push-Location $ClientDir
        try {
            npm run dev -- @RemainingArgs
        } finally {
            Pop-Location
        }
    }
}
