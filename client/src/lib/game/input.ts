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

export class InputController {
	private seq = 0;
	private forward = false;
	private backward = false;
	private port = false;
	private starboard = false;
	private lastThrottle: 'forward' | 'backward' | null = null;
	private lastRudder: 'port' | 'starboard' | null = null;
	private flags = 0;

	handleKeyDown(code: string): void {
		switch (code) {
			case 'KeyW':
			case 'ArrowUp':
				this.forward = true;
				this.lastThrottle = 'forward';
				break;
			case 'KeyS':
			case 'ArrowDown':
				this.backward = true;
				this.lastThrottle = 'backward';
				break;
			case 'KeyA':
			case 'ArrowLeft':
				this.port = true;
				this.lastRudder = 'port';
				break;
			case 'KeyD':
			case 'ArrowRight':
				this.starboard = true;
				this.lastRudder = 'starboard';
				break;
		}
	}

	handleKeyUp(code: string): void {
		switch (code) {
			case 'KeyW':
			case 'ArrowUp':
				this.forward = false;
				this.lastThrottle = this.backward ? 'backward' : null;
				break;
			case 'KeyS':
			case 'ArrowDown':
				this.backward = false;
				this.lastThrottle = this.forward ? 'forward' : null;
				break;
			case 'KeyA':
			case 'ArrowLeft':
				this.port = false;
				this.lastRudder = this.starboard ? 'starboard' : null;
				break;
			case 'KeyD':
			case 'ArrowRight':
				this.starboard = false;
				this.lastRudder = this.port ? 'port' : null;
				break;
		}
	}

	getThrottle(): number {
		if (this.lastThrottle === 'forward') {
			return 1;
		}
		if (this.lastThrottle === 'backward') {
			return -1;
		}
		return 0;
	}

	getRudder(): number {
		if (this.lastRudder === 'port') {
			return -1;
		}
		if (this.lastRudder === 'starboard') {
			return 1;
		}
		return 0;
	}

	setFlag(flag: number, active: boolean): void {
		if (active) {
			this.flags |= flag;
		} else {
			this.flags &= ~flag;
		}
	}

	reset(): void {
		this.forward = false;
		this.backward = false;
		this.port = false;
		this.starboard = false;
		this.lastThrottle = null;
		this.lastRudder = null;
		this.flags = 0;
	}

	sampleCommand(aim: AimState): SampledCommand {
		this.seq++;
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
