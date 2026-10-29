import { interpolateAngle, normalizeAngle } from '../math';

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
		distance: 24,
		height: 7.5,
		fov: 65,
		minDistance: 16,
		maxDistance: 45,
		heightRatio: 7.5 / 24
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

const MIN_PITCH = 0.12; // ~7 degrees above water surface
const MAX_PITCH = 1.15; // ~66 degrees steep look-down
export const FIXED_CHASE_PITCH = 0.38; // ~21.8 degrees classic deck angle elevation for chase mode

export class CameraController {
	private mode: CameraMode = 'tactical';

	// Interpolated current distance, height, fov
	private currentDistance: number;
	private currentHeight: number;
	private currentFov: number;

	// Target values
	private targetDistance: number;
	private targetHeight: number;
	private targetFov: number;

	// Mouse orbit offset for tactical mode
	private yawOffset = 0;

	// Pointer horizontal offset from mouse X in [-PI, PI]
	private pointerOffsetYaw = 0;

	// Pointer spherical orbit angles for chase mode (ship as central pivot)
	private currentOrbitYaw = 0;
	private targetOrbitYaw = 0;
	private currentOrbitPitch = 0.45; // default comfortable elevation
	private targetOrbitPitch = 0.45;

	// Smooth transition rates
	private readonly transitionSpeed = 6.0;
	private readonly orbitSpeed = 16.0;

	constructor(initialMode: CameraMode = 'tactical') {
		this.mode = initialMode;
		const preset = CAMERA_PRESETS[this.mode];
		this.currentDistance = preset.distance;
		this.currentHeight = preset.height;
		this.currentFov = preset.fov;

		this.targetDistance = preset.distance;
		this.targetHeight = preset.height;
		this.targetFov = preset.fov;

		if (this.mode === 'chase') {
			this.currentOrbitPitch = FIXED_CHASE_PITCH;
			this.targetOrbitPitch = FIXED_CHASE_PITCH;
		}
	}

	getMode(): CameraMode {
		return this.mode;
	}

	setMode(newMode: CameraMode): void {
		if (this.mode === newMode) return;
		this.mode = newMode;
		this.applyPreset(CAMERA_PRESETS[this.mode]);
		if (newMode === 'chase') {
			this.targetOrbitPitch = FIXED_CHASE_PITCH;
			this.currentOrbitPitch = FIXED_CHASE_PITCH;
		}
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
		this.yawOffset = normalizeAngle(this.yawOffset + delta);
	}

	resetOrbit(): void {
		this.yawOffset = 0;
	}

	getYawOffset(): number {
		return this.yawOffset;
	}

	/**
	 * Reacts directly to normalized pointer screen coordinates:
	 * normX in [-1, +1]: mouse left/right -> revolves camera horizontally around ship pivot.
	 * In chase mode: pitch is locked to FIXED_CHASE_PITCH (~22°) so looking ahead/behind orbits purely horizontally.
	 */
	setPointerScreenPosition(normX: number, normY: number): void {
		this.pointerOffsetYaw = normX === 0 ? 0 : -normX * Math.PI;

		if (this.mode === 'chase') {
			this.targetOrbitPitch = FIXED_CHASE_PITCH;
		} else {
			// Map normalized Y [-1, 1] to clamped pitch [MIN_PITCH, MAX_PITCH]
			const t = Math.max(0, Math.min(1, (normY + 1.0) * 0.5));
			this.targetOrbitPitch = MIN_PITCH + t * (MAX_PITCH - MIN_PITCH);
		}
	}

	getPointerOffsetYaw(): number {
		return this.pointerOffsetYaw;
	}

	setTargetOrbitYaw(yaw: number): void {
		this.targetOrbitYaw = normalizeAngle(yaw);
	}

	getTargetOrbitYaw(): number {
		return this.targetOrbitYaw;
	}

	getTargetOrbitPitch(): number {
		return this.targetOrbitPitch;
	}

	getCurrentOrbitYaw(): number {
		return this.currentOrbitYaw;
	}

	getCurrentOrbitPitch(): number {
		return this.currentOrbitPitch;
	}

	snapOrbit(): void {
		this.currentOrbitYaw = this.targetOrbitYaw;
		this.currentOrbitPitch = this.targetOrbitPitch;
	}

	/**
	 * Computes the relative 3D offset from the ship's pivot center in spherical coordinates.
	 */
	getSphericalOffset(): { x: number; y: number; z: number } {
		const r = this.currentDistance;
		const cosPitch = Math.cos(this.currentOrbitPitch);
		const sinPitch = Math.sin(this.currentOrbitPitch);
		const sinYaw = Math.sin(this.currentOrbitYaw);
		const cosYaw = Math.cos(this.currentOrbitYaw);

		return {
			x: r * cosPitch * sinYaw,
			y: r * sinPitch,
			z: r * cosPitch * cosYaw
		};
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

		// Smooth spherical orbit interpolation
		const orbitFactor = Math.min(1.0, dt * this.orbitSpeed);
		this.currentOrbitYaw = interpolateAngle(
			this.currentOrbitYaw,
			this.targetOrbitYaw,
			orbitFactor
		);
		this.currentOrbitPitch += (this.targetOrbitPitch - this.currentOrbitPitch) * orbitFactor;
	}

	private applyPreset(preset: CameraPreset): void {
		this.targetDistance = preset.distance;
		this.targetHeight = preset.height;
		this.targetFov = preset.fov;
	}
}
