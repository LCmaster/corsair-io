import * as THREE from 'three';

interface ActiveDamageNumber {
	sprite: THREE.Sprite;
	material: THREE.SpriteMaterial;
	texture: THREE.CanvasTexture | null;
	startX: number;
	startY: number;
	startZ: number;
	elapsed: number;
	duration: number;
	vy: number;
}

/**
 * Manages floating 3D world-space damage numbers that pop upward and fade
 * whenever ships take cannonball damage.
 */
export class DamageBillboardManager {
	private readonly scene: THREE.Scene;
	private activeNumbers: ActiveDamageNumber[] = [];

	constructor(scene: THREE.Scene) {
		this.scene = scene;
	}

	/**
	 * Spawns a floating damage number billboard at world position (x, y, z).
	 */
	spawn(x: number, y: number, z: number, damage: number = 25): void {
		let texture: THREE.CanvasTexture | null = null;
		let material: THREE.SpriteMaterial;

		if (typeof document !== 'undefined') {
			const canvas = document.createElement('canvas');
			canvas.width = 256;
			canvas.height = 128;
			const ctx = canvas.getContext('2d');
			if (!ctx) return;

			// Clear transparent
			ctx.clearRect(0, 0, canvas.width, canvas.height);

			const text = `-${damage}`;
			ctx.font = '900 68px "Cinzel", "Georgia", serif';
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';

			// Heavy dark outline for contrast against sea & sails
			ctx.strokeStyle = '#2b0606';
			ctx.lineWidth = 12;
			ctx.lineJoin = 'miter';
			ctx.miterLimit = 2;
			ctx.strokeText(text, 128, 64);

			// Fiery crimson / amber gradient text
			const grad = ctx.createLinearGradient(0, 30, 0, 95);
			grad.addColorStop(0, '#fef08a'); // Bright gold top highlight
			grad.addColorStop(0.35, '#f97316'); // Fiery orange mid
			grad.addColorStop(1, '#dc2626'); // Deep crimson base
			ctx.fillStyle = grad;
			ctx.fillText(text, 128, 64);

			texture = new THREE.CanvasTexture(canvas);
			texture.minFilter = THREE.LinearFilter;
			texture.magFilter = THREE.LinearFilter;

			material = new THREE.SpriteMaterial({
				map: texture,
				transparent: true,
				opacity: 1.0,
				depthTest: true,
				depthWrite: false
			});
		} else {
			material = new THREE.SpriteMaterial({
				transparent: true,
				opacity: 1.0
			});
		}

		const sprite = new THREE.Sprite(material);
		// Billboard size in meters
		sprite.scale.set(6.0, 3.0, 1.0);
		// Start slightly above the deck
		sprite.position.set(x, y + 4.0, z);

		this.scene.add(sprite);

		this.activeNumbers.push({
			sprite,
			material,
			texture,
			startX: x,
			startY: y + 4.0,
			startZ: z,
			elapsed: 0,
			duration: 1.2,
			vy: 4.5 // initial upward speed m/s
		});
	}

	/**
	 * Spawns a floating healing repair number billboard at world position (x, y, z).
	 */
	spawnRepair(x: number, y: number, z: number, heal: number = 10): void {
		let texture: THREE.CanvasTexture | null = null;
		let material: THREE.SpriteMaterial;

		if (typeof document !== 'undefined') {
			const canvas = document.createElement('canvas');
			canvas.width = 256;
			canvas.height = 128;
			const ctx = canvas.getContext('2d');
			if (!ctx) return;

			// Clear transparent
			ctx.clearRect(0, 0, canvas.width, canvas.height);

			const text = `+${heal}`;
			ctx.font = '900 68px "Cinzel", "Georgia", serif';
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';

			// Deep forest green outline for contrast
			ctx.strokeStyle = '#064e3b';
			ctx.lineWidth = 12;
			ctx.lineJoin = 'miter';
			ctx.miterLimit = 2;
			ctx.strokeText(text, 128, 64);

			// Emerald / mint / spring green gradient text
			const grad = ctx.createLinearGradient(0, 30, 0, 95);
			grad.addColorStop(0, '#ecfdf5'); // Mint highlight
			grad.addColorStop(0.35, '#34d399'); // Emerald mid
			grad.addColorStop(1, '#059669'); // Deep sea green base
			ctx.fillStyle = grad;
			ctx.fillText(text, 128, 64);

			texture = new THREE.CanvasTexture(canvas);
			texture.minFilter = THREE.LinearFilter;
			texture.magFilter = THREE.LinearFilter;

			material = new THREE.SpriteMaterial({
				map: texture,
				transparent: true,
				opacity: 1.0,
				depthTest: true,
				depthWrite: false
			});
		} else {
			material = new THREE.SpriteMaterial({
				transparent: true,
				opacity: 1.0
			});
		}

		const sprite = new THREE.Sprite(material);
		sprite.scale.set(6.0, 3.0, 1.0);
		sprite.position.set(x, y + 4.0, z);

		this.scene.add(sprite);

		this.activeNumbers.push({
			sprite,
			material,
			texture,
			startX: x,
			startY: y + 4.0,
			startZ: z,
			elapsed: 0,
			duration: 1.4,
			vy: 4.0
		});
	}

	/**
	 * Updates all active floating damage numbers, advancing positions and fading alpha.
	 */
	update(dt: number): void {
		if (this.activeNumbers.length === 0) return;

		const remaining: ActiveDamageNumber[] = [];

		for (const item of this.activeNumbers) {
			item.elapsed += dt;

			if (item.elapsed >= item.duration) {
				// Expired: dispose resources
				this.scene.remove(item.sprite);
				item.material.dispose();
				item.texture?.dispose();
				continue;
			}

			const progress = item.elapsed / item.duration;

			// Upward floating motion with slight deceleration
			const currentY =
				item.startY + item.vy * item.elapsed - 0.5 * 1.5 * item.elapsed * item.elapsed;
			item.sprite.position.y = currentY;

			// Initial pop scale in the first 0.15s, then steady
			if (item.elapsed < 0.15) {
				const pop = 1.0 + (item.elapsed / 0.15) * 0.35;
				item.sprite.scale.set(6.0 * pop, 3.0 * pop, 1.0);
			} else {
				item.sprite.scale.set(7.5, 3.75, 1.0);
			}

			// Fade out over the final 40% of duration
			if (progress > 0.6) {
				const fadeProgress = (progress - 0.6) / 0.4;
				item.material.opacity = Math.max(0, 1.0 - fadeProgress);
			} else {
				item.material.opacity = 1.0;
			}

			remaining.push(item);
		}

		this.activeNumbers = remaining;
	}

	/**
	 * Cleans up all active damage billboards from scene.
	 */
	dispose(): void {
		for (const item of this.activeNumbers) {
			this.scene.remove(item.sprite);
			item.material.dispose();
			item.texture?.dispose();
		}
		this.activeNumbers = [];
	}
}
