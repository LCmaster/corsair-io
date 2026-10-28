import { describe, expect, it } from 'vitest';
import { InputController, InputFlag } from './input';

describe('InputController', () => {
	it('steps sail notches with W/S and controls rudder with A/D snap-to-center', () => {
		const controller = new InputController();

		// Starts at Furled (0)
		expect(controller.getThrottle()).toBe(0);

		// Tap W: shifts to Battle Sails (notch 1)
		controller.handleKeyDown('KeyW');
		controller.handleKeyUp('KeyW');
		expect(controller.getThrottle()).toBe(1);

		// Tap W again: shifts to Full Sails (notch 2)
		controller.handleKeyDown('KeyW');
		controller.handleKeyUp('KeyW');
		expect(controller.getThrottle()).toBe(2);

		// Tap W again: clamps at Full Sails (notch 2)
		controller.handleKeyDown('KeyW');
		controller.handleKeyUp('KeyW');
		expect(controller.getThrottle()).toBe(2);

		// Tap S: shifts down to Battle Sails (notch 1)
		controller.handleKeyDown('KeyS');
		controller.handleKeyUp('KeyS');
		expect(controller.getThrottle()).toBe(1);

		// Tap S: shifts down to Furled Sails (notch 0)
		controller.handleKeyDown('KeyS');
		controller.handleKeyUp('KeyS');
		expect(controller.getThrottle()).toBe(0);

		// Tap S: shifts down to Backing Sails (notch -1)
		controller.handleKeyDown('KeyS');
		controller.handleKeyUp('KeyS');
		expect(controller.getThrottle()).toBe(-1);

		// Tap S again: clamps at Backing Sails (notch -1)
		controller.handleKeyDown('KeyS');
		controller.handleKeyUp('KeyS');
		expect(controller.getThrottle()).toBe(-1);

		// Arcade Snap-to-Center Rudder
		expect(controller.getRudder()).toBe(0);

		controller.handleKeyDown('KeyA');
		expect(controller.getRudder()).toBe(-1); // Port

		controller.handleKeyUp('KeyA');
		expect(controller.getRudder()).toBe(0); // Snap back to center

		controller.handleKeyDown('KeyD');
		expect(controller.getRudder()).toBe(1); // Starboard

		controller.handleKeyUp('KeyD');
		expect(controller.getRudder()).toBe(0); // Snap back to center
	});

	it('increments sequence number on each sampled command', () => {
		const controller = new InputController();

		const cmd1 = controller.sampleCommand({ aimYaw: 0.5, aimPitchDist: 100 });
		const cmd2 = controller.sampleCommand({ aimYaw: 0.5, aimPitchDist: 100 });

		expect(cmd1.seq).toBe(1);
		expect(cmd2.seq).toBe(2);
		expect(cmd1.aimYaw).toBeCloseTo(0.5);
		expect(cmd1.aimPitchDist).toBeCloseTo(100);
	});

	it('resets inputs on blur / focus loss', () => {
		const controller = new InputController();
		controller.handleKeyDown('KeyW');
		controller.handleKeyDown('KeyD');
		controller.setFlag(InputFlag.FirePort, true);

		controller.reset();

		expect(controller.getThrottle()).toBe(0);
		expect(controller.getRudder()).toBe(0);
		const cmd = controller.sampleCommand({ aimYaw: 0, aimPitchDist: 0 });
		expect(cmd.flags).toBe(0);
	});
});
