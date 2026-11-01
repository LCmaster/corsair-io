import { describe, expect, it } from 'vitest';
import { InputController, InputFlag } from './input';

describe('InputController', () => {
	it('steps sail notches from 0 (Furled) to 5 (Full Sails) with W/S and controls rudder with snap-to-center', () => {
		const controller = new InputController();

		// Starts at Furled (0)
		expect(controller.getThrottle()).toBe(0);

		// Tap W: steps up from 0 to 5
		for (let notch = 1; notch <= 5; notch++) {
			controller.handleKeyDown('KeyW');
			controller.handleKeyUp('KeyW');
			expect(controller.getThrottle()).toBe(notch);
		}

		// Tap W again: clamps at Full Sails (notch 5)
		controller.handleKeyDown('KeyW');
		controller.handleKeyUp('KeyW');
		expect(controller.getThrottle()).toBe(5);

		// Tap S: steps down from 5 to 0
		for (let notch = 4; notch >= 0; notch--) {
			controller.handleKeyDown('KeyS');
			controller.handleKeyUp('KeyS');
			expect(controller.getThrottle()).toBe(notch);
		}

		// Tap S again: clamps at Furled Sails (notch 0) and NEVER reverses
		controller.handleKeyDown('KeyS');
		controller.handleKeyUp('KeyS');
		expect(controller.getThrottle()).toBe(0);

		// Holding S while stopped stays at Furled (0)
		controller.handleKeyDown('KeyS');
		expect(controller.getThrottle()).toBe(0);
		controller.handleKeyUp('KeyS');
		expect(controller.getThrottle()).toBe(0);

		// Arcade Snap-to-Center Rudder
		expect(controller.getRudder()).toBe(0);

		controller.handleKeyDown('KeyA');
		expect(controller.getRudder()).toBe(-1); // Port / Steer Left (turn counter-clockwise)

		controller.handleKeyUp('KeyA');
		expect(controller.getRudder()).toBe(0); // Snap back to center

		controller.handleKeyDown('KeyD');
		expect(controller.getRudder()).toBe(1); // Starboard / Steer Right (turn clockwise)

		controller.handleKeyUp('KeyD');
		expect(controller.getRudder()).toBe(0); // Snap back to center
	});

	it('strictly prevents reversing or negative throttle under any condition', () => {
		const controller = new InputController();
		controller.handleKeyDown('KeyW');
		controller.handleKeyUp('KeyW');
		expect(controller.getThrottle()).toBe(1);

		// Captain holds S while cruising at 15 knots
		controller.setCurrentSpeed(15.0);
		controller.handleKeyDown('KeyS');
		expect(controller.getThrottle()).toBe(0); // Furled for braking

		// Sample while still moving at speed
		const aim = { aimYaw: 0, aimPitchDist: 100 };
		controller.setCurrentSpeed(8.0);
		let cmd = controller.sampleCommand(aim);
		expect(cmd.throttle).toBe(0);

		// Ship decelerates to a stop (< 1.0 knot) while S is still held
		controller.setCurrentSpeed(0.0);
		cmd = controller.sampleCommand(aim);
		expect(cmd.throttle).toBe(0); // Stays at 0, NEVER reverses
		expect(controller.getThrottle()).toBe(0);

		controller.handleKeyUp('KeyS');
		expect(controller.getThrottle()).toBe(0);

		// Direct clamp validation
		controller.setSailNotch(-2);
		expect(controller.getThrottle()).toBe(0);

		controller.setSailNotch(10);
		expect(controller.getThrottle()).toBe(5);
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

	it('resets inputs on full session reset', () => {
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

	it('releases held steering and action keys while preserving sail trim on window blur', () => {
		const controller = new InputController();
		// Captain sets Battle Sails (notch 3) and steers hard starboard while firing
		controller.setSailNotch(3);
		controller.handleKeyDown('KeyD');
		controller.setFlag(InputFlag.FirePort, true);

		expect(controller.getThrottle()).toBe(3);
		expect(controller.getRudder()).toBe(1); // Starboard

		// Window loses focus / alt-tab:
		controller.releaseHeldKeys();

		// Rudder centers and fire flag clears
		expect(controller.getRudder()).toBe(0);
		const cmd = controller.sampleCommand({ aimYaw: 0, aimPitchDist: 0 });
		expect(cmd.flags).toBe(0);

		// CRUCIAL: Sail notch is preserved so the ship continues at cruising speed!
		expect(controller.getThrottle()).toBe(3);
	});

	it('samples ThrowHook flag as one-shot action across hold repeat ticks', () => {
		const controller = new InputController();
		controller.setFlag(InputFlag.ThrowHook, true);

		// First sample consumes the ThrowHook flag
		const cmd1 = controller.sampleCommand({ aimYaw: 1.2, aimPitchDist: 50 });
		expect(cmd1.flags & InputFlag.ThrowHook).toBe(InputFlag.ThrowHook);

		// Subsequent sample has cleared the flag until re-triggered
		const cmd2 = controller.sampleCommand({ aimYaw: 1.2, aimPitchDist: 50 });
		expect(cmd2.flags & InputFlag.ThrowHook).toBe(0);

		// Re-trigger (e.g. cooldown elapsed on held click)
		controller.setFlag(InputFlag.ThrowHook, true);
		const cmd3 = controller.sampleCommand({ aimYaw: 1.2, aimPitchDist: 50 });
		expect(cmd3.flags & InputFlag.ThrowHook).toBe(InputFlag.ThrowHook);
	});

	it('triggers and samples ToggleDock flag via KeyE and requestToggleDock() as one-shot', () => {
		const controller = new InputController();

		// Press KeyE
		controller.handleKeyDown('KeyE');
		const cmd1 = controller.sampleCommand({ aimYaw: 0, aimPitchDist: 100 });
		expect(cmd1.flags & InputFlag.ToggleDock).toBe(InputFlag.ToggleDock);

		// Next sample has cleared the one-shot flag
		const cmd2 = controller.sampleCommand({ aimYaw: 0, aimPitchDist: 100 });
		expect(cmd2.flags & InputFlag.ToggleDock).toBe(0);

		// Method call (e.g. from UI button click or mobile touch)
		controller.requestToggleDock();
		const cmd3 = controller.sampleCommand({ aimYaw: 0, aimPitchDist: 100 });
		expect(cmd3.flags & InputFlag.ToggleDock).toBe(InputFlag.ToggleDock);

		const cmd4 = controller.sampleCommand({ aimYaw: 0, aimPitchDist: 100 });
		expect(cmd4.flags & InputFlag.ToggleDock).toBe(0);
	});

	it('furls sails on docking and prevents throttle while moored until cast off', () => {
		const controller = new InputController();

		// Sail up to notch 3
		controller.handleKeyDown('KeyW');
		controller.handleKeyUp('KeyW');
		controller.handleKeyDown('KeyW');
		controller.handleKeyUp('KeyW');
		controller.handleKeyDown('KeyW');
		controller.handleKeyUp('KeyW');
		expect(controller.getThrottle()).toBe(3);

		// Docking initiated: furl sails
		controller.furlSails();
		expect(controller.getThrottle()).toBe(0);

		// Vessel becomes moored
		controller.setMoored(true);
		expect(controller.isShipMoored()).toBe(true);
		expect(controller.getThrottle()).toBe(0);

		// Weapons and hook flags are strictly stripped while moored
		controller.setFlag(InputFlag.FirePort, true);
		controller.setFlag(InputFlag.ThrowHook, true);
		const mooredCmd = controller.sampleCommand({ aimYaw: 0, aimPitchDist: 100 });
		expect(mooredCmd.flags & InputFlag.FirePort).toBe(0);
		expect(mooredCmd.flags & InputFlag.ThrowHook).toBe(0);

		// Forward key while moored triggers castOff (sets notch 1 and ToggleDock flag)
		controller.handleKeyDown('KeyW');
		expect(controller.isShipMoored()).toBe(false);
		expect(controller.getThrottle()).toBe(1);

		const cmd = controller.sampleCommand({ aimYaw: 0, aimPitchDist: 100 });
		expect(cmd.flags & InputFlag.ToggleDock).toBe(InputFlag.ToggleDock);
		expect(cmd.throttle).toBe(1);
	});

	it('triggers and samples ToggleRepair flag via KeyR and requestRepair() as one-shot', () => {
		const controller = new InputController();

		// Press KeyR
		controller.handleKeyDown('KeyR');
		const cmd1 = controller.sampleCommand({ aimYaw: 0, aimPitchDist: 100 });
		expect(cmd1.flags & InputFlag.ToggleRepair).toBe(InputFlag.ToggleRepair);

		// Next sample has cleared the one-shot flag
		const cmd2 = controller.sampleCommand({ aimYaw: 0, aimPitchDist: 100 });
		expect(cmd2.flags & InputFlag.ToggleRepair).toBe(0);

		// Method call (e.g. from UI button click)
		controller.requestRepair();
		const cmd3 = controller.sampleCommand({ aimYaw: 0, aimPitchDist: 100 });
		expect(cmd3.flags & InputFlag.ToggleRepair).toBe(InputFlag.ToggleRepair);

		const cmd4 = controller.sampleCommand({ aimYaw: 0, aimPitchDist: 100 });
		expect(cmd4.flags & InputFlag.ToggleRepair).toBe(0);
	});
});
