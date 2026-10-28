import { describe, expect, it } from 'vitest';
import {
	worldToRadar,
	worldBorderPoints,
	circleIntersectsRadar,
	worldToChart,
	headingToDegrees
} from './minimap_math';

const SIZE = 136;
const HALF = SIZE / 2;
const RANGE = 500;

describe('worldToRadar (north-up)', () => {
	const self = { x: 4000, z: 4000 };

	it('maps the player position to the radar centre', () => {
		const p = worldToRadar(4000, 4000, self, RANGE, SIZE);
		expect(p.rx).toBeCloseTo(HALF);
		expect(p.rz).toBeCloseTo(HALF);
		expect(p.inBounds).toBe(true);
	});

	it('puts +z (north) up and +x (east) right, independent of heading', () => {
		const north = worldToRadar(4000, 4250, self, RANGE, SIZE);
		expect(north.rx).toBeCloseTo(HALF);
		expect(north.rz).toBeLessThan(HALF);

		const east = worldToRadar(4250, 4000, self, RANGE, SIZE);
		expect(east.rx).toBeGreaterThan(HALF);
		expect(east.rz).toBeCloseTo(HALF);
	});

	it('scales so that the detection range reaches the radar edge', () => {
		const edge = worldToRadar(4000 + RANGE, 4000, self, RANGE, SIZE);
		expect(edge.rx).toBeCloseTo(SIZE);
	});

	it('flags points beyond the inner circle as out of bounds', () => {
		expect(worldToRadar(4000 + RANGE * 0.5, 4000, self, RANGE, SIZE).inBounds).toBe(true);
		expect(worldToRadar(4000 + RANGE * 1.5, 4000, self, RANGE, SIZE).inBounds).toBe(false);
	});
});

describe('worldBorderPoints', () => {
	it('returns the four world corners in radar space', () => {
		const pts = worldBorderPoints(8000, { x: 0, z: 0 }, RANGE, SIZE);
		expect(pts).toHaveLength(4);
		// SW corner is at the player (0,0) -> centre
		expect(pts[0].rx).toBeCloseTo(HALF);
		expect(pts[0].rz).toBeCloseTo(HALF);
		// SE corner is east of the player
		expect(pts[1].rx).toBeGreaterThan(HALF);
		// NW corner is north of the player (up)
		expect(pts[3].rz).toBeLessThan(HALF);
	});
});

describe('circleIntersectsRadar', () => {
	it('detects islands partially inside the radar disc', () => {
		// centre well outside radar, radius reaching in
		expect(circleIntersectsRadar(HALF + HALF + 10, HALF, 20, HALF)).toBe(true);
		expect(circleIntersectsRadar(HALF + HALF + 100, HALF, 20, HALF)).toBe(false);
	});
});

describe('worldToChart', () => {
	it('maps the SW corner to bottom-left and NE corner to top-right (north-up)', () => {
		const sw = worldToChart(0, 0, 8000, 400);
		expect(sw.x).toBeCloseTo(0);
		expect(sw.y).toBeCloseTo(400);
		const ne = worldToChart(8000, 8000, 8000, 400);
		expect(ne.x).toBeCloseTo(400);
		expect(ne.y).toBeCloseTo(0);
	});
});

describe('headingToDegrees', () => {
	it('normalises radians into [0, 360)', () => {
		expect(headingToDegrees(0)).toBe(0);
		expect(headingToDegrees(Math.PI / 2)).toBeCloseTo(90);
		expect(headingToDegrees(-Math.PI / 2)).toBeCloseTo(270);
	});
});
