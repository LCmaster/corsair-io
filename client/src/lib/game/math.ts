/**
 * Normalizes an angle in radians to the range [-PI, PI].
 */
export function normalizeAngle(angle: number): number {
	let a = angle % (2 * Math.PI);
	if (a > Math.PI) {
		a -= 2 * Math.PI;
	} else if (a < -Math.PI) {
		a += 2 * Math.PI;
	}
	return a;
}

/**
 * Linearly interpolates two angles along the shortest arc on the circle.
 * Both input angles are normalized, and the shortest angular path across
 * the [-PI, PI] seam is taken.
 */
export function interpolateAngle(a: number, b: number, t: number): number {
	const normA = normalizeAngle(a);
	const normB = normalizeAngle(b);

	let diff = normB - normA;
	if (diff > Math.PI) {
		diff -= 2 * Math.PI;
	} else if (diff < -Math.PI) {
		diff += 2 * Math.PI;
	}

	return normalizeAngle(normA + diff * t);
}
