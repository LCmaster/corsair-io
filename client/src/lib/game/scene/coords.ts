import { normalizeAngle } from '../math';

export interface ScenePos {
	x: number;
	z: number;
}

export interface WorldPos {
	x: number;
	z: number;
}

/**
 * Maps canonical server/2D world coordinates [0, worldSize]^2 (origin SW, +X East, +Z North)
 * into Three.js right-handed scene coordinates (+X East/Right, +Y Up, -Z North/Forward).
 */
export function worldToScene(x: number, z: number): ScenePos {
	return {
		x,
		z: -z
	};
}

/**
 * Maps Three.js right-handed scene coordinates back to canonical server/2D world coordinates.
 */
export function sceneToWorld(x: number, z: number): WorldPos {
	return {
		x,
		z: -z
	};
}

/**
 * Converts canonical ship heading (0 = North, +pi/2 = East, -pi/2 = West)
 * to Three.js Object3D rotation around the +Y axis.
 *
 * In Three.js, with default forward vector along -Z:
 * - heading 0 (North) -> rotation.y = 0 (pointing -Z)
 * - heading +pi/2 (East/Starboard) -> rotation.y = -pi/2 (pointing +X / Screen Right)
 * - heading -pi/2 (West/Port) -> rotation.y = +pi/2 (pointing -X / Screen Left)
 */
export function headingToSceneYaw(heading: number): number {
	const a = normalizeAngle(-heading);
	return a === 0 ? 0 : a;
}

/**
 * Converts Three.js Object3D rotation around +Y axis back to canonical ship heading.
 */
export function sceneYawToHeading(sceneYaw: number): number {
	const a = normalizeAngle(-sceneYaw);
	return a === 0 ? 0 : a;
}
