import { describe, expect, it } from 'vitest';
import { SnapshotBuffer } from './snapshot_buffer';

describe('SnapshotBuffer', () => {
	it('interpolates ship position and heading between snapshots', () => {
		const buffer = new SnapshotBuffer({ renderDelayMs: 100 });

		const snap1 = {
			tick: 1,
			timeMs: 1000,
			ships: [
				{ id: 10, x: 0, z: 0, heading: 0, speed: 10 },
				{ id: 20, x: 100, z: 50, heading: 1.0, speed: 0 }
			]
		};

		const snap2 = {
			tick: 2,
			timeMs: 1050,
			ships: [
				{ id: 10, x: 10, z: 0, heading: 0.2, speed: 10 },
				{ id: 20, x: 100, z: 50, heading: 1.0, speed: 0 }
			]
		};

		buffer.push(snap1);
		buffer.push(snap2);

		// At time 1025 (halfway between 1000 and 1050):
		const sampled = buffer.sample(1025);
		expect(sampled).not.toBeNull();
		const ship10 = sampled?.ships.find((s) => s.id === 10);
		expect(ship10?.x).toBeCloseTo(5);
		expect(ship10?.z).toBeCloseTo(0);
		expect(ship10?.heading).toBeCloseTo(0.1);
	});

	it('rejects stale or out-of-order snapshots', () => {
		const buffer = new SnapshotBuffer();
		buffer.push({ tick: 10, timeMs: 1500, ships: [] });
		const addedStale = buffer.push({ tick: 9, timeMs: 1450, ships: [] });
		expect(addedStale).toBe(false);
	});

	it('snaps instead of interpolating across teleport / large position jumps', () => {
		const buffer = new SnapshotBuffer({ snapDistanceThreshold: 50 });

		const snap1 = {
			tick: 1,
			timeMs: 1000,
			ships: [{ id: 1, x: 0, z: 0, heading: 0, speed: 0 }]
		};
		// Sudden respawn across the map (jump of 500 units)
		const snap2 = {
			tick: 2,
			timeMs: 1050,
			ships: [{ id: 1, x: 500, z: 500, heading: 0, speed: 0 }]
		};

		buffer.push(snap1);
		buffer.push(snap2);

		// Halfway through, it should snap directly to the destination pose instead of gliding across the ocean
		const sampled = buffer.sample(1025);
		const ship = sampled?.ships.find((s) => s.id === 1);
		expect(ship?.x).toBe(500);
		expect(ship?.z).toBe(500);
	});
});
