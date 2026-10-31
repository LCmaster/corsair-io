package config

import (
	"math"
	"math/rand/v2"
)

// SandbarSpineProfile defines the geometric foundation of a narrow elongated tidal bar.
type SandbarSpineProfile struct {
	Angle        float32 // Orientation angle in radians along the strait
	MajorRadius  float32 // Half-length of the elongated bar
	MinorRadius  float32 // Half-width of the elongated bar
	Curvature    float32 // Sinusoidal meander intensity
	NoiseSeed    uint32  // Deterministic seed for harmonic perturbation
}

// GenerateOrganicSandbarPolygon synthesizes a 32-point closed organic perimeter polygon
// for a narrow elongated tidal bar situated between two host islands.
// Returned coordinates are local offsets [lx, lz] relative to the sandbar center.
func GenerateOrganicSandbarPolygon(radius float32, straitAngle float32, seed int64) [][2]float32 {
	rng := rand.New(rand.NewPCG(uint64(seed), 0x5A17D8A2))

	// Orientation drift: aligns closely with host strait (+/- 14 degrees)
	angleDrift := (rng.Float32() - 0.5) * 0.48
	barAngle := straitAngle + angleDrift

	// Aspect ratio between 2.5:1 and 3.6:1 for authentic tidal ribbon morphology
	aspect := 2.6 + rng.Float32()*0.9
	majorR := radius * 1.35
	minorR := majorR / aspect

	cosA := float32(math.Cos(float64(barAngle)))
	sinA := float32(math.Sin(float64(barAngle)))

	meanderAmp := minorR * (0.28 + rng.Float32()*0.18)
	meanderPhase := rng.Float32() * float32(math.Pi) * 2.0

	const pointCount = 32
	polygon := make([][2]float32, pointCount)

	for k := 0; k < pointCount; k++ {
		phi := float32(k) * (2.0 * float32(math.Pi) / float32(pointCount))

		// u in [-1, 1] parameterizing the longitudinal spine
		u := float32(math.Cos(float64(phi)))
		vSign := float32(math.Sin(float64(phi)))

		// Natural parabolic taper at both ends: width smoothly pinches to 0 at u = +/-1
		uClamp := float32(math.Max(-1.0, math.Min(1.0, float64(u))))
		profileWidth := float32(math.Sqrt(float64(math.Max(0.0, 1.0-float64(uClamp*uClamp)))))
		w := minorR * profileWidth

		// Harmonic sinusoidal spine meander
		meander := meanderAmp * float32(math.Sin(float64(u*3.14159+meanderPhase)))

		// Subtle organic micro-noise along the rim
		noiseRim := 1.0 + 0.08*float32(math.Sin(float64(phi*3.0+meanderPhase)))

		localLong := u * majorR
		localTrans := (vSign*w + meander) * noiseRim

		// Rotate into world-relative orientation
		rx := localLong*cosA - localTrans*sinA
		rz := localLong*sinA + localTrans*cosA

		polygon[k] = [2]float32{rx, rz}
	}

	return polygon
}
