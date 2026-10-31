package config

import (
	"bytes"
	"encoding/json"
	"fmt"
	"math"
	"os"
)

// Commodity defines a tradeable good in the session.
type Commodity struct {
	Id           uint8  `json:"id"`
	Name         string `json:"name"`
	DefaultPrice uint16 `json:"defaultPrice"`
}

// Island defines a port/landmass with docking and trading capabilities.
type Island struct {
	Id         uint8            `json:"id"`
	Name       string           `json:"name"`
	X          float32          `json:"x"`
	Z          float32          `json:"z"`
	Radius     float32          `json:"radius"`
	DockRadius float32          `json:"dockRadius"`
	Archetype  string           `json:"archetype,omitempty"`
	Catalog    []uint8          `json:"catalog"`
	Prices     map[uint8]uint16 `json:"prices"`
	Coastline  [][2]float32     `json:"coastline,omitempty"`
	Boundary   [][2]float32     `json:"boundary,omitempty"`
}

// Sandbar defines a shallow-water navigational hazard.
type Sandbar struct {
	Id        uint8        `json:"id"`
	X         float32      `json:"x"`
	Z         float32      `json:"z"`
	Radius    float32      `json:"radius"`
	Archetype string       `json:"archetype,omitempty"`
	Polygon   [][2]float32 `json:"polygon,omitempty"`
}

// Session holds the complete static world and economy configuration.
type Session struct {
	WorldSize           float32          `json:"worldSize"`
	BankCap             uint32           `json:"bankCap"`
	ShipwreckMinMinutes int              `json:"shipwreckMinMinutes"`
	ShipwreckMaxMinutes int              `json:"shipwreckMaxMinutes"`
	Commodities         []Commodity      `json:"commodities"`
	Islands             []Island         `json:"islands"`
	Sandbars            []Sandbar        `json:"sandbars"`
	FloorPrices         map[uint8]uint16 `json:"floorPrices,omitempty"`
}

// ValidationError represents a specific schema or rule violation.
type ValidationError struct {
	Path    string `json:"path"`
	Message string `json:"message"`
}

// ValidationResult represents the output of a validation pass.
type ValidationResult struct {
	Valid       bool              `json:"valid"`
	Errors      []ValidationError `json:"errors"`
	FloorPrices map[uint8]uint16  `json:"floorPrices,omitempty"`
}

// Parse decodes JSON bytes with strict field checks and validates rules.
func Parse(data []byte) (*Session, ValidationResult) {
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()

	var session Session
	if err := decoder.Decode(&session); err != nil {
		return nil, ValidationResult{
			Valid: false,
			Errors: []ValidationError{
				{
					Path:    "",
					Message: fmt.Sprintf("invalid JSON or unexpected field: %v", err),
				},
			},
		}
	}

	res := Validate(&session)
	return &session, res
}

// Load reads a session configuration from a filesystem path.
func Load(path string) (*Session, ValidationResult, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, ValidationResult{Valid: false}, err
	}
	cfg, res := Parse(data)
	return cfg, res, nil
}

// Validate executes all business logic and geometric constraints on a Session.
func Validate(s *Session) ValidationResult {
	var errs []ValidationError

	// World bounds
	if s.WorldSize < 2000 || s.WorldSize > 50000 {
		errs = append(errs, ValidationError{
			Path:    "/worldSize",
			Message: fmt.Sprintf("worldSize %v must be between 2000 and 50000", s.WorldSize),
		})
	}

	// Bank and shipwrecks
	if s.BankCap == 0 {
		errs = append(errs, ValidationError{
			Path:    "/bankCap",
			Message: "bankCap must be greater than 0",
		})
	}
	if s.ShipwreckMinMinutes <= 0 {
		errs = append(errs, ValidationError{
			Path:    "/shipwreckMinMinutes",
			Message: "shipwreckMinMinutes must be > 0",
		})
	}
	if s.ShipwreckMaxMinutes < s.ShipwreckMinMinutes {
		errs = append(errs, ValidationError{
			Path:    "/shipwreckMaxMinutes",
			Message: "shipwreckMaxMinutes must be >= shipwreckMinMinutes",
		})
	}

	// Commodities
	commodityMap := make(map[uint8]Commodity)
	for i, c := range s.Commodities {
		if _, exists := commodityMap[c.Id]; exists {
			errs = append(errs, ValidationError{
				Path:    fmt.Sprintf("/commodities/%d/id", i),
				Message: fmt.Sprintf("duplicate commodity ID %d", c.Id),
			})
		}
		if len(c.Name) == 0 || len(c.Name) > 24 {
			errs = append(errs, ValidationError{
				Path:    fmt.Sprintf("/commodities/%d/name", i),
				Message: "commodity name must be between 1 and 24 characters",
			})
		}
		commodityMap[c.Id] = c
	}

	// Islands
	islandMap := make(map[uint8]Island)
	tradedCommodities := make(map[uint8]bool)

	for i, isle := range s.Islands {
		if _, exists := islandMap[isle.Id]; exists {
			errs = append(errs, ValidationError{
				Path:    fmt.Sprintf("/islands/%d/id", i),
				Message: fmt.Sprintf("duplicate island ID %d", isle.Id),
			})
		}
		if len(isle.Name) == 0 || len(isle.Name) > 24 {
			errs = append(errs, ValidationError{
				Path:    fmt.Sprintf("/islands/%d/name", i),
				Message: "island name must be between 1 and 24 characters",
			})
		}
		if isle.Radius <= 0 {
			errs = append(errs, ValidationError{
				Path:    fmt.Sprintf("/islands/%d/radius", i),
				Message: "island radius must be positive",
			})
		}
		if isle.DockRadius <= isle.Radius {
			errs = append(errs, ValidationError{
				Path:    fmt.Sprintf("/islands/%d/dockRadius", i),
				Message: "dockRadius must be strictly greater than radius",
			})
		}
		if isle.DockRadius > isle.Radius*4 {
			errs = append(errs, ValidationError{
				Path:    fmt.Sprintf("/islands/%d/dockRadius", i),
				Message: "dockRadius cannot exceed 4x the island radius",
			})
		}

		// Bounds check
		if isle.X-isle.Radius < 0 || isle.X+isle.Radius > s.WorldSize ||
			isle.Z-isle.Radius < 0 || isle.Z+isle.Radius > s.WorldSize {
			errs = append(errs, ValidationError{
				Path:    fmt.Sprintf("/islands/%d", i),
				Message: fmt.Sprintf("island %q extends outside world bounds [0, %v]", isle.Name, s.WorldSize),
			})
		}

		// Catalog and prices check
		for cIdx, cId := range isle.Catalog {
			if _, exists := commodityMap[cId]; !exists {
				errs = append(errs, ValidationError{
					Path:    fmt.Sprintf("/islands/%d/catalog/%d", i, cIdx),
					Message: fmt.Sprintf("catalog references nonexistent commodity ID %d", cId),
				})
			}
			price, hasPrice := isle.Prices[cId]
			if !hasPrice || price == 0 {
				errs = append(errs, ValidationError{
					Path:    fmt.Sprintf("/islands/%d/prices/%d", i, cId),
					Message: fmt.Sprintf("missing or zero price for catalog commodity ID %d", cId),
				})
			}
			tradedCommodities[cId] = true
		}

		islandMap[isle.Id] = isle
	}

	// Pairwise island distance check
	// Islands must maintain non-overlapping dock rings plus an open-water trade corridor
	// to prevent griefing/camping and foster authentic trading routes.
	minTradeCorridor := float32(200.0)
	for i := 0; i < len(s.Islands); i++ {
		for j := i + 1; j < len(s.Islands); j++ {
			a := s.Islands[i]
			b := s.Islands[j]
			dx := float64(a.X - b.X)
			dz := float64(a.Z - b.Z)
			dist := float32(math.Sqrt(dx*dx + dz*dz))
			minDist := a.DockRadius + b.DockRadius + minTradeCorridor
			if dist < minDist {
				errs = append(errs, ValidationError{
					Path: fmt.Sprintf("/islands/%d", j),
					Message: fmt.Sprintf("island %q is too close to %q: distance %.1f < required %.1f (dock perimeters + trade corridor)",
						b.Name, a.Name, dist, minDist),
				})
			}
		}
	}

	// Verify all commodities are traded by at least one island
	for cId, c := range commodityMap {
		if !tradedCommodities[cId] {
			errs = append(errs, ValidationError{
				Path:    fmt.Sprintf("/commodities/%d", cId),
				Message: fmt.Sprintf("commodity %q (ID %d) is not traded at any island port", c.Name, cId),
			})
		}
	}

	// Sandbars
	sandbarMap := make(map[uint8]Sandbar)
	for i, sb := range s.Sandbars {
		if _, exists := sandbarMap[sb.Id]; exists {
			errs = append(errs, ValidationError{
				Path:    fmt.Sprintf("/sandbars/%d/id", i),
				Message: fmt.Sprintf("duplicate sandbar ID %d", sb.Id),
			})
		}
		if sb.Radius <= 0 {
			errs = append(errs, ValidationError{
				Path:    fmt.Sprintf("/sandbars/%d/radius", i),
				Message: "sandbar radius must be positive",
			})
		}
		if sb.X-sb.Radius < 0 || sb.X+sb.Radius > s.WorldSize ||
			sb.Z-sb.Radius < 0 || sb.Z+sb.Radius > s.WorldSize {
			errs = append(errs, ValidationError{
				Path:    fmt.Sprintf("/sandbars/%d", i),
				Message: fmt.Sprintf("sandbar #%d extends outside world bounds", sb.Id),
			})
		}
		sandbarMap[sb.Id] = sb
	}

	if len(errs) > 0 {
		return ValidationResult{
			Valid:  false,
			Errors: errs,
		}
	}

	// Compute floor prices
	floorPrices := make(map[uint8]uint16)
	for cId := range commodityMap {
		var minPrice uint16 = math.MaxUint16
		for _, isle := range s.Islands {
			if price, ok := isle.Prices[cId]; ok && price > 0 {
				if price < minPrice {
					minPrice = price
				}
			}
		}
		if minPrice != math.MaxUint16 {
			floorPrices[cId] = minPrice
		}
	}
	s.FloorPrices = floorPrices

	return ValidationResult{
		Valid:       true,
		Errors:      nil,
		FloorPrices: floorPrices,
	}
}

// UnmarshalJSON implements custom JSON unmarshaling for Island to parse numeric price keys.
func (i *Island) UnmarshalJSON(data []byte) error {
	type rawIsland struct {
		Id         uint8             `json:"id"`
		Name       string            `json:"name"`
		X          float32           `json:"x"`
		Z          float32           `json:"z"`
		Radius     float32           `json:"radius"`
		DockRadius float32           `json:"dockRadius"`
		Archetype  string            `json:"archetype,omitempty"`
		Catalog    []uint8           `json:"catalog"`
		Prices     map[string]uint16 `json:"prices"`
		Coastline  [][2]float32      `json:"coastline,omitempty"`
		Boundary   [][2]float32      `json:"boundary,omitempty"`
	}

	var raw rawIsland
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&raw); err != nil {
		return err
	}

	i.Id = raw.Id
	i.Name = raw.Name
	i.X = raw.X
	i.Z = raw.Z
	i.Radius = raw.Radius
	i.DockRadius = raw.DockRadius
	i.Archetype = raw.Archetype
	i.Catalog = raw.Catalog
	i.Coastline = raw.Coastline
	i.Boundary = raw.Boundary
	i.Prices = make(map[uint8]uint16)

	for k, v := range raw.Prices {
		var keyId uint8
		if _, err := fmt.Sscanf(k, "%d", &keyId); err == nil {
			i.Prices[keyId] = v
		}
	}
	return nil
}
