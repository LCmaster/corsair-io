package config

import (
	"math"
	"math/rand/v2"
)

// SpineType represents the underlying structural morphology of an island.
type SpineType int

const (
	SpineElongated SpineType = iota
	SpineCrescent
	SpineTwinPeak
	SpineDeepBay
	SpineMultiPeninsula
)

func (s SpineType) String() string {
	switch s {
	case SpineElongated:
		return "Elongated"
	case SpineCrescent:
		return "Crescent"
	case SpineTwinPeak:
		return "TwinPeak"
	case SpineDeepBay:
		return "DeepBay"
	case SpineMultiPeninsula:
		return "MultiPeninsula"
	default:
		return "Unknown"
	}
}

// IslandSpineProfile defines the parametric geometric foundation for organic heightmap synthesis.
type IslandSpineProfile struct {
	Type        SpineType
	Rotation    float32 // Rotation angle in radians
	BaseRadius  float32 // Primary radius in world units
	Aspect      float32 // Aspect ratio (major / minor axis)
	Curvature   float32 // Arc curvature for crescent / bays
	Peninsulas  int     // Branch count for multi-peninsula
	PeakOffset  float32 // Offset between dual summits for twin peak
	MaxHeight   float32 // Elevation summit (18m - 45m)
	NoiseScale  float32 // Frequency scaling for FBM
	WarpScale   float32 // Domain warp intensity (15m - 40m)
}

// GenerateSpineProfile generates a deterministic parametric spine profile from island properties and RNG.
func GenerateSpineProfile(isleId uint8, radius float32, rng *rand.Rand) IslandSpineProfile {
	// Pick spine archetype deterministically based on island index and RNG
	archetypes := []SpineType{
		SpineCrescent,
		SpineElongated,
		SpineTwinPeak,
		SpineDeepBay,
		SpineMultiPeninsula,
	}
	st := archetypes[int(isleId)%len(archetypes)]
	if rng.Float32() < 0.25 {
		// 25% chance of picking alternative archetype for diverse archipelago variety
		st = archetypes[rng.IntN(len(archetypes))]
	}

	maxH := float32(math.Min(48, math.Max(18, float64(radius)*0.22)))

	return IslandSpineProfile{
		Type:        st,
		Rotation:    rng.Float32() * 2.0 * math.Pi,
		BaseRadius:  radius,
		Aspect:      1.5 + rng.Float32()*1.0,           // 1.5 - 2.5
		Curvature:   0.6 + rng.Float32()*0.6,           // 0.6 - 1.2
		Peninsulas:  3 + rng.IntN(3),                   // 3, 4, or 5
		PeakOffset:  radius * (0.35 + rng.Float32()*0.2),
		MaxHeight:   maxH,
		NoiseScale:  0.012 + rng.Float32()*0.008,
		WarpScale:   radius * (0.12 + rng.Float32()*0.08),
	}
}

// EvaluateBaseDistance computes normalized structural distance:
// <= 0: inside core landmass, 0 to 1: coastal slope to shoreline, > 1: ocean shelf.
func (p *IslandSpineProfile) EvaluateBaseDistance(x, z float32) float32 {
	// Rotate into local coordinate frame
	cosR := float32(math.Cos(float64(-p.Rotation)))
	sinR := float32(math.Sin(float64(-p.Rotation)))
	lx := x*cosR - z*sinR
	lz := x*sinR + z*cosR

	r := p.BaseRadius

	switch p.Type {
	case SpineElongated:
		// Stretched elliptical teardrop
		major := r * 1.15
		minor := r / p.Aspect
		nx := lx / major
		nz := lz / minor
		return float32(math.Sqrt(float64(nx*nx + nz*nz)))

	case SpineCrescent:
		// Curved arc along X axis bent towards positive Z
		// Parabolic or circular bend: z' = z - curvature * (x / r)^2 * r * 0.5
		bend := p.Curvature * (lx * lx) / (r * 1.2)
		bentZ := lz - bend
		major := r * 1.1
		minor := r * 0.65
		nx := lx / major
		nz := bentZ / minor
		return float32(math.Sqrt(float64(nx*nx + nz*nz)))

	case SpineTwinPeak:
		// Two summits separated by peak offset, smooth union (smin)
		dx1 := lx - p.PeakOffset*0.5
		dz1 := lz
		dx2 := lx + p.PeakOffset*0.5
		dz2 := lz
		r1 := r * 0.72
		r2 := r * 0.68
		d1 := float32(math.Sqrt(float64(dx1*dx1+dz1*dz1))) / r1
		d2 := float32(math.Sqrt(float64(dx2*dx2+dz2*dz2))) / r2

		// Smooth minimum: k = 0.35
		k := float32(0.35)
		h := float32(math.Max(float64(k-float32(math.Abs(float64(d1-d2)))), 0.0)) / k
		return float32(math.Min(float64(d1), float64(d2))) - h*h*k*0.25

	case SpineDeepBay:
		// Large outer rounded landmass with a circular ocean inlet carved into the +Z side
		outerD := float32(math.Sqrt(float64(lx*lx+lz*lz))) / (r * 1.05)
		bayCenterX := float32(0.0)
		bayCenterZ := r * 0.55
		bayR := r * 0.52
		bdx := lx - bayCenterX
		bdz := lz - bayCenterZ
		bayDist := float32(math.Sqrt(float64(bdx*bdx+bdz*bdz))) / bayR

		// Bay subtraction: if inside bay (bayDist < 1), push distance outward towards ocean
		if bayDist < 1.0 {
			bayCarve := (1.0 - bayDist) * 1.4
			outerD += bayCarve
		}
		return outerD

	case SpineMultiPeninsula:
		// Central body with harmonic radial peninsulas
		dist := float32(math.Sqrt(float64(lx*lx + lz*lz)))
		angle := float32(math.Atan2(float64(lz), float64(lx)))
		freq := float32(p.Peninsulas)
		modulation := 0.28*float32(math.Sin(float64(freq*angle))) +
			0.14*float32(math.Cos(float64(freq*2.0*angle+1.2)))
		effectiveRadius := r * (0.85 + modulation)
		return dist / effectiveRadius

	default:
		// Fallback circular disk
		return float32(math.Sqrt(float64(lx*lx+lz*lz))) / r
	}
}
