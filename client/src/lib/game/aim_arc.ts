import { normalizeAngle } from './math';

export const BroadsideArcHalfAngle = (50 * Math.PI) / 180; // 50 degrees

export interface BroadsideArcResult {
	valid: boolean;
	side: 'port' | 'starboard' | null;
	diffFromBeam: number;
}

/**
 * Validates aiming yaw for 360-degree omnidirectional combat, determining
 * whether the shot is assigned to the starboard or port battery.
 */
export function checkBroadsideArc(shipHeading: number, aimYaw: number): BroadsideArcResult {
	const halfPi = Math.PI / 2;

	const portBeam = normalizeAngle(shipHeading - halfPi);
	const stbdBeam = normalizeAngle(shipHeading + halfPi);

	const diffPort = Math.abs(normalizeAngle(aimYaw - portBeam));
	const diffStbd = Math.abs(normalizeAngle(aimYaw - stbdBeam));

	const rel = normalizeAngle(aimYaw - shipHeading);
	const side: 'port' | 'starboard' = rel >= 0 ? 'starboard' : 'port';

	return {
		valid: true,
		side,
		diffFromBeam: Math.min(diffPort, diffStbd)
	};
}
