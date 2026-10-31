export interface WakeConfig {
	enabled: boolean;

	// Lifetime & History
	lifetime: number; // in seconds
	sampleInterval: number; // in seconds
	sampleDistance: number; // in meters
	teleportDistanceThreshold: number; // in meters (detects respawns/teleports to clear history)

	// Speed response
	minSpeed: number; // minimum speed in knots to produce wake
	maxSpeed: number; // reference max speed for full expansion

	// Geometry dimensions
	sternSeparation: number; // Initial distance between left and right trail origins at the stern
	minWidth: number; // Starting width of each foam trail
	maxWidth: number; // Maximum width of each foam trail at high speed
	maxDivergence: number; // How far outward the trails diverge from the central path

	// Shader & Visual styling
	foamOpacity: number;
	noiseScale: number;
	noiseSpeed: number;
	dissolvePower: number; // Exponent for organic noise shredding
}

export const DefaultWakeConfig: WakeConfig = {
	enabled: true,
	lifetime: 3.5,
	sampleInterval: 0.04, // 25 Hz
	sampleDistance: 0.75, // minimum 0.75m movement between samples
	teleportDistanceThreshold: 25.0,

	minSpeed: 0.8,
	maxSpeed: 28.0,

	sternSeparation: 3.6, // Sloop stern width spacing
	minWidth: 0.85,
	maxWidth: 2.8,
	maxDivergence: 4.2, // outward V-expansion of the dual trails

	foamOpacity: 0.92,
	noiseScale: 12.0,
	noiseSpeed: 0.8,
	dissolvePower: 1.4
};
