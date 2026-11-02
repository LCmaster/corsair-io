/**
 * FNV-1a 32-bit hash algorithm for deterministic string-to-seed conversion.
 */
export function hashString(str: string, seed = 0x811c9dc5): number {
	let hval = seed >>> 0;
	for (let i = 0; i < str.length; i++) {
		hval ^= str.charCodeAt(i);
		hval = Math.imul(hval, 0x01000193) >>> 0;
	}
	return hval >>> 0;
}

/**
 * Derives a secondary 32-bit integer seed from a base seed and a domain identifier.
 */
export function deriveSeed(baseSeed: number, domain: string): number {
	return hashString(domain, (baseSeed ^ 0xdeadbeef) >>> 0);
}

/**
 * Deterministic Pseudo-Random Number Generator using the Mulberry32 algorithm.
 * Produces uniform pseudo-random values in [0, 1) and helper range distributions.
 */
export class PRNG {
	private state: number;

	constructor(seed: number) {
		this.state = (seed | 0) >>> 0;
		if (this.state === 0) {
			this.state = 0x6d2b79f5;
		}
	}

	/**
	 * Returns uniform float in [0, 1).
	 */
	public next(): number {
		let t = (this.state += 0x6d2b79f5) | 0;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	}

	/**
	 * Returns uniform float in [min, max).
	 */
	public nextRange(min: number, max: number): number {
		return min + (max - min) * this.next();
	}

	/**
	 * Returns uniform integer in [min, max] inclusive.
	 */
	public nextInt(min: number, max: number): number {
		const f = this.next();
		return Math.floor(min + (max - min + 1) * f);
	}

	/**
	 * Returns true with probability p (default 0.5).
	 */
	public nextBool(probability = 0.5): boolean {
		return this.next() < probability;
	}

	public getSeed(): number {
		return this.state;
	}
}
