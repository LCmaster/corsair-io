/**
 * Pure projection helpers for the minimap and the world chart.
 *
 * World frame: [0, worldSize] on both axes, origin at the south-west corner.
 * +z is north (screen up) and +x is east (screen right). Ship heading 0 faces +z.
 * The radar is north-up: it never rotates; only the player's arrow does.
 */

export interface WorldPoint {
	x: number;
	z: number;
}

export interface RadarPoint {
	rx: number;
	rz: number;
	/** True when the point lies inside the radar disc (with an 8px inner margin). */
	inBounds: boolean;
}

/** Inner margin (px) between the radar edge and the drawable disc, used for the bezel. */
export const RADAR_BEZEL = 8;

/** Projects a world position onto the north-up local radar centred on `self`. */
export function worldToRadar(
	wx: number,
	wz: number,
	self: WorldPoint,
	range: number,
	size: number
): RadarPoint {
	const half = size / 2;
	const scale = half / range;
	const rx = half + (wx - self.x) * scale;
	const rz = half - (wz - self.z) * scale; // +z (north) is up on screen
	const distSq = (rx - half) ** 2 + (rz - half) ** 2;
	return { rx, rz, inBounds: distSq <= (half - RADAR_BEZEL) ** 2 };
}

/** Radar-space corners of the world square in order SW, SE, NE, NW. */
export function worldBorderPoints(
	worldSize: number,
	self: WorldPoint,
	range: number,
	size: number
): RadarPoint[] {
	return [
		worldToRadar(0, 0, self, range, size),
		worldToRadar(worldSize, 0, self, range, size),
		worldToRadar(worldSize, worldSize, self, range, size),
		worldToRadar(0, worldSize, self, range, size)
	];
}

/** Converts a world distance into radar pixels. */
export function worldLengthToRadar(length: number, range: number, size: number): number {
	return length * (size / 2 / range);
}

/** True if a circle (radar space) overlaps the radar disc of radius `half - RADAR_BEZEL`. */
export function circleIntersectsRadar(
	rx: number,
	rz: number,
	radius: number,
	half: number
): boolean {
	const dist = Math.hypot(rx - half, rz - half);
	return dist <= half - RADAR_BEZEL + radius;
}

/** Projects a world position onto the full-world chart (square, north-up). */
export function worldToChart(
	wx: number,
	wz: number,
	worldSize: number,
	size: number
): { x: number; y: number } {
	return {
		x: (wx / worldSize) * size,
		y: size - (wz / worldSize) * size
	};
}

/** Normalises a heading in radians into degrees in [0, 360). */
export function headingToDegrees(heading: number): number {
	let deg = (heading * 180) / Math.PI;
	deg = ((deg % 360) + 360) % 360;
	return deg;
}
