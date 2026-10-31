/**
 * Headless Web Audio Nautical Sound Synthesizer.
 * Generates procedural authentic 18th-century sound effects entirely via
 * the Web Audio API without needing external MP3/WAV assets.
 */
export class AudioController {
	private ctx: AudioContext | null = null;
	private masterGain: GainNode | null = null;
	private isMuted = false;
	private volume = 0.5;

	constructor() {
		// Lazily initialized upon first user interaction to comply with browser autoplay policy
	}

	private ensureContext(): AudioContext | null {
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

	/**
	 * Thunderous black powder cannon broadside blast.
	 */
	public playCannonBlast(pan = 0): void {
		const ctx = this.ensureContext();
		if (!ctx || !this.masterGain || this.isMuted) return;

		const now = ctx.currentTime;

		// 1. Low-frequency boom (pitch-drop sine oscillator)
		const osc = ctx.createOscillator();
		const oscGain = ctx.createGain();

		osc.type = 'triangle';
		osc.frequency.setValueAtTime(140, now);
		osc.frequency.exponentialRampToValueAtTime(30, now + 0.4);

		oscGain.gain.setValueAtTime(0.8, now);
		oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

		osc.connect(oscGain);

		// 2. Black powder noise crack
		const bufferSize = Math.floor(ctx.sampleRate * 0.4);
		const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
		const data = noiseBuffer.getChannelData(0);
		for (let i = 0; i < bufferSize; i++) {
			data[i] = Math.random() * 2 - 1;
		}

		const noise = ctx.createBufferSource();
		noise.buffer = noiseBuffer;

		const filter = ctx.createBiquadFilter();
		filter.type = 'lowpass';
		filter.frequency.setValueAtTime(600, now);
		filter.frequency.exponentialRampToValueAtTime(80, now + 0.35);

		const noiseGain = ctx.createGain();
		noiseGain.gain.setValueAtTime(0.9, now);
		noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

		noise.connect(filter);
		filter.connect(noiseGain);

		// Pan & Master
		const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
		if (panner) {
			panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);
			oscGain.connect(panner);
			noiseGain.connect(panner);
			panner.connect(this.masterGain);
		} else {
			oscGain.connect(this.masterGain);
			noiseGain.connect(this.masterGain);
		}

		osc.start(now);
		osc.stop(now + 0.55);
		noise.start(now);
		noise.stop(now + 0.45);
	}

	/**
	 * Cannonball striking thick oak ship timber.
	 */
	public playWoodImpact(): void {
		const ctx = this.ensureContext();
		if (!ctx || !this.masterGain || this.isMuted) return;

		const now = ctx.currentTime;
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();

		osc.type = 'sawtooth';
		osc.frequency.setValueAtTime(220, now);
		osc.frequency.exponentialRampToValueAtTime(40, now + 0.15);

		gain.gain.setValueAtTime(0.6, now);
		gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

		osc.connect(gain);
		gain.connect(this.masterGain);

		osc.start(now);
		osc.stop(now + 0.22);
	}

	/**
	 * Water cannonball plunge / salvage splash.
	 */
	public playWaterSplash(): void {
		const ctx = this.ensureContext();
		if (!ctx || !this.masterGain || this.isMuted) return;

		const now = ctx.currentTime;
		const bufferSize = Math.floor(ctx.sampleRate * 0.35);
		const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
		const data = noiseBuffer.getChannelData(0);
		for (let i = 0; i < bufferSize; i++) {
			data[i] = Math.random() * 2 - 1;
		}

		const noise = ctx.createBufferSource();
		noise.buffer = noiseBuffer;

		const filter = ctx.createBiquadFilter();
		filter.type = 'bandpass';
		filter.frequency.setValueAtTime(450, now);
		filter.Q.setValueAtTime(2.0, now);

		const gain = ctx.createGain();
		gain.gain.setValueAtTime(0.5, now);
		gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

		noise.connect(filter);
		filter.connect(gain);
		gain.connect(this.masterGain);

		noise.start(now);
		noise.stop(now + 0.37);
	}

	/**
	 * Golden doubloon salvage / cargo grapple chime.
	 */
	public playGoldChime(): void {
		const ctx = this.ensureContext();
		if (!ctx || !this.masterGain || this.isMuted) return;

		const now = ctx.currentTime;
		const freqs = [1046.5, 1318.5, 1567.98]; // C6, E6, G6 harmonic chord

		freqs.forEach((freq, idx) => {
			if (!ctx || !this.masterGain) return;
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();

			osc.type = 'sine';
			osc.frequency.setValueAtTime(freq, now + idx * 0.04);

			gain.gain.setValueAtTime(0.25, now + idx * 0.04);
			gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.04 + 0.45);

			osc.connect(gain);
			gain.connect(this.masterGain);

			osc.start(now + idx * 0.04);
			osc.stop(now + idx * 0.04 + 0.5);
		});
	}

	/**
	 * Port harbor bell on dropping anchor / docking.
	 */
	public playDockBell(): void {
		const ctx = this.ensureContext();
		if (!ctx || !this.masterGain || this.isMuted) return;

		const now = ctx.currentTime;
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();

		osc.type = 'sine';
		osc.frequency.setValueAtTime(880, now); // A5

		gain.gain.setValueAtTime(0.35, now);
		gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);

		osc.connect(gain);
		gain.connect(this.masterGain);

		osc.start(now);
		osc.stop(now + 1.25);
	}
}

export const soundEngine = new AudioController();
