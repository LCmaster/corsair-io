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

	// 4. Elevation Profile Grading
	if normR >= 1.0 {
		t := float32(math.Min(1.0, float64((normR-1.0)/0.40)))
		return -0.1 - t*(float32(math.Abs(MinOceanElevation))-0.1)
	} else if normR > 0.80 {
		t := (1.0 - normR) / 0.20
		return t * 2.2
	} else if normR > 0.35 {
		t := (0.80 - normR) / 0.45
		plateauH := profile.MaxHeight * 0.65
		detail := 0.6 * float32(simplexNoise2D(noiseSeed+5, float64(lx*0.04), float64(lz*0.04)))
		return 2.2 + t*(plateauH-2.2) + detail
	} else {
		t := (0.35 - normR) / 0.35
		cragDetail := 1.5 * float32(simplexNoise2D(noiseSeed+9, float64(lx*0.08), float64(lz*0.08)))
		return profile.MaxHeight*0.65 + t*(profile.MaxHeight*0.35) + cragDetail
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
