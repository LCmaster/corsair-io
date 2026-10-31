import { describe, it, expect } from 'vitest';
import { AudioController } from './AudioController';

describe('AudioController', () => {
	it('instantiates safely without DOM or Web Audio throwing in headless/Node environment', () => {
		const audio = new AudioController();
		expect(audio).toBeDefined();

		// Calling methods in Node (where AudioContext is undefined) must safely no-op
		expect(() => audio.playCannonBlast(0)).not.toThrow();
		expect(() => audio.playWoodImpact()).not.toThrow();
		expect(() => audio.playWaterSplash()).not.toThrow();
		expect(() => audio.playGoldChime()).not.toThrow();
		expect(() => audio.playDockBell()).not.toThrow();
	});

	it('manages mute and volume settings', () => {
		const audio = new AudioController();
		expect(audio.toggleMute()).toBe(true);
		expect(audio.toggleMute()).toBe(false);

		expect(() => audio.setVolume(0.8)).not.toThrow();
		expect(() => audio.setVolume(2.0)).not.toThrow(); // clamped to 1.0
	});
});
