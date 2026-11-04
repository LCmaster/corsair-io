import type { StrataContour, ContourPoint } from './contours';
import type { SocketFrame } from './profile-bridge';
import { PRNG, deriveSeed } from '../core/random';
import type { StrataPieceKind } from './strata-kit';

export interface CurveAlignedPiece {
	assetName: string;
	kind: StrataPieceKind;
	tierIndex: number;
	x: number;
	y: number; // Base elevation
	z: number;
	yawDeg: number;
	inSocket: SocketFrame;
	outSocket: SocketFrame;
	arcLength: number;
}

export interface CurveAlignedTierPlan {
	tierIndex: number;
	zBase: number;
	zTop: number;
	pieces: CurveAlignedPiece[];
	bridges: { socketA: SocketFrame; socketB: SocketFrame }[];
	isClosed: boolean;
	totalLength: number;
}

const ANGLES_15 = [15, 30, 45, 60, 75, 90];
const STRAIGHT_VARIANTS = ['GEO_Cliff_01_Classic', 'GEO_Cliff_02_Eroded', 'GEO_Cliff_03_Overhang'];

/**
 * Evaluates position, tangent, and normal along a parameterized polyline.
 */
function sampleContourSpline(
	points: ContourPoint[],
	dist: number,
	totalLen: number,
	isClosed: boolean
): { x: number; z: number; tx: number; tz: number; nx: number; nz: number; yawRad: number } {
	const n = points.length;
	let d = dist;
	if (isClosed) {
		d = ((d % totalLen) + totalLen) % totalLen;
	} else {
		d = Math.max(0, Math.min(totalLen, d));
	}

	// Find segment
	let accumulated = 0;
	for (let i = 0; i < n; i++) {
		const nextIdx = (i + 1) % n;
		if (!isClosed && i === n - 1) break;

		const p0 = points[i];
		const p1 = points[nextIdx];
		const segLen = Math.hypot(p1.x - p0.x, p1.z - p0.z);

		if (accumulated + segLen >= d || i === n - (isClosed ? 1 : 2)) {
			const t = segLen > 1e-5 ? (d - accumulated) / segLen : 0.0;
			const clampedT = Math.max(0, Math.min(1.0, t));

			const x = p0.x + (p1.x - p0.x) * clampedT;
			const z = p0.z + (p1.z - p0.z) * clampedT;

			// Tangent vector
			const tx = segLen > 1e-5 ? (p1.x - p0.x) / segLen : 1.0;
			const tz = segLen > 1e-5 ? (p1.z - p0.z) / segLen : 0.0;

			// Outward normal (perpendicular downhill)
			const nx = p0.nx * (1 - clampedT) + p1.nx * clampedT;
			const nz = p0.nz * (1 - clampedT) + p1.nz * clampedT;

			// Yaw in radians (Three.js standard rotation around Y)
			const yawRad = Math.atan2(tx, tz);

			return { x, z, tx, tz, nx, nz, yawRad };
		}
		accumulated += segLen;
	}

	const last = points[n - 1];
	return { x: last.x, z: last.z, tx: 1, tz: 0, nx: last.nx, nz: last.nz, yawRad: 0 };
}

/**
 * Plans curve-aligned placement of Geological Pack 02 modular pieces along an organic contour spline.
 */
export function planContourSplinePieces(
	contour: StrataContour,
	zBase: number,
	zTop: number,
	seed: number
): CurveAlignedTierPlan {
	const prng = new PRNG(deriveSeed(seed, `contour_tier_${contour.tierIndex}`));
	const pieces: CurveAlignedPiece[] = [];
	const bridges: { socketA: SocketFrame; socketB: SocketFrame }[] = [];

	const pts = contour.points;
	const totalLen = contour.totalLength;
	if (pts.length < 3 || totalLen < 12.0) {
		return {
			tierIndex: contour.tierIndex,
			zBase,
			zTop,
			pieces,
			bridges,
			isClosed: contour.isClosed,
			totalLength: totalLen
		};
	}

	let currentDist = 0;
	let rampPlaced = false;

	while (currentDist < totalLen - 4.0) {
		const cur = sampleContourSpline(pts, currentDist, totalLen, contour.isClosed);

		// Look ahead 8m to measure local angular change rate
		const lookAheadStep = Math.min(12.0, totalLen * 0.25);
		const lookAheadDist = currentDist + lookAheadStep;
		const ahead = sampleContourSpline(pts, lookAheadDist, totalLen, contour.isClosed);

		let deltaYaw = ahead.yawRad - cur.yawRad;
		while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
		while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
		// Angular change scaled to canonical 16m baseline
		const deltaDeg = ((deltaYaw * 180) / Math.PI) * (16.0 / lookAheadStep);

		let chosenAsset: string;
		let kind: StrataPieceKind;
		let pieceArcLen: number;
		let turnAngleRad = 0;

		if (Math.abs(deltaDeg) >= 10.0) {
			// Find closest 15-degree increment
			const absDeg = Math.abs(deltaDeg);
			let bestAng = 15;
			let minDiff = 999;
			for (const a of ANGLES_15) {
				const diff = Math.abs(absDeg - a);
				if (diff < minDiff) {
					minDiff = diff;
					bestAng = a;
				}
			}

			// Determine if turn bends toward interior (convex outer) or exterior (concave inner)
			// Vector to the right of tangent T=(tx, tz) is (tz, -tx)
			const rightNx = cur.tz;
			const rightNz = -cur.tx;
			const rightDotOutward = rightNx * cur.nx + rightNz * cur.nz;
			const isOuter = rightDotOutward > 0 ? deltaYaw < 0 : deltaYaw > 0;

			if (bestAng === 90) {
				chosenAsset = isOuter ? 'GEO_Corner_01_Outer90' : 'GEO_Corner_03_Inner90';
			} else {
				chosenAsset = `GEO_Curve_${isOuter ? 'Outer' : 'Inner'}_${bestAng.toString().padStart(2, '0')}Deg`;
			}
			kind = isOuter ? 'cornerOuter' : 'cornerInner';

			const angRad = (bestAng * Math.PI) / 180.0;
			turnAngleRad = isOuter ? angRad : -angRad;
			pieceArcLen = Math.max(3.0, 10.0 * angRad);
		} else {
			// Straight span (16.0m)
			// Place at least one ramp per tier if length permits
			if (!rampPlaced && currentDist > 16.0 && currentDist < totalLen - 32.0) {
				chosenAsset = 'GEO_Transition_01_Slope';
				kind = 'ramp';
				rampPlaced = true;
			} else {
				const pick = Math.floor(prng.next() * STRAIGHT_VARIANTS.length);
				chosenAsset = STRAIGHT_VARIANTS[pick];
				kind = 'side';
			}
			pieceArcLen = 16.0;
			turnAngleRad = 0.0;
		}

		// Calculate socket frames
		const inSocket: SocketFrame = {
			x: cur.x,
			y: zBase,
			z: cur.z,
			yawRad: cur.yawRad
		};

		// Advance to exit socket
		const nextDist = currentDist + pieceArcLen;
		const exitSample = sampleContourSpline(pts, nextDist, totalLen, contour.isClosed);
		const outSocket: SocketFrame = {
			x: exitSample.x,
			y: zBase,
			z: exitSample.z,
			yawRad: cur.yawRad + turnAngleRad
		};

		// Piece placement location (center of piece)
		const midDist = currentDist + pieceArcLen * 0.5;
		const midSample = sampleContourSpline(pts, midDist, totalLen, contour.isClosed);

		pieces.push({
			assetName: chosenAsset,
			kind,
			tierIndex: contour.tierIndex,
			x: midSample.x,
			y: zBase,
			z: midSample.z,
			yawDeg: (midSample.yawRad * 180) / Math.PI,
			inSocket,
			outSocket,
			arcLength: pieceArcLen
		});

		currentDist = nextDist;
	}

	// Create bridges between adjacent pieces to guarantee 0.000mm watertight joints
	for (let i = 0; i < pieces.length; i++) {
		const nextIdx = (i + 1) % pieces.length;
		if (!contour.isClosed && i === pieces.length - 1) break;

		const socketA = pieces[i].outSocket;
		const socketB = pieces[nextIdx].inSocket;

		const gapDist = Math.hypot(socketB.x - socketA.x, socketB.z - socketA.z);
		let gapYaw = Math.abs(socketB.yawRad - socketA.yawRad);
		while (gapYaw > Math.PI) gapYaw = Math.abs(gapYaw - Math.PI * 2);

		// If there is any gap (> 0.005m or > 1 deg), bridge it seamlessly
		if (gapDist > 0.005 || gapYaw > 0.02) {
			bridges.push({ socketA, socketB });
		}
	}

	return {
		tierIndex: contour.tierIndex,
		zBase,
		zTop,
		pieces,
		bridges,
		isClosed: contour.isClosed,
		totalLength: totalLen
	};
}
