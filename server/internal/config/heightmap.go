package config

import (
	"bytes"
	"encoding/binary"
	"image"
	"image/color"
	"image/png"
	"math"
	"math/rand/v2"
)

const (
	HeightmapResolution = 128
	MinOceanElevation   = -8.0 // Deepest ocean floor around island shelf (meters)
)

// HeightmapGrid holds the rasterized procedural terrain elevation for an island.
type HeightmapGrid struct {
	Resolution int       `json:"resolution"` // 128
	Extent     float32   `json:"extent"`     // Half-width in world units around island center (X, Z)
	CellSize   float32   `json:"cellSize"`   // Extent * 2 / (Resolution - 1)
	Elevations []float32 `json:"elevations"` // Row-major elevation values in meters
	MinH       float32   `json:"minHeight"`
	MaxH       float32   `json:"maxHeight"`
}

func smoothstep(edge0, edge1, x float32) float32 {
	t := (x - edge0) / (edge1 - edge0)
	if t < 0 {
		return 0
	}
	if t > 1 {
		return 1
	}
	return t * t * (3.0 - 2.0*t)
}

func evaluateArchetypeStrata(st SpineType, u float32, maxHeight float32, detail float32) float32 {
	// u in [0, 1] where 0 is shoreline shelf (2.2m) and 1 is inner mountain spine
	switch st {
	case SpineCrescent:
		// Atoll / Crescent Lagoon:
		// Lower sandy terrace (2.2m -> 5.5m), mid terrace (5.5m -> 10.0m), crescent rim (up to maxHeight * 0.65)
		if u < 0.40 {
			t := smoothstep(0.0, 0.40, u)
			return 2.2 + t*3.3 + detail*0.4
		} else if u < 0.70 {
			t := smoothstep(0.40, 0.70, u)
			return 5.5 + t*4.5 + detail*0.5
		} else {
			t := smoothstep(0.70, 1.0, u)
			rimH := maxHeight * 0.65
			return 10.0 + t*(rimH-10.0) + detail*0.8
		}

	case SpineTwinPeak:
		// Volcanic Spires & Saddle:
		// Coastal jungle shelf (2.2m -> 8.0m), sheer volcanic rise to twin peaks (8.0m -> maxHeight)
		if u < 0.35 {
			t := smoothstep(0.0, 0.35, u)
			return 2.2 + t*5.8 + detail*0.4
		} else if u < 0.60 {
			t := smoothstep(0.35, 0.60, u)
			return 8.0 + t*12.0 + detail*0.6
		} else {
			t := smoothstep(0.60, 1.0, u)
			return 20.0 + t*(maxHeight-20.0) + detail*1.2
		}

	case SpineDeepBay:
		// Amphitheater Mesa:
		// Coastal landing (2.2m -> 3.5m), steep sheer cliff rise (3.5m -> 18.0m), broad flat mesa tableland
		if u < 0.20 {
			t := smoothstep(0.0, 0.20, u)
			return 2.2 + t*1.3 + detail*0.3
		} else if u < 0.45 {
			t := smoothstep(0.20, 0.45, u)
			return 3.5 + t*14.5 + detail*0.5
		} else {
			t := smoothstep(0.45, 1.0, u)
			mesaH := maxHeight * 0.75
			return 18.0 + t*(mesaH-18.0)*0.35 + detail*0.4 // Expansive flat tableland
		}

	case SpineElongated:
		// 3 Tiered Agricultural/Forest Shelves:
		// Shelf 1: 2.2m -> 7.0m, Shelf 2: 7.0m -> 16.0m, Shelf 3: 16.0m -> maxHeight
		if u < 0.30 {
			t := smoothstep(0.0, 0.30, u)
			return 2.2 + t*4.8 + detail*0.3
		} else if u < 0.65 {
			t := smoothstep(0.30, 0.65, u)
			return 7.0 + t*9.0 + detail*0.5
		} else {
			t := smoothstep(0.65, 1.0, u)
			return 16.0 + t*(maxHeight-16.0) + detail*0.8
		}

	case SpineMultiPeninsula:
		// Finger Mesas & Fjords:
		// Low peninsula finger (2.2m -> 7.5m), stepped promontory (7.5m -> 17.0m), upper ridge
		if u < 0.38 {
			t := smoothstep(0.0, 0.38, u)
			return 2.2 + t*5.3 + detail*0.3
		} else if u < 0.70 {
			t := smoothstep(0.38, 0.70, u)
			return 7.5 + t*9.5 + detail*0.5
		} else {
			t := smoothstep(0.70, 1.0, u)
			return 17.0 + t*(maxHeight*0.75-17.0) + detail*0.7
		}

	default:
		return 2.2 + u*(maxHeight-2.2) + detail
	}
}

// SampleContinuousElevation evaluates procedural island elevation at local coordinates (lx, lz)
// without requiring grid rasterization.
func SampleContinuousElevation(profile IslandSpineProfile, noiseSeed uint32, lx, lz float32) float32 {
	fbmScale := profile.NoiseScale
	warpDist := profile.WarpScale

	// 1. Domain Warping via Simplex Noise
	nx := float64(lx * fbmScale * 0.8)
	nz := float64(lz * fbmScale * 0.8)
	warpX := float32(simplexNoise2D(noiseSeed+101, nx, nz)) * warpDist
	warpZ := float32(simplexNoise2D(noiseSeed+202, nx+13.7, nz+41.2)) * warpDist

	qx := lx + warpX
	qz := lz + warpZ

	// 2. Base structural distance from parametric spine
	baseDist := profile.EvaluateBaseDistance(qx, qz)

	// 3. Multi-octave coastline FBM perturbation (coves and headlands)
	fbm := 0.55*simplexNoise2D(noiseSeed, float64(lx*fbmScale), float64(lz*fbmScale)) +
		0.30*simplexNoise2D(noiseSeed+1, float64(lx*fbmScale*2.1), float64(lz*fbmScale*2.1)) +
		0.15*simplexNoise2D(noiseSeed+2, float64(lx*fbmScale*4.3), float64(lz*fbmScale*4.3))

	normR := baseDist - float32(fbm)*0.20

	// 4. Elevation Profile Grading with Stepped Geological Strata
	if normR >= 1.0 {
		t := float32(math.Min(1.0, float64((normR-1.0)/0.40)))
		return -0.1 - t*(float32(math.Abs(MinOceanElevation))-0.1)
	} else if normR > 0.85 {
		// Smooth sandy beach waterline: 0.0m to 2.2m
		t := (1.0 - normR) / 0.15
		return t * 2.2
	} else {
		// Stepped geological strata inland: u in [0, 1]
		u := (0.85 - normR) / 0.85
		detail := 0.8 * float32(simplexNoise2D(noiseSeed+7, float64(lx*0.05), float64(lz*0.05)))
		return evaluateArchetypeStrata(profile.Type, u, profile.MaxHeight, detail)
	}
}

// GenerateIslandHeightmap synthesizes the 128x128 organic heightmap for an island using its spine profile.
func GenerateIslandHeightmap(isleId uint8, radius float32, seed int64, profile IslandSpineProfile) *HeightmapGrid {
	rng := rand.New(rand.NewPCG(uint64(seed+int64(isleId)*73856093), 0xCAFEF00D))
	noiseSeed := rng.Uint32()

	extent := radius * 1.55
	res := HeightmapResolution
	cellSize := (extent * 2.0) / float32(res-1)

	elevations := make([]float32, res*res)
	minH := float32(1e9)
	maxH := float32(-1e9)

	for row := 0; row < res; row++ {
		lz := -extent + float32(row)*cellSize
		for col := 0; col < res; col++ {
			lx := -extent + float32(col)*cellSize
			h := SampleContinuousElevation(profile, noiseSeed, lx, lz)
			if h < minH {
				minH = h
			}
			if h > maxH {
				maxH = h
			}
			elevations[row*res+col] = h
		}
	}

	return &HeightmapGrid{
		Resolution: res,
		Extent:     extent,
		CellSize:   cellSize,
		Elevations: elevations,
		MinH:       minH,
		MaxH:       maxH,
	}
}

// SampleLocal samples elevation at local (lx, lz) relative to island center using bilinear interpolation.
func (g *HeightmapGrid) SampleLocal(lx, lz float32) float32 {
	if lx < -g.Extent || lx > g.Extent || lz < -g.Extent || lz > g.Extent {
		return MinOceanElevation
	}

	u := (lx + g.Extent) / g.CellSize
	v := (lz + g.Extent) / g.CellSize

	c0 := int(math.Floor(float64(u)))
	r0 := int(math.Floor(float64(v)))
	c1 := c0 + 1
	r1 := r0 + 1

	if c0 < 0 {
		c0 = 0
	}
	if r0 < 0 {
		r0 = 0
	}
	if c1 >= g.Resolution {
		c1 = g.Resolution - 1
	}
	if r1 >= g.Resolution {
		r1 = g.Resolution - 1
	}

	fu := u - float32(c0)
	fv := v - float32(r0)

	h00 := g.Elevations[r0*g.Resolution+c0]
	h10 := g.Elevations[r0*g.Resolution+c1]
	h01 := g.Elevations[r1*g.Resolution+c0]
	h11 := g.Elevations[r1*g.Resolution+c1]

	h0 := h00*(1.0-fu) + h10*fu
	h1 := h01*(1.0-fu) + h11*fu

	return h0*(1.0-fv) + h1*fv
}

// ToRawFloat32 returns the little-endian binary Float32 byte stream for high-performance direct WebGL buffer consumption.
func (g *HeightmapGrid) ToRawFloat32() []byte {
	buf := new(bytes.Buffer)
	_ = binary.Write(buf, binary.LittleEndian, g.Elevations)
	return buf.Bytes()
}

// ToPNG16 encodes the elevation grid as a standard 16-bit grayscale PNG:
// Normalized between -10.0m (0x0000) and +50.0m (0xFFFF).
func (g *HeightmapGrid) ToPNG16() ([]byte, error) {
	img := image.NewGray16(image.Rect(0, 0, g.Resolution, g.Resolution))
	const hMin = float32(-10.0)
	const hMax = float32(50.0)
	const hRange = hMax - hMin

	for r := 0; r < g.Resolution; r++ {
		for c := 0; c < g.Resolution; c++ {
			h := g.Elevations[r*g.Resolution+c]
			norm := (h - hMin) / hRange
			if norm < 0 {
				norm = 0
			}
			if norm > 1 {
				norm = 1
			}
			val := uint16(norm * 65535.0)
			img.SetGray16(c, r, color.Gray16{Y: val})
		}
	}

	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// --- Deterministic 2D Simplex Noise (Zero External Dependencies) ---

var simplexGrad2 = [8][2]float64{
	{1, 1}, {-1, 1}, {1, -1}, {-1, -1},
	{1, 0}, {-1, 0}, {0, 1}, {0, -1},
}

func simplexNoise2D(seed uint32, xin, yin float64) float64 {
	const F2 = 0.5 * (1.7320508075688772 - 1.0)
	const G2 = (3.0 - 1.7320508075688772) / 6.0

	s := (xin + yin) * F2
	i := math.Floor(xin + s)
	j := math.Floor(yin + s)

	t := (i + j) * G2
	x0 := xin - (i - t)
	y0 := yin - (j - t)

	var i1, j1 int
	if x0 > y0 {
		i1, j1 = 1, 0
	} else {
		i1, j1 = 0, 1
	}

	x1 := x0 - float64(i1) + G2
	y1 := y0 - float64(j1) + G2
	x2 := x0 - 1.0 + 2.0*G2
	y2 := y0 - 1.0 + 2.0*G2

	ii := int64(i)
	jj := int64(j)

	gi0 := hash2D(seed, ii, jj) & 7
	gi1 := hash2D(seed, ii+int64(i1), jj+int64(j1)) & 7
	gi2 := hash2D(seed, ii+1, jj+1) & 7

	var n0, n1, n2 float64
	t0 := 0.5 - x0*x0 - y0*y0
	if t0 > 0 {
		t0 *= t0
		n0 = t0 * t0 * (simplexGrad2[gi0][0]*x0 + simplexGrad2[gi0][1]*y0)
	}

	t1 := 0.5 - x1*x1 - y1*y1
	if t1 > 0 {
		t1 *= t1
		n1 = t1 * t1 * (simplexGrad2[gi1][0]*x1 + simplexGrad2[gi1][1]*y1)
	}

	t2 := 0.5 - x2*x2 - y2*y2
	if t2 > 0 {
		t2 *= t2
		n2 = t2 * t2 * (simplexGrad2[gi2][0]*x2 + simplexGrad2[gi2][1]*y2)
	}

	return 70.0 * (n0 + n1 + n2)
}

func hash2D(seed uint32, x, y int64) uint32 {
	h := uint64(seed) ^ (uint64(x)*73856093 ^ uint64(y)*19349663)
	h = (h ^ (h >> 16)) * 0x85ebca6b
	h = (h ^ (h >> 13)) * 0xc2b2ae35
	return uint32(h ^ (h >> 16))
}
