import { normalizeAngle } from './math';

export const BroadsideArcHalfAngle = (50 * Math.PI) / 180; // 50 degrees

export interface BroadsideArcResult {
	valid: boolean;
	side: 'port' | 'starboard' | null;
	diffFromBeam: number;
}

/**
 * Validates whether an aiming yaw is within the +/- 50 degree firing arc of
 * either the ship's port or starboard broadside beam.
 */
export function checkBroadsideArc(shipHeading: number, aimYaw: number): BroadsideArcResult {
	const halfPi = Math.PI / 2;

	const portBeam = normalizeAngle(shipHeading - halfPi);
	const stbdBeam = normalizeAngle(shipHeading + halfPi);

	const diffPort = Math.abs(normalizeAngle(aimYaw - portBeam));
	const diffStbd = Math.abs(normalizeAngle(aimYaw - stbdBeam));

	if (diffStbd <= BroadsideArcHalfAngle) {
		return {
			valid: true,
			side: 'starboard',
			diffFromBeam: diffStbd
		};
	}

	if (diffPort <= BroadsideArcHalfAngle) {
		return {
			valid: true,
			side: 'port',
			diffFromBeam: diffPort
		};
	}

	return {
		valid: false,
		side: null,
		diffFromBeam: Math.min(diffPort, diffStbd)
	};
}
