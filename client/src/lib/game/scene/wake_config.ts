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
	lifetime: 4.0,
	sampleInterval: 0.04, // 25 Hz
	sampleDistance: 0.60, // smooth sampling every 0.6m
	teleportDistanceThreshold: 25.0,

	minSpeed: 0.8,
	maxSpeed: 28.0,

	sternSeparation: 5.0, // Matches 5.6m Sloop poop deck quarter width (starts right at hull corners)
	minWidth: 0.5, // Starts narrow and tapered at the stern
	maxWidth: 2.6, // Generous, billowy cartoon foam at full sail
	maxDivergence: 7.2, // Pronounced, majestic Kelvin wake V-expansion

	foamOpacity: 0.95,
	noiseScale: 8.0,
	noiseSpeed: 0.6,
	dissolvePower: 1.2
};
