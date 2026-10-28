import { describe, expect, it } from 'vitest';
import { InputController, InputFlag } from './input';

describe('InputController', () => {
	it('steps sail notches with W/S, supports hold-to-reverse, and controls rudder with snap-to-center', () => {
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

		// Press and hold S while stopped (or tap S): shifts to Backing Sails (notch -1)
		controller.handleKeyDown('KeyS');
		expect(controller.getThrottle()).toBe(-1);

		// Releasing S while in reverse returns to Furled (0)
		controller.handleKeyUp('KeyS');
		expect(controller.getThrottle()).toBe(0);

		// Tapping W while in reverse shifts back to Furled (0)
		controller.handleKeyDown('KeyS');
		expect(controller.getThrottle()).toBe(-1);
		controller.handleKeyDown('KeyW');
		expect(controller.getThrottle()).toBe(0);
		controller.handleKeyUp('KeyW');
		controller.handleKeyUp('KeyS');

		// Arcade Snap-to-Center Rudder
		expect(controller.getRudder()).toBe(0);

		controller.handleKeyDown('KeyA');
		expect(controller.getRudder()).toBe(1); // Port / Steer Left

		controller.handleKeyUp('KeyA');
		expect(controller.getRudder()).toBe(0); // Snap back to center

		controller.handleKeyDown('KeyD');
		expect(controller.getRudder()).toBe(-1); // Starboard / Steer Right

		controller.handleKeyUp('KeyD');
		expect(controller.getRudder()).toBe(0); // Snap back to center
	});

	it('transitions holding S into reverse once vessel stops coasting', () => {
		const controller = new InputController();
		controller.handleKeyDown('KeyW');
		controller.handleKeyUp('KeyW');
		expect(controller.getThrottle()).toBe(1); // Battle Sails

		// Captain holds S while cruising at 15 knots
		controller.setCurrentSpeed(15.0);
		controller.handleKeyDown('KeyS');
		expect(controller.getThrottle()).toBe(0); // Furled for braking

		// Sample while still moving at speed
		const aim = { aimYaw: 0, aimPitchDist: 100 };
		controller.setCurrentSpeed(8.0);
		controller.sampleCommand(aim);
		expect(controller.getThrottle()).toBe(0); // Still braking

		// Ship decelerates to a stop (< 1.0 knot) while S is still held
		controller.setCurrentSpeed(0.5);
		const cmd = controller.sampleCommand(aim);
		expect(cmd.throttle).toBe(-1); // Seamlessly engages reverse!
		expect(controller.getThrottle()).toBe(-1);

		// Releasing S stops reversing
		controller.handleKeyUp('KeyS');
		expect(controller.getThrottle()).toBe(0);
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
