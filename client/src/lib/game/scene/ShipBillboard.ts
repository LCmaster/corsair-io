import * as THREE from 'three';

export class ShipBillboard {
	public readonly sprite: THREE.Sprite;
	private readonly canvas: HTMLCanvasElement | null = null;
	private readonly ctx: CanvasRenderingContext2D | null = null;
	private readonly texture: THREE.CanvasTexture | null = null;
	private readonly material: THREE.SpriteMaterial;

	constructor() {
		if (typeof document !== 'undefined') {
			this.canvas = document.createElement('canvas');
			this.canvas.width = 256;
			this.canvas.height = 36;
			this.ctx = this.canvas.getContext('2d');
			this.texture = new THREE.CanvasTexture(this.canvas);
			this.texture.minFilter = THREE.LinearFilter;
			this.material = new THREE.SpriteMaterial({
				map: this.texture,
				transparent: true,
				depthWrite: false
			});
		} else {
			this.material = new THREE.SpriteMaterial({ transparent: true });
		}

		this.sprite = new THREE.Sprite(this.material);
		// Overhead health bars hidden for clean, immersive naval visual combat
		this.sprite.visible = false;
		this.sprite.scale.set(10, 1.4, 1);
		this.sprite.position.y = 21.5;
	}

	update(_name?: string, health = 100, maxHealth = 100, _level = 1): void {
		if (!this.ctx || !this.canvas || !this.texture) return;

		const ctx = this.ctx;
		const w = this.canvas.width;
		const h = this.canvas.height;

		ctx.clearRect(0, 0, w, h);

		// Pure health bar (no name/level text to prevent screen/sail clutter)
		const barWidth = 240;
		const barHeight = 18;
		const barX = (w - barWidth) / 2;
		const barY = (h - barHeight) / 2;

		// Outer dark border frame
		ctx.fillStyle = 'rgba(10, 15, 25, 0.92)';
		ctx.beginPath();
		ctx.roundRect(barX - 2, barY - 2, barWidth + 4, barHeight + 4, 5);
		ctx.fill();

		// Inner background channel
		ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
		ctx.beginPath();
		ctx.roundRect(barX, barY, barWidth, barHeight, 4);
		ctx.fill();

		// Health Bar Fill
		const pct = Math.max(0, Math.min(1.0, maxHealth > 0 ? health / maxHealth : 0));
		const fillWidth = Math.max(0, barWidth * pct);

		if (fillWidth > 0) {
			const healthColor = pct > 0.5 ? '#388e3c' : pct > 0.25 ? '#f57c00' : '#d32f2f';
			ctx.fillStyle = healthColor;
			ctx.beginPath();
			ctx.roundRect(barX, barY, fillWidth, barHeight, 3);
			ctx.fill();

			// Subtle upper highlight stripe for stylization
			ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
			ctx.fillRect(barX, barY, fillWidth, Math.floor(barHeight / 2));
		}

		this.texture.needsUpdate = true;
	}

	dispose(): void {
		this.texture?.dispose();
		this.material.dispose();
	}
}
