export interface Projectile {
	id: number;
	startX: number;
	startZ: number;
	targetX: number;
	targetZ: number;
	speed: number;
	totalDuration: number;
	elapsed: number;
	x: number;
	y: number;
	z: number;
	active: boolean;
}

export interface SplashEvent {
	x: number;
	z: number;
}

export interface ProjectileUpdateResult {
	activeCount: number;
	splashes: SplashEvent[];
}

export class ProjectilePool {
	private readonly pool: Projectile[] = [];
	private readonly maxHeight = 15; // peak ballistic arc height in units

	spawn(
		id: number,
		startX: number,
		startZ: number,
		targetX: number,
		targetZ: number,
		speed: number
	): void {
		const dx = targetX - startX;
		const dz = targetZ - startZ;
		const dist = Math.hypot(dx, dz);
		const duration = dist / Math.max(speed, 1);

		let proj = this.pool.find((p) => !p.active);
		if (!proj) {
			proj = {
				id,
				startX,
				startZ,
				targetX,
				targetZ,
				speed,
				totalDuration: duration,
				elapsed: 0,
				x: startX,
				y: 0,
				z: startZ,
				active: true
			};
			this.pool.push(proj);
		} else {
			proj.id = id;
			proj.startX = startX;
			proj.startZ = startZ;
			proj.targetX = targetX;
			proj.targetZ = targetZ;
			proj.speed = speed;
			proj.totalDuration = duration;
			proj.elapsed = 0;
			proj.x = startX;
			proj.y = 0;
			proj.z = startZ;
			proj.active = true;
		}
	}

	update(dt: number): ProjectileUpdateResult {
		const splashes: SplashEvent[] = [];
		let activeCount = 0;

		for (const p of this.pool) {
			if (!p.active) {
				continue;
			}

			p.elapsed += dt;
			const t = p.totalDuration > 0 ? p.elapsed / p.totalDuration : 1;

			if (t >= 1) {
				p.active = false;
				p.x = p.targetX;
				p.y = 0;
				p.z = p.targetZ;
				splashes.push({ x: p.targetX, z: p.targetZ });
			} else {
				activeCount++;
				p.x = p.startX + (p.targetX - p.startX) * t;
				p.z = p.startZ + (p.targetZ - p.startZ) * t;
				// Ballistic parabola: Y(t) = 4 * H * t * (1 - t)
				p.y = 4 * this.maxHeight * t * (1 - t);
			}
		}

		return { activeCount, splashes };
	}

	getActiveCount(): number {
		return this.pool.filter((p) => p.active).length;
	}

	getProjectiles(): Projectile[] {
		return this.pool.filter((p) => p.active);
	}
}
