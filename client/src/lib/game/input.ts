export const InputFlag = {
	FirePort: 0x01,
	FireStbd: 0x02,
	ThrowHook: 0x04,
	ReelHook: 0x08,
	ToggleDock: 0x10,
	ToggleRepair: 0x20,
	Respawn: 0x40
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
	Furled: 0,
	Slow: 1,
	Cruising: 2,
	Battle: 3,
	Fast: 4,
	Full: 5
} as const;

export class InputController {
	private seq = 0;
	private sailNotch = 0; // 0 (Furled) to 5 (Full Sails)
	private forwardKeyDown = false;
	private backwardKeyDown = false;
	private port = false;
	private starboard = false;
	private flags = 0;
	private currentSpeed = 0;
	private isMoored = false;

	setCurrentSpeed(speed: number): void {
		this.currentSpeed = Math.max(0, speed);
	}

	setMoored(moored: boolean): void {
		this.isMoored = moored;
		if (moored) {
			this.sailNotch = 0;
		}
	}

	isShipMoored(): boolean {
		return this.isMoored;
	}

	furlSails(): void {
		this.sailNotch = 0;
	}

	castOff(): void {
		this.isMoored = false;
		this.sailNotch = 1;
		this.flags |= InputFlag.ToggleDock;
	}

	handleKeyDown(code: string): void {
		switch (code) {
			case 'KeyW':
			case 'ArrowUp':
				if (!this.forwardKeyDown) {
					this.forwardKeyDown = true;
					if (this.isMoored) {
						// Casting off by raising sails
						this.castOff();
					} else if (this.sailNotch < 5) {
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
			case 'KeyE':
				this.flags |= InputFlag.ToggleDock;
				if (this.isMoored) {
					this.isMoored = false;
				} else {
					this.furlSails();
				}
				break;
			case 'KeyR':
				this.flags |= InputFlag.ToggleRepair;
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
		if (this.isMoored) {
			return 0;
		}
		return this.sailNotch;
	}

	getSailNotch(): number {
		return this.sailNotch;
	}

	setSailNotch(notch: number): void {
		this.sailNotch = Math.max(0, Math.min(5, notch));
		if (this.isMoored && this.sailNotch > 0) {
			this.isMoored = false;
		}
	}

	getRudder(): number {
		if (this.port && !this.starboard) {
			return -1; // Port / Steer Left (decreases heading towards -pi/2)
		}
		if (this.starboard && !this.port) {
			return 1; // Starboard / Steer Right (increases heading towards +pi/2)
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

	/**
	 * Releases momentary held keys (steering, actions) on window blur/alt-tab
	 * while preserving the set sail notch (sail trim) so the ship keeps cruising.
	 */
	releaseHeldKeys(): void {
		this.forwardKeyDown = false;
		this.backwardKeyDown = false;
		this.port = false;
		this.starboard = false;
		this.flags = 0;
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

	requestToggleDock(): void {
		this.flags |= InputFlag.ToggleDock;
		if (this.isMoored) {
			this.isMoored = false;
		} else {
			this.furlSails();
		}
	}

	requestRepair(): void {
		this.flags |= InputFlag.ToggleRepair;
	}

	requestRespawn(): void {
		this.reset();
		this.flags |= InputFlag.Respawn;
	}

	sampleCommand(aim: AimState): SampledCommand {
		this.seq++;

		// Strictly disallow offensive weapon and tool actions while moored in safe harbor
		if (this.isMoored) {
			this.flags &= ~(
				InputFlag.FirePort |
				InputFlag.FireStbd |
				InputFlag.ThrowHook |
				InputFlag.ReelHook
			);
		}

		const cmd: SampledCommand = {
			seq: this.seq,
			throttle: this.getThrottle(),
			rudder: this.getRudder(),
			aimYaw: aim.aimYaw,
			aimPitchDist: aim.aimPitchDist,
			flags: this.flags
		};

		// One-shot flags (fire, hook throw, toggle dock, toggle repair, respawn) are cleared after sampling
		this.flags &= ~(
			InputFlag.FirePort |
			InputFlag.FireStbd |
			InputFlag.ThrowHook |
			InputFlag.ToggleDock |
			InputFlag.ToggleRepair |
			InputFlag.Respawn
		);

		return cmd;
	}
}
