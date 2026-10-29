import { describe, it, expect } from 'vitest';
import { BowSpray } from './BowSpray';

describe('BowSpray', () => {
	it('creates bow spray mesh with foam material', () => {
		const spray = new BowSpray();
		expect(spray.group).toBeDefined();
		expect(spray.group.children.length).toBeGreaterThan(0);
	});

	it('scales foam spray with vessel speed', () => {
		const spray = new BowSpray();
		spray.update(0, 0);
		expect(spray.group.visible).toBe(false);

		spray.update(20, 1.0);
		expect(spray.group.visible).toBe(true);
		expect(spray.group.scale.x).toBeGreaterThan(0.5);
	});

	it('disposes cleanly', () => {
		const spray = new BowSpray();
		expect(() => spray.dispose()).not.toThrow();
	});
});
