export type CameraMode = 'chase' | 'tactical';

export interface CameraPreset {
	distance: number;
	height: number;
	fov: number;
	minDistance: number;
	maxDistance: number;
	heightRatio: number;
}

export const CAMERA_PRESETS: Record<CameraMode, CameraPreset> = {
	chase: {
		distance: 34,
		height: 14,
		fov: 62,
		minDistance: 20,
		maxDistance: 55,
		heightRatio: 14 / 34
	},
	tactical: {
		distance: 95,
		height: 80,
		fov: 50,
		minDistance: 55,
		maxDistance: 145,
		heightRatio: 80 / 95
	}
};

export class CameraController {
	private mode: CameraMode = 'tactical';

	// Interpolated current values
	private currentDistance: number;
	private currentHeight: number;
	private currentFov: number;

	// Target values
	private targetDistance: number;
	private targetHeight: number;
	private targetFov: number;

	// Orbit yaw offset around ship
	private yawOffset = 0;

	// Smooth transition rate
	private readonly transitionSpeed = 6.0;

	constructor(initialMode: CameraMode = 'tactical') {
		this.mode = initialMode;
		const preset = CAMERA_PRESETS[this.mode];
		this.currentDistance = preset.distance;
		this.currentHeight = preset.height;
		this.currentFov = preset.fov;

		this.targetDistance = preset.distance;
		this.targetHeight = preset.height;
		this.targetFov = preset.fov;
	}

	getMode(): CameraMode {
		return this.mode;
	}

	setMode(newMode: CameraMode): void {
		if (this.mode === newMode) return;
		this.mode = newMode;
		this.applyPreset(CAMERA_PRESETS[this.mode]);
	}

	toggleMode(): CameraMode {
		this.setMode(this.mode === 'tactical' ? 'chase' : 'tactical');
		return this.mode;
	}

	zoom(delta: number): void {
		const preset = CAMERA_PRESETS[this.mode];
		this.targetDistance = Math.max(
			preset.minDistance,
			Math.min(preset.maxDistance, this.targetDistance + delta)
		);
		this.targetHeight = this.targetDistance * preset.heightRatio;
	}

	addOrbitYaw(delta: number): void {
		this.yawOffset += delta;
		// Wrap within [-PI, PI]
		while (this.yawOffset > Math.PI) this.yawOffset -= 2 * Math.PI;
		while (this.yawOffset < -Math.PI) this.yawOffset += 2 * Math.PI;
	}

	resetOrbit(): void {
		this.yawOffset = 0;
	}

	getYawOffset(): number {
		return this.yawOffset;
	}

	getTargetDistance(): number {
		return this.targetDistance;
	}

	getTargetHeight(): number {
		return this.targetHeight;
	}

	getTargetFov(): number {
		return this.targetFov;
	}

	getCurrentDistance(): number {
		return this.currentDistance;
	}

	getCurrentHeight(): number {
		return this.currentHeight;
	}

	getCurrentFov(): number {
		return this.currentFov;
	}

	update(dt: number): void {
		const factor = Math.min(1.0, dt * this.transitionSpeed);
		this.currentDistance += (this.targetDistance - this.currentDistance) * factor;
		this.currentHeight += (this.targetHeight - this.currentHeight) * factor;
		this.currentFov += (this.targetFov - this.currentFov) * factor;
	}

	private applyPreset(preset: CameraPreset): void {
		this.targetDistance = preset.distance;
		this.targetHeight = preset.height;
		this.targetFov = preset.fov;
	}
}
