package config

import (
	_ "embed"
	"os"
	"strings"
	"sync"
)

//go:embed island_names.txt
var embeddedIslandNames string

var (
	islandNamesMu   sync.RWMutex
	islandNamesList []string
)

// GetIslandNames returns the configured list of island names.
// It searches candidate file paths on disk (e.g. server/config/island_names.txt)
// and falls back to the embedded island list if not found.
func GetIslandNames() []string {
	islandNamesMu.RLock()
	if len(islandNamesList) > 0 {
		defer islandNamesMu.RUnlock()
		return islandNamesList
	}
	islandNamesMu.RUnlock()

	islandNamesMu.Lock()
	defer islandNamesMu.Unlock()

	if len(islandNamesList) > 0 {
		return islandNamesList
	}

	candidatePaths := []string{
		os.Getenv("CORSAIR_ISLAND_NAMES"),
		"config/island_names.txt",
		"server/config/island_names.txt",
		"../config/island_names.txt",
		"../../config/island_names.txt",
		"../../../server/config/island_names.txt",
	}

	for _, path := range candidatePaths {
		if path == "" {
			continue
		}
		data, err := os.ReadFile(path)
		if err == nil {
			names := parseIslandNames(string(data))
			if len(names) >= 6 {
				islandNamesList = names
				return islandNamesList
			}
		}
	}

	// Fallback to embedded names
	islandNamesList = parseIslandNames(embeddedIslandNames)
	return islandNamesList
}

// SetIslandNames overrides the active island names list (useful in tests).
func SetIslandNames(names []string) {
	islandNamesMu.Lock()
	defer islandNamesMu.Unlock()
	islandNamesList = names
}

// ResetIslandNames clears the cached island names, forcing a reload on next access.
func ResetIslandNames() {
	islandNamesMu.Lock()
	defer islandNamesMu.Unlock()
	islandNamesList = nil
}

func parseIslandNames(content string) []string {
	var names []string
	lines := strings.Split(content, "\n")
	seen := make(map[string]bool)
	for _, raw := range lines {
		name := strings.TrimSpace(raw)
		if name == "" || strings.HasPrefix(name, "#") {
			continue
		}
		if !seen[name] {
			seen[name] = true
			names = append(names, name)
		}
	}
	return names
}

