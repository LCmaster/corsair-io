import { PRNG } from '../core/random';

/**
 * Deterministic 2D Simplex Noise implementation based on Stefan Gustavson's algorithm.
 * Generates continuous smooth gradient noise in [-1, 1].
 */
export class SimplexNoise2D {
	private perm: Uint8Array;
	private permMod12: Uint8Array;

	private static readonly F2 = 0.5 * (Math.sqrt(3.0) - 1.0);
	private static readonly G2 = (3.0 - Math.sqrt(3.0)) / 6.0;

	private static readonly GRAD3 = new Float32Array([
		1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0,
		1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1,
		0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1
	]);

	constructor(seed: number) {
		const prng = new PRNG(seed);
		const p = new Uint8Array(256);
		for (let i = 0; i < 256; i++) {
			p[i] = i;
		}
		// Fisher-Yates shuffle
		for (let i = 255; i > 0; i--) {
			const j = prng.nextInt(0, i);
			const temp = p[i];
			p[i] = p[j];
			p[j] = temp;
		}

		this.perm = new Uint8Array(512);
		this.permMod12 = new Uint8Array(512);
		for (let i = 0; i < 512; i++) {
			this.perm[i] = p[i & 255];
			this.permMod12[i] = this.perm[i] % 12;
		}
	}

	/**
	 * Evaluates 2D simplex noise at (xin, yin).
	 * Returns a float in [-1, 1].
	 */
	public noise2D(xin: number, yin: number): number {
		// Skew input space to determine simplex cell
		const s = (xin + yin) * SimplexNoise2D.F2;
		const i = Math.floor(xin + s);
		const j = Math.floor(yin + s);

		const t = (i + j) * SimplexNoise2D.G2;
		const X0 = i - t; // Unskew cell origin to (x, y) space
		const Y0 = j - t;
		const x0 = xin - X0; // The x, y distances from cell origin
		const y0 = yin - Y0;

		// Determine which simplex we are in (upper or lower triangle)
		let i1 = 0;
		let j1 = 0;
		if (x0 > y0) {
			i1 = 1;
			j1 = 0;
		} else {
			i1 = 0;
			j1 = 1;
		}

		const x1 = x0 - i1 + SimplexNoise2D.G2;
		const y1 = y0 - j1 + SimplexNoise2D.G2;
		const x2 = x0 - 1.0 + 2.0 * SimplexNoise2D.G2;
		const y2 = y0 - 1.0 + 2.0 * SimplexNoise2D.G2;

		// Wrap indices
		const ii = i & 255;
		const jj = j & 255;

		// Calculate the contribution from the three corners
		let t0 = 0.5 - x0 * x0 - y0 * y0;
		let n0 = 0;
		if (t0 > 0) {
			t0 *= t0;
			const gi0 = this.permMod12[ii + this.perm[jj]] * 3;
			n0 = t0 * t0 * (SimplexNoise2D.GRAD3[gi0] * x0 + SimplexNoise2D.GRAD3[gi0 + 1] * y0);
		}

		let t1 = 0.5 - x1 * x1 - y1 * y1;
		let n1 = 0;
		if (t1 > 0) {
			t1 *= t1;
			const gi1 = this.permMod12[ii + i1 + this.perm[jj + j1]] * 3;
			n1 = t1 * t1 * (SimplexNoise2D.GRAD3[gi1] * x1 + SimplexNoise2D.GRAD3[gi1 + 1] * y1);
		}

		let t2 = 0.5 - x2 * x2 - y2 * y2;
		let n2 = 0;
		if (t2 > 0) {
			t2 *= t2;
			const gi2 = this.permMod12[ii + 1 + this.perm[jj + 1]] * 3;
			n2 = t2 * t2 * (SimplexNoise2D.GRAD3[gi2] * x2 + SimplexNoise2D.GRAD3[gi2 + 1] * y2);
		}

		// Scale result to [-1, 1]
		return 70.0 * (n0 + n1 + n2);
	}

	/**
	 * Fractional Brownian Motion (multi-octave fractal noise).
	 */
	public fbm2D(
		x: number,
		y: number,
		octaves = 3,
		lacunarity = 2.0,
		persistence = 0.5
	): number {
		let total = 0;
		let frequency = 1.0;
		let amplitude = 1.0;
		let maxValue = 0;

		for (let i = 0; i < octaves; i++) {
			total += this.noise2D(x * frequency, y * frequency) * amplitude;
			maxValue += amplitude;
			amplitude *= persistence;
			frequency *= lacunarity;
		}

		return total / maxValue;
	}
}
