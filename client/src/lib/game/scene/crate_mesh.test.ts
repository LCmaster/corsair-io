import { describe, it, expect } from 'vitest';
import { createWoodenCrateMesh, createGoldenCrateMesh } from './CrateMesh';

describe('CrateMesh Visual Generators', () => {
	it('creates a stylized wooden crate mesh with child components', () => {
		const mesh = createWoodenCrateMesh();
		expect(mesh).toBeDefined();
		expect(mesh.children.length).toBeGreaterThanOrEqual(3); // body, iron straps, eyelet ring
	});

	it('creates an ornate royal golden crate mesh with gilded lid and padlock', () => {
		const mesh = createGoldenCrateMesh();
		expect(mesh).toBeDefined();
		expect(mesh.children.length).toBeGreaterThanOrEqual(4); // base, arched lid, gold straps, lock, ring
	});
});

