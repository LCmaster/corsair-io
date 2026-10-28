import { describe, expect, it } from 'vitest';
import { InputController, InputFlag } from './input';

describe('InputController', () => {
	it('maps W/S to throttle and A/D to rudder', () => {
		const controller = new InputController();

		controller.handleKeyDown('KeyW');
		expect(controller.getThrottle()).toBe(1);

		controller.handleKeyUp('KeyW');
		expect(controller.getThrottle()).toBe(0);

		controller.handleKeyDown('KeyS');
		expect(controller.getThrottle()).toBe(-1);

		controller.handleKeyDown('KeyA');
		expect(controller.getRudder()).toBe(-1); // Port

		controller.handleKeyDown('KeyD');
		expect(controller.getRudder()).toBe(1); // Starboard (latest key wins or cancels)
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
