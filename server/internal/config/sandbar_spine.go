package config

import (
	"math"
	"math/rand/v2"
)

// SandbarArchetype identifies distinct coastal and tidal shoal morphologies.
type SandbarArchetype string

const (
	ArchetypeSRidge   SandbarArchetype = "s_ridge"  // Sinuous double-harmonic serpentine bar
	ArchetypeHook     SandbarArchetype = "hook"     // J-crook barrier spit with curled hook tail
	ArchetypeCrescent SandbarArchetype = "crescent" // Boomerang dune with smooth rounded horns
	ArchetypeTeardrop SandbarArchetype = "teardrop" // Broad asymmetric bulbous platform
)

// GenerateOrganicSandbarPolygon synthesizes a 32-point closed organic perimeter polygon.
// If archetype is empty, it chooses deterministically based on seed.
func GenerateOrganicSandbarPolygon(radius float32, straitAngle float32, seed int64) [][2]float32 {
	archetypes := []SandbarArchetype{
		ArchetypeSRidge,
		ArchetypeHook,
		ArchetypeCrescent,
		ArchetypeTeardrop,
	}
	chosen := archetypes[uint64(seed)%uint64(len(archetypes))]
	return GenerateArchetypeSandbarPolygon(radius, straitAngle, seed, chosen)
}

// GenerateArchetypeSandbarPolygon synthesizes a 32-point closed organic perimeter polygon
// for a specific morphological archetype with blunt, rounded bullnose extremities.
func GenerateArchetypeSandbarPolygon(radius float32, straitAngle float32, seed int64, arch SandbarArchetype) [][2]float32 {
	rng := rand.New(rand.NewPCG(uint64(seed), 0x5A17D8A2))

	// Orientation drift relative to host strait (+/- 12 degrees)
	angleDrift := (rng.Float32() - 0.5) * 0.42
	barAngle := straitAngle + angleDrift

	var aspect float32
	var majorR float32
	var minorR float32

	switch arch {
	case ArchetypeTeardrop:
		aspect = 1.9 + rng.Float32()*0.4 // Broader platform (1.9:1 to 2.3:1)
		majorR = radius * 1.25
	case ArchetypeCrescent:
		aspect = 2.4 + rng.Float32()*0.5 // Curved boomerang (2.4:1 to 2.9:1)
		majorR = radius * 1.35
	case ArchetypeHook:
		aspect = 2.7 + rng.Float32()*0.6 // J-hook spit (2.7:1 to 3.3:1)
		majorR = radius * 1.40
	case ArchetypeSRidge:
		fallthrough
	default:
		aspect = 2.8 + rng.Float32()*0.7 // Sinuous serpentine (2.8:1 to 3.5:1)
		majorR = radius * 1.45
	}
	minorR = majorR / aspect

	cosA := float32(math.Cos(float64(barAngle)))
	sinA := float32(math.Sin(float64(barAngle)))

	hookSign := float32(1.0)
	if rng.Float32() < 0.5 {
		hookSign = -1.0
	}
	crescentSign := float32(1.0)
	if rng.Float32() < 0.5 {
		crescentSign = -1.0
	}

	const pointCount = 32
	polygon := make([][2]float32, pointCount)

	for k := 0; k < pointCount; k++ {
		phi := float32(k) * (2.0 * float32(math.Pi) / float32(pointCount))

		// Longitudinal parameter u in [-1, 1]
		u := float32(math.Cos(float64(phi)))
		vSign := float32(math.Sin(float64(phi)))

		// Rounded bullnose extremity taper (super-elliptic profile eliminates razor-sharp tips)
		uAbs := float64(math.Abs(float64(u)))
		profileWidth := float32(math.Pow(math.Max(0.0, 1.0-math.Pow(uAbs, 2.4)), 0.45))

		var meander float32
		var widthMod float32 = 1.0

		switch arch {
		case ArchetypeSRidge:
			// Double-harmonic serpentine S-curve
			meander = minorR * (0.35*float32(math.Sin(float64(u*math.Pi))) + 0.18*float32(math.Sin(float64(u*2.0*math.Pi))))
			widthMod = 1.0 + 0.12*float32(math.Cos(float64(u*math.Pi)))

		case ArchetypeHook:
			// J-crook: straight body with a curled hooked tail for u > 0.15
			if u > 0.15 {
				tHook := (u - 0.15) / 0.85
				meander = minorR * 1.75 * hookSign * float32(math.Pow(float64(tHook), 2.2))
			} else {
				meander = minorR * 0.15 * hookSign * float32(math.Sin(float64(u*math.Pi)))
			}
			// Asymmetric width: bulbous head at u < 0, tapering into hook
			widthMod = 1.0 - 0.32*u

		case ArchetypeCrescent:
			// Boomerang / crescent dune: parabolic arch curving to one side
			meander = minorR * 1.55 * crescentSign * (1.0 - u*u)
			// Thicker middle, elegant rounded horns at both ends
			widthMod = 1.05 + 0.2*float32(math.Cos(float64(u*math.Pi*0.5)))

		case ArchetypeTeardrop:
			// Broad platform: bulbous rounded head tapering into a gentle tail
			meander = minorR * 0.22 * float32(math.Sin(float64(u*math.Pi)))
			widthMod = 1.15 - 0.45*u
		}

		w := minorR * profileWidth * widthMod

		// Subtle organic micro-noise along perimeter (smooth and cohesive)
		noiseRim := 1.0 + 0.05*float32(math.Sin(float64(phi*3.0+float32(seed%7))))

		localLong := u * majorR
		localTrans := (vSign*w + meander) * noiseRim

		// Rotate into world coordinates aligned with the strait
		rx := localLong*cosA - localTrans*sinA
		rz := localLong*sinA + localTrans*cosA

		polygon[k] = [2]float32{rx, rz}
	}

	return polygon
}
