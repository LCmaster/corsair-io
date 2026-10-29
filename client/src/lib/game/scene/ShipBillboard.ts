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
			this.canvas.height = 96;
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
		this.sprite.scale.set(16, 6, 1);
		this.sprite.position.y = 13.5; // Hovering above masts
	}

	update(name: string, health: number, maxHealth: number, level = 1): void {
		if (!this.ctx || !this.canvas || !this.texture) return;

		const ctx = this.ctx;
		const w = this.canvas.width;
		const h = this.canvas.height;

		ctx.clearRect(0, 0, w, h);

		// 1. Captain Name + Level
		ctx.font = 'bold 22px "Cinzel", "Georgia", serif';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'top';

		// Drop shadow
		ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
		ctx.fillText(`${name} (Lv ${level})`, w / 2 + 2, 8 + 2);

		// Name fill
		ctx.fillStyle = '#fce494'; // Warm pirate gold
		ctx.fillText(`${name} (Lv ${level})`, w / 2, 8);

		// 2. Health Bar Background
		const barWidth = 190;
		const barHeight = 12;
		const barX = (w - barWidth) / 2;
		const barY = 48;

		ctx.fillStyle = 'rgba(20, 20, 20, 0.85)';
		ctx.beginPath();
		ctx.roundRect(barX - 2, barY - 2, barWidth + 4, barHeight + 4, 4);
		ctx.fill();

		// 3. Health Bar Fill
		const pct = Math.max(0, Math.min(1.0, maxHealth > 0 ? health / maxHealth : 0));
		const fillWidth = barWidth * pct;

		const healthColor = pct > 0.5 ? '#43a047' : pct > 0.25 ? '#fb8c00' : '#e53935';
		ctx.fillStyle = healthColor;
		ctx.beginPath();
		ctx.roundRect(barX, barY, fillWidth, barHeight, 3);
		ctx.fill();

		this.texture.needsUpdate = true;
	}

	dispose(): void {
		this.texture?.dispose();
		this.material.dispose();
	}
}

