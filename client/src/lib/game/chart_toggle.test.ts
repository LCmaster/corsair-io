import { describe, expect, it } from 'vitest';
import { ChartToggle } from './chart_toggle';
import { InputController } from './input';

describe('ChartToggle (M key)', () => {
	it('starts closed and toggles on KeyM presses', () => {
		const chart = new ChartToggle();
		expect(chart.isOpen).toBe(false);
		expect(chart.handleKeyDown('KeyM', false)).toBe(true);
		expect(chart.isOpen).toBe(true);
		expect(chart.handleKeyDown('KeyM', false)).toBe(true);
		expect(chart.isOpen).toBe(false);
	});

	it('ignores auto-repeat so holding M does not flicker', () => {
		const chart = new ChartToggle();
		chart.handleKeyDown('KeyM', false);
		expect(chart.handleKeyDown('KeyM', true)).toBe(false);
		expect(chart.isOpen).toBe(true);
	});

	it('ignores other keys', () => {
		const chart = new ChartToggle();
		expect(chart.handleKeyDown('KeyW', false)).toBe(false);
		expect(chart.isOpen).toBe(false);
	});

	it('closes on reset (window blur)', () => {
		const chart = new ChartToggle();
		chart.handleKeyDown('KeyM', false);
		chart.reset();
		expect(chart.isOpen).toBe(false);
	});
});

describe('KeyM does not affect ship controls', () => {
	it('leaves throttle, rudder and flags untouched', () => {
		const input = new InputController();
		input.handleKeyDown('KeyW');
		const before = JSON.stringify(input.sampleCommand({ aimYaw: 0, aimPitchDist: 0 }));
		input.handleKeyDown('KeyM');
		input.handleKeyUp('KeyM');
		const after = JSON.stringify(input.sampleCommand({ aimYaw: 0, aimPitchDist: 0 }));
		// sequence number advances per sample; compare everything else
		const strip = (s: string) => {
			const o = JSON.parse(s);
			delete o.seq;
			return JSON.stringify(o);
		};
		expect(strip(after)).toBe(strip(before));
	});
});
