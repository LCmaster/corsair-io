import { describe, expect, it } from 'vitest';
import { checkBroadsideArc } from './aim_arc';

describe('Broadside Arc Targeting', () => {
	it('identifies shots within starboard and port 50 degree arcs', () => {
		const shipHeading = 0; // facing +Z

		// Starboard beam (+PI/2 = +1.5708)
		const stbdShot = checkBroadsideArc(shipHeading, Math.PI / 2);
		expect(stbdShot.valid).toBe(true);
		expect(stbdShot.side).toBe('starboard');

		// Port beam (-PI/2 = -1.5708)
		const portShot = checkBroadsideArc(shipHeading, -Math.PI / 2);
		expect(portShot.valid).toBe(true);
		expect(portShot.side).toBe('port');

		// 45 degrees forward of starboard beam (valid within 50 deg arc)
		const degToRad = Math.PI / 180;
		const angledStbd = checkBroadsideArc(shipHeading, Math.PI / 2 - 45 * degToRad);
		expect(angledStbd.valid).toBe(true);
		expect(angledStbd.side).toBe('starboard');
	});

	it('rejects shots aimed into bow and stern deadzones', () => {
		const shipHeading = 0;

		// Bow deadzone (directly forward)
		const bowShot = checkBroadsideArc(shipHeading, 0);
		expect(bowShot.valid).toBe(false);
		expect(bowShot.side).toBeNull();

		// Stern deadzone (directly backward)
		const sternShot = checkBroadsideArc(shipHeading, Math.PI);
		expect(sternShot.valid).toBe(false);
		expect(sternShot.side).toBeNull();
	});
});
