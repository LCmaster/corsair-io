import { describe, expect, it } from 'vitest';
import { ShipBillboard } from './ShipBillboard';

describe('Floating 3D Ship Billboard System', () => {
	it('creates and updates ship billboard sprite with name and health', () => {
		const billboard = new ShipBillboard();
		expect(billboard.sprite).toBeDefined();

		billboard.update('Captain Blackbeard', 150, 200, 2);
		expect(billboard.sprite.position.y).toBe(13.5);

		expect(() => billboard.dispose()).not.toThrow();
	});
});

