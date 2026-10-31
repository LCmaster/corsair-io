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
	lifetime: 4.5,
	sampleInterval: 0.04, // 25 Hz
	sampleDistance: 0.50, // smooth sampling every 0.5m
	teleportDistanceThreshold: 25.0,

	minSpeed: 0.8,
	maxSpeed: 28.0,

	sternSeparation: 4.8, // Originates at port and starboard quarter transom corners
	minWidth: 0.8, // Soft tapered origin
	maxWidth: 3.8, // Generous, expanding cartoon seafoam
	maxDivergence: 10.5, // Natural Kelvin wake V-expansion fan

	foamOpacity: 0.82, // Translucent froth allowing oceanic depth to shine through
	noiseScale: 8.0,
	noiseSpeed: 0.6,
	dissolvePower: 1.1
};
