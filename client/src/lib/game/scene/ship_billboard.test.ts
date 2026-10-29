import { describe, expect, it } from 'vitest';
import { ShipBillboard } from './ShipBillboard';

describe('Floating 3D Ship Billboard System', () => {
	it('creates and updates health bar billboard above masthead without text', () => {
		const billboard = new ShipBillboard();
		expect(billboard.sprite).toBeDefined();

		billboard.update('Captain Blackbeard', 150, 200, 2);
		expect(billboard.sprite.position.y).toBe(21.5);
		expect(billboard.sprite.scale.x).toBe(10);

		expect(() => billboard.dispose()).not.toThrow();
	});
});
