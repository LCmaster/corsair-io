/**
 * 3D Spatialized Web Audio Nautical Sound System.
 * Supports loading and caching authentic 16-bit WAV sound assets from /audio/*.wav
 * with distance attenuation (up to 250m) and stereo panning relative to ship heading,
 * with seamless procedural synthesis fallback.
 */
export class AudioController {
	private ctx: AudioContext | null = null;
	private masterGain: GainNode | null = null;
	private isMuted = false;
	private volume = 0.6;
	private audioBuffers = new Map<string, AudioBuffer>();
	private loadingPromises = new Map<string, Promise<AudioBuffer | null>>();
	private lastCreakTime = 0;

	constructor() {
		// Lazily initialized upon first user interaction to comply with browser autoplay policy
	}

	public ensureContext(): AudioContext | null {
		if (typeof window === 'undefined') return null;
		if (!this.ctx) {
			const AudioCtx =
				window.AudioContext ||
				(window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
			if (!AudioCtx) return null;
			this.ctx = new AudioCtx();
			this.masterGain = this.ctx.createGain();
			this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : this.volume, this.ctx.currentTime);
			this.masterGain.connect(this.ctx.destination);
		}
		if (this.ctx.state === 'suspended') {
			this.ctx.resume().catch(() => {});
		}
		return this.ctx;
	}

	public async preload(soundKeys: string[]): Promise<void> {
		if (typeof window === 'undefined') return;
		for (const key of soundKeys) {
			this.loadBuffer(key).catch(() => {});
		}
	}

	private async loadBuffer(key: string): Promise<AudioBuffer | null> {
		if (this.audioBuffers.has(key)) {
			return this.audioBuffers.get(key)!;
		}
		if (this.loadingPromises.has(key)) {
			return this.loadingPromises.get(key)!;
		}

		const promise = (async () => {
			const ctx = this.ensureContext();
			if (!ctx || typeof fetch === 'undefined') return null;

			try {
				const res = await fetch(`/audio/${key}.wav`);
				if (!res.ok) return null;
				const arrayBuffer = await res.arrayBuffer();
				const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
				this.audioBuffers.set(key, audioBuffer);
				return audioBuffer;
			} catch {
				return null;
			}
		})();

		this.loadingPromises.set(key, promise);
		return promise;
	}

	public setVolume(volume: number): void {
		this.volume = Math.max(0, Math.min(1.0, volume));
		if (this.masterGain && this.ctx && !this.isMuted) {
			this.masterGain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
		}
	}

	public toggleMute(): boolean {
		this.isMuted = !this.isMuted;
		if (this.masterGain && this.ctx) {
			this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : this.volume, this.ctx.currentTime);
		}
		return this.isMuted;
	}

	public isAudioMuted(): boolean {
		return this.isMuted;
	}

	/**
	 * Plays a 2D sound directly at fixed volume (e.g. UI alerts, repair).
	 */
	public play2D(soundKey: string, volumeScale = 1.0): void {
		const ctx = this.ensureContext();
		if (!ctx || !this.masterGain || this.isMuted) return;

		const buffer = this.audioBuffers.get(soundKey);
		if (buffer) {
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			const gain = ctx.createGain();
			gain.gain.setValueAtTime(Math.max(0, Math.min(1.0, volumeScale)), ctx.currentTime);
			source.connect(gain);
			gain.connect(this.masterGain);
			source.start(0);
		} else {
			// Trigger background fetch and procedural fallback
			this.loadBuffer(soundKey);
			this.playProceduralFallback(soundKey, 0, volumeScale);
		}
	}

	/**
	 * Plays a 3D sound spatialized relative to the listener's position and heading.
	 */
	public playSpatial(
		soundKey: string,
		eventX: number,
		eventZ: number,
		listenerX: number,
		listenerZ: number,
		listenerHeading: number,
		maxDistance = 250.0,
		volumeScale = 1.0
	): void {
		const ctx = this.ensureContext();
		if (!ctx || !this.masterGain || this.isMuted) return;

		const dx = eventX - listenerX;
		const dz = eventZ - listenerZ;
		const dist = Math.sqrt(dx * dx + dz * dz);

		if (dist >= maxDistance) return;

		// Distance falloff (smoother exponential decay)
		const distRatio = dist / maxDistance;
		const atten = Math.max(0, Math.pow(1.0 - distRatio, 1.4)) * volumeScale;
		if (atten <= 0.001) return;

		// Stereo panning: calculate relative bearing to event relative to listener heading
		// Heading in game: 0 = North (+Z), pi/2 = East (+X)
		const eventAngle = Math.atan2(dx, dz);
		let relAngle = eventAngle - listenerHeading;
		// Normalize to [-pi, pi]
		while (relAngle > Math.PI) relAngle -= Math.PI * 2;
		while (relAngle < -Math.PI) relAngle += Math.PI * 2;
		const pan = Math.max(-1.0, Math.min(1.0, Math.sin(relAngle)));

		const now = ctx.currentTime;
		const buffer = this.audioBuffers.get(soundKey);

		if (buffer) {
			const source = ctx.createBufferSource();
			source.buffer = buffer;

			const gain = ctx.createGain();
			gain.gain.setValueAtTime(atten, now);

			const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
			if (panner) {
				panner.pan.setValueAtTime(pan, now);
				source.connect(gain);
				gain.connect(panner);
				panner.connect(this.masterGain);
			} else {
				source.connect(gain);
				gain.connect(this.masterGain);
			}

			source.start(0);
		} else {
			this.loadBuffer(soundKey);
			this.playProceduralFallback(soundKey, pan, atten);
		}
	}

	// ---------------- Convenience Sound Triggers ----------------

	public playCannonBlast(
		eventX?: number,
		eventZ?: number,
		listenerX?: number,
		listenerZ?: number,
		listenerHeading?: number
	): void {
		if (
			eventX !== undefined &&
			eventZ !== undefined &&
			listenerX !== undefined &&
			listenerZ !== undefined &&
			listenerHeading !== undefined
		) {
			this.playSpatial(
				'cannon_fire',
				eventX,
				eventZ,
				listenerX,
				listenerZ,
				listenerHeading,
				280.0,
				1.0
			);
		} else {
			this.play2D('cannon_fire', 1.0);
		}
	}

	public playWoodImpact(
		eventX?: number,
		eventZ?: number,
		listenerX?: number,
		listenerZ?: number,
		listenerHeading?: number
	): void {
		if (
			eventX !== undefined &&
			eventZ !== undefined &&
			listenerX !== undefined &&
			listenerZ !== undefined &&
			listenerHeading !== undefined
		) {
			this.playSpatial('hull_hit', eventX, eventZ, listenerX, listenerZ, listenerHeading, 240.0, 1.0);
		} else {
			this.play2D('hull_hit', 1.0);
		}
	}

	public playWaterSplash(
		eventX?: number,
		eventZ?: number,
		listenerX?: number,
		listenerZ?: number,
		listenerHeading?: number
	): void {
		if (
			eventX !== undefined &&
			eventZ !== undefined &&
			listenerX !== undefined &&
			listenerZ !== undefined &&
			listenerHeading !== undefined
		) {
			this.playSpatial(
				'water_splash',
				eventX,
				eventZ,
				listenerX,
				listenerZ,
				listenerHeading,
				200.0,
				0.85
			);
		} else {
			this.play2D('water_splash', 0.85);
		}
	}

	public playShipSink(
		eventX: number,
		eventZ: number,
		listenerX: number,
		listenerZ: number,
		listenerHeading: number
	): void {
		this.playSpatial('ship_sink', eventX, eventZ, listenerX, listenerZ, listenerHeading, 260.0, 1.0);
	}

	public playCreakWarning(): void {
		const now = performance.now();
		// Throttle so creak doesn't play more than once every 3.5s
		if (now - this.lastCreakTime < 3500) return;
		this.lastCreakTime = now;
		this.play2D('creak_warning', 0.85);
	}

	public playRepair(): void {
		this.play2D('repair', 0.95);
	}

	public playGoldChime(): void {
		this.play2D('gold_pickup', 0.9);
	}

	public playDockBell(): void {
		this.play2D('gold_pickup', 0.8);
	}

	// ---------------- Procedural Fallbacks ----------------

	private playProceduralFallback(soundKey: string, pan: number, volume: number): void {
		const ctx = this.ensureContext();
		if (!ctx || !this.masterGain || this.isMuted) return;

		const now = ctx.currentTime;
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();

		if (soundKey === 'cannon_fire') {
			osc.type = 'triangle';
			osc.frequency.setValueAtTime(140, now);
			osc.frequency.exponentialRampToValueAtTime(30, now + 0.4);
			gain.gain.setValueAtTime(0.8 * volume, now);
			gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
		} else if (soundKey === 'hull_hit') {
			osc.type = 'sawtooth';
			osc.frequency.setValueAtTime(220, now);
			osc.frequency.exponentialRampToValueAtTime(40, now + 0.15);
			gain.gain.setValueAtTime(0.6 * volume, now);
			gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
		} else {
			osc.type = 'sine';
			osc.frequency.setValueAtTime(440, now);
			gain.gain.setValueAtTime(0.3 * volume, now);
			gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
		}

		osc.connect(gain);
		const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
		if (panner) {
			panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);
			gain.connect(panner);
			panner.connect(this.masterGain);
		} else {
			gain.connect(this.masterGain);
		}

		osc.start(now);
		osc.stop(now + 0.55);
	}
}

export const soundEngine = new AudioController();
