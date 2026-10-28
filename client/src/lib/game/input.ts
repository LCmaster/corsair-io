export const InputFlag = {
	FirePort: 0x01,
	FireStbd: 0x02,
	ThrowHook: 0x04,
	ReelHook: 0x08,
	ToggleDock: 0x10,
	ToggleRepair: 0x20
} as const;

export type InputFlagKey = keyof typeof InputFlag;

export interface AimState {
	aimYaw: number;
	aimPitchDist: number;
}

export interface SampledCommand {
	seq: number;
	throttle: number;
	rudder: number;
	aimYaw: number;
	aimPitchDist: number;
	flags: number;
}

export const SailNotch = {
	Reverse: -1,
	Furled: 0,
	Battle: 1,
	Full: 2
} as const;

export class InputController {
	private seq = 0;
	private sailNotch = 0; // -1 (Reverse), 0 (Furled), 1 (Battle), 2 (Full)
	private forwardKeyDown = false;
	private backwardKeyDown = false;
	private port = false;
	private starboard = false;
	private flags = 0;
	private currentSpeed = 0;

	setCurrentSpeed(speed: number): void {
		this.currentSpeed = speed;
	}

	handleKeyDown(code: string): void {
		switch (code) {
			case 'KeyW':
			case 'ArrowUp':
				if (!this.forwardKeyDown) {
					this.forwardKeyDown = true;
					if (this.sailNotch === -1) {
						this.sailNotch = 0;
					} else if (this.sailNotch < 2) {
						this.sailNotch++;
					}
				}
				break;
			case 'KeyS':
			case 'ArrowDown':
				if (!this.backwardKeyDown) {
					this.backwardKeyDown = true;
					if (this.sailNotch > 0) {
						this.sailNotch--;
					} else {
						this.sailNotch = -1;
					}
				}
				break;
			case 'KeyA':
			case 'ArrowLeft':
				this.port = true;
				break;
			case 'KeyD':
			case 'ArrowRight':
				this.starboard = true;
				break;
		}
	}

	handleKeyUp(code: string): void {
		switch (code) {
			case 'KeyW':
			case 'ArrowUp':
				this.forwardKeyDown = false;
				break;
			case 'KeyS':
			case 'ArrowDown':
				this.backwardKeyDown = false;
				// Releasing reverse automatically returns sails to Furled (0)
				if (this.sailNotch === -1) {
					this.sailNotch = 0;
				}
				break;
			case 'KeyA':
			case 'ArrowLeft':
				this.port = false;
				break;
			case 'KeyD':
			case 'ArrowRight':
				this.starboard = false;
				break;
		}
	}

	getThrottle(): number {
		return this.sailNotch;
	}

	getSailNotch(): number {
		return this.sailNotch;
	}

	setSailNotch(notch: number): void {
		this.sailNotch = Math.max(-1, Math.min(2, notch));
	}

	getRudder(): number {
		if (this.port && !this.starboard) {
			return -1;
		}
		if (this.starboard && !this.port) {
			return 1;
		}
		return 0; // arcade snap-to-center
	}

	setFlag(flag: number, active: boolean): void {
		if (active) {
			this.flags |= flag;
		} else {
			this.flags &= ~flag;
		}
	}

	reset(): void {
		this.sailNotch = 0;
		this.forwardKeyDown = false;
		this.backwardKeyDown = false;
		this.port = false;
		this.starboard = false;
		this.flags = 0;
		this.currentSpeed = 0;
	}

	sampleCommand(aim: AimState): SampledCommand {
		this.seq++;

		// Continuous braking into reverse: if holding S while ship was cruising,
		// once the vessel has decelerated to a stop (< 1.0 knot), shift into reverse (-1)
		if (this.backwardKeyDown) {
			if (Math.abs(this.currentSpeed) < 1.0) {
				this.sailNotch = -1;
			}
		}

		const cmd: SampledCommand = {
			seq: this.seq,
			throttle: this.getThrottle(),
			rudder: this.getRudder(),
			aimYaw: aim.aimYaw,
			aimPitchDist: aim.aimPitchDist,
			flags: this.flags
		};

		// One-shot flags (fire, hook throw) are cleared after sampling
		this.flags &= ~(InputFlag.FirePort | InputFlag.FireStbd | InputFlag.ThrowHook);

		return cmd;
	}
}
