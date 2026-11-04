import type { StrataContour, ContourPoint } from './contours';
import type { SocketFrame } from './profile-bridge';
import { PRNG, deriveSeed } from '../core/random';
import type { StrataPieceKind } from './strata-kit';

export interface CurveAlignedPiece {
	assetName: string;
	kind: StrataPieceKind;
	tierIndex: number;
	px: number;
	py: number; // Base elevation
	pz: number;
	tx: number; // Tangent vector (piece local +X)
	tz: number;
	nx: number; // Outward normal vector (piece local -Y)
	nz: number;
	inSocket: SocketFrame;
	outSocket: SocketFrame;
	arcLength: number;
	/** Points just inside the crown of the piece, ordered along travel; used for the plateau cap. */
	rimSamples: [number, number][];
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

/** Centerline radius of every GEO_Curve_* piece (matches the Blender generator). */
const CURVE_RADIUS = 10.0;
const STRAIGHT_LEN = 16.0;
/** How far inside the contour line the cap rim samples are placed (under the grass crown). */
const RIM_INSET = 1.5;
const RIM_SAMPLES_PER_CURVE = 4;

/** Heading error weight (meters per radian) when scoring candidates. */
const HEADING_WEIGHT = 12.0;
const CURVE_PENALTY = 0.5;
const FLIP_PENALTY = 1.5;

interface Frame {
	x: number;
	z: number;
	tx: number;
	tz: number;
}

/** Outward normal of a travel frame: the right-hand side of the tangent. */
function normalOf(f: Frame): [number, number] {
	return [f.tz, -f.tx];
}

/** Point offset by (along, inward) in the frame's local axes. Inward is the left of travel. */
function localToWorld(f: Frame, along: number, inward: number): [number, number] {
	return [f.x + along * f.tx - inward * f.tz, f.z + along * f.tz + inward * f.tx];
}

function advanceStraight(f: Frame): Frame {
	return { x: f.x + STRAIGHT_LEN * f.tx, z: f.z + STRAIGHT_LEN * f.tz, tx: f.tx, tz: f.tz };
}

/** Exit frame of a GEO_Curve piece: outer curves turn left (inward), inner curves turn right. */
function advanceCurve(f: Frame, deg: number, outer: boolean): Frame {
	const th = (deg * Math.PI) / 180;
	const sign = outer ? 1 : -1;
	const [x, z] = localToWorld(f, CURVE_RADIUS * Math.sin(th), sign * CURVE_RADIUS * (1 - Math.cos(th)));
	const leftX = -f.tz;
	const leftZ = f.tx;
	const c = Math.cos(th);
	const s = sign * Math.sin(th);
	let tx = c * f.tx + s * leftX;
	let tz = c * f.tz + s * leftZ;
	const len = Math.hypot(tx, tz);
	tx /= len;
	tz /= len;
	return { x, z, tx, tz };
}

function toSocket(f: Frame, y: number): SocketFrame {
	const [nx, nz] = normalOf(f);
	return { x: f.x, y, z: f.z, tx: f.tx, tz: f.tz, nx, nz };
}

interface Projection {
	s: number;
	dist: number;
	tx: number;
	tz: number;
}

/** Closest point on the contour polyline within an unwrapped arc-length window [sLo, sHi]. */
function projectInWindow(
	pts: ContourPoint[],
	cum: number[],
	total: number,
	closed: boolean,
	x: number,
	z: number,
	sLo: number,
	sHi: number
): Projection | null {
	const n = pts.length;
	const segCount = closed ? n : n - 1;
	const laps = closed ? 2 : 1;
	let best: Projection | null = null;

	for (let lap = 0; lap < laps; lap++) {
		for (let i = 0; i < segCount; i++) {
			const a = pts[i];
			const b = pts[(i + 1) % n];
			const segLen = cum[i + 1] - cum[i];
			const segStart = lap * total + cum[i];
			if (segStart + segLen < sLo || segStart > sHi || segLen < 1e-6) continue;

			const dx = b.x - a.x;
			const dz = b.z - a.z;
			let t = ((x - a.x) * dx + (z - a.z) * dz) / (segLen * segLen);
			t = Math.max(0, Math.min(1, t));
			const qx = a.x + dx * t;
			const qz = a.z + dz * t;
			const dist = Math.hypot(x - qx, z - qz);
			if (!best || dist < best.dist) {
				best = { s: segStart + t * segLen, dist, tx: dx / segLen, tz: dz / segLen };
			}
		}
	}
	return best;
}

function rimSamplesFor(
	start: Frame,
	kind: 'straight' | { deg: number; outer: boolean }
): [number, number][] {
	const out: [number, number][] = [];
	if (kind === 'straight') {
		for (const t of [0, 0.5, 1]) out.push(localToWorld(start, STRAIGHT_LEN * t, RIM_INSET));
		return out;
	}
	const th = (kind.deg * Math.PI) / 180;
	const sign = kind.outer ? 1 : -1;
	for (let k = 0; k <= RIM_SAMPLES_PER_CURVE; k++) {
		const phi = (k / RIM_SAMPLES_PER_CURVE) * th;
		const [cx, cz] = localToWorld(
			start,
			CURVE_RADIUS * Math.sin(phi),
			sign * CURVE_RADIUS * (1 - Math.cos(phi))
		);
		// Heading at phi: rotate tangent towards left by sign*phi; inward = left of that heading
		const hx = Math.cos(phi) * start.tx + sign * Math.sin(phi) * -start.tz;
		const hz = Math.cos(phi) * start.tz + sign * Math.sin(phi) * start.tx;
		out.push([cx - RIM_INSET * hz, cz + RIM_INSET * hx]);
	}
	return out;
}

/**
 * Plans curve-aligned placement of Geological Pack 02 modular pieces along an organic contour.
 *
 * Pieces are chained by their TRUE geometric exit frames (straight: +16m along the tangent,
 * curves: radius-10 arc), so consecutive pieces always share an identical seam. At every step
 * the candidate whose exit frame lies closest to the contour (and best matches its heading) wins.
 * Only the final closing gap of a loop is bridged procedurally.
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

	const empty: CurveAlignedTierPlan = {
		tierIndex: contour.tierIndex,
		zBase,
		zTop,
		pieces,
		bridges,
		isClosed: contour.isClosed,
		totalLength: contour.totalLength
	};

	let pts = contour.points;
	if (pts.length < 3 || contour.totalLength < 12.0) return empty;

	const isClosed = contour.isClosed;

	// Orient traversal so the outward normal is on the right of travel.
	const segCount0 = isClosed ? pts.length : pts.length - 1;
	let orient = 0;
	for (let i = 0; i < segCount0; i++) {
		const a = pts[i];
		const b = pts[(i + 1) % pts.length];
		const len = Math.hypot(b.x - a.x, b.z - a.z);
		if (len < 1e-6) continue;
		orient += (a.nx * (b.z - a.z) - a.nz * (b.x - a.x)) / len;
	}
	if (orient < 0) pts = [...pts].reverse();

	// Cumulative arc length
	const n = pts.length;
	const segCount = isClosed ? n : n - 1;
	const cum: number[] = [0];
	for (let i = 0; i < segCount; i++) {
		const a = pts[i];
		const b = pts[(i + 1) % n];
		cum.push(cum[i] + Math.hypot(b.x - a.x, b.z - a.z));
	}
	const total = cum[segCount];
	if (total < 12.0) return empty;

	// Start frame
	const p0 = pts[0];
	const p1 = pts[1];
	const l0 = Math.hypot(p1.x - p0.x, p1.z - p0.z) || 1;
	let frame: Frame = { x: p0.x, z: p0.z, tx: (p1.x - p0.x) / l0, tz: (p1.z - p0.z) / l0 };

	let sCur = 0;
	let rampPlaced = false;
	const endS = isClosed ? total - 6.0 : total - 4.0;
	const maxS = isClosed ? total + 2.0 : total + 6.0;

	type Candidate = { kind: 'straight' } | { kind: 'curve'; deg: number; outer: boolean };
	const candidates: Candidate[] = [{ kind: 'straight' }];
	for (const deg of ANGLES_15) {
		candidates.push({ kind: 'curve', deg, outer: true });
		candidates.push({ kind: 'curve', deg, outer: false });
	}

	let guard = 0;
	let lastTurn = 0;
	while (sCur < endS && guard++ < 4000) {
		let bestScore = Infinity;
		let bestCand: Candidate | null = null;
		let bestExit: Frame | null = null;
		let bestS = sCur;

		for (const cand of candidates) {
			const exit =
				cand.kind === 'straight' ? advanceStraight(frame) : advanceCurve(frame, cand.deg, cand.outer);
			const proj = projectInWindow(pts, cum, total, isClosed, exit.x, exit.z, sCur - 2, sCur + 45);
			if (!proj) continue;
			if (proj.s < sCur + 1.0 || proj.s > maxS) continue;

			const dot = Math.max(-1, Math.min(1, exit.tx * proj.tx + exit.tz * proj.tz));
			const headingErr = Math.acos(dot);
			const turn = cand.kind === 'curve' ? (cand.outer ? 1 : -1) : 0;
			// Discourage zig-zagging between left and right bends
			const flipPenalty = turn !== 0 && turn === -lastTurn ? FLIP_PENALTY : 0;
			const score =
				proj.dist +
				headingErr * HEADING_WEIGHT +
				(cand.kind === 'curve' ? CURVE_PENALTY : 0) +
				flipPenalty;
			if (score < bestScore) {
				bestScore = score;
				bestCand = cand;
				bestExit = exit;
				bestS = proj.s;
			}
		}

		if (!bestCand || !bestExit) break;

		const start = frame;
		const [nx, nz] = normalOf(start);
		let assetName: string;
		let kind: StrataPieceKind;
		let arcLength: number;
		let anchor: Frame;
		let rim: [number, number][];

		if (bestCand.kind === 'straight') {
			if (!rampPlaced && sCur > 16.0 && sCur < total - 32.0) {
				assetName = 'GEO_Transition_01_Slope';
				kind = 'ramp';
				rampPlaced = true;
			} else {
				assetName = STRAIGHT_VARIANTS[Math.floor(prng.next() * STRAIGHT_VARIANTS.length)];
				kind = 'side';
			}
			arcLength = STRAIGHT_LEN;
			// Straight pieces have their origin at the center (x in [-8, +8])
			const [cx, cz] = localToWorld(start, STRAIGHT_LEN / 2, 0);
			anchor = { x: cx, z: cz, tx: start.tx, tz: start.tz };
			rim = rimSamplesFor(start, 'straight');
		} else {
			const label = bestCand.outer ? 'Outer' : 'Inner';
			assetName = `GEO_Curve_${label}_${bestCand.deg.toString().padStart(2, '0')}Deg`;
			kind = bestCand.outer ? 'cornerOuter' : 'cornerInner';
			arcLength = CURVE_RADIUS * ((bestCand.deg * Math.PI) / 180);
			// Curve pieces have their origin at the entrance socket (x = 0)
			anchor = start;
			rim = rimSamplesFor(start, { deg: bestCand.deg, outer: bestCand.outer });
		}

		pieces.push({
			assetName,
			kind,
			tierIndex: contour.tierIndex,
			px: anchor.x,
			py: zBase,
			pz: anchor.z,
			tx: start.tx,
			tz: start.tz,
			nx,
			nz,
			inSocket: toSocket(start, zBase),
			outSocket: toSocket(bestExit, zBase),
			arcLength,
			rimSamples: rim
		});

		frame = bestExit;
		sCur = bestS;
		lastTurn = bestCand.kind === 'curve' ? (bestCand.outer ? 1 : -1) : 0;
	}

	// Close the loop (or nothing for open contours) with a single lofted bridge.
	if (isClosed && pieces.length >= 2) {
		const socketA = pieces[pieces.length - 1].outSocket;
		const socketB = pieces[0].inSocket;
		const gap = Math.hypot(socketB.x - socketA.x, socketB.z - socketA.z);
		const dotT = socketA.tx * socketB.tx + socketA.tz * socketB.tz;
		if (gap > 0.05 || dotT < 0.999) bridges.push({ socketA, socketB });
	}

	return empty;
}
