import * as THREE from 'three';

/**
 * Shared palette and geometry cache for naval meshes.
 * Avoids instantiating redundant Three.js Geometries and Materials
 * for every ship, crate, and island dock.
 */
class NauticalPaletteRegistry {
	private sailTexture: THREE.CanvasTexture | null = null;
	private initialized = false;

	// Materials
	public playerWoodMat!: THREE.MeshStandardMaterial;
	public npcWoodMat!: THREE.MeshStandardMaterial;
	public darkTrimMat!: THREE.MeshStandardMaterial;
	public ironMat!: THREE.MeshStandardMaterial;
	public brassMat!: THREE.MeshStandardMaterial;
	public shieldMat!: THREE.MeshBasicMaterial;
	public pirateFlagMat!: THREE.MeshBasicMaterial;

	// Geometries
	public midHullGeo!: THREE.BoxGeometry;
	public bowGeo!: THREE.CylinderGeometry;
	public poopDeckGeo!: THREE.BoxGeometry;
	public helmStandGeo!: THREE.CylinderGeometry;
	public helmWheelGeo!: THREE.TorusGeometry;
	public lanternGeo!: THREE.DodecahedronGeometry;
	public cannonBarrelGeo!: THREE.CylinderGeometry;
	public cannonMountGeo!: THREE.BoxGeometry;
	public bowspritGeo!: THREE.CylinderGeometry;
	public mainMastGeo!: THREE.CylinderGeometry;
	public crowsNestGeo!: THREE.CylinderGeometry;
	public yardGeo!: THREE.CylinderGeometry;
	public flagGeo!: THREE.PlaneGeometry;
	public shieldGeo!: THREE.SphereGeometry;

	public init(): void {
		if (this.initialized) return;
		this.initialized = true;

		// Materials
		this.playerWoodMat = new THREE.MeshStandardMaterial({
			color: 0x2e7d32, // Greenish trim for player
			roughness: 0.75,
			metalness: 0.1,
			transparent: true,
			opacity: 1.0,
			depthWrite: true
		});

		this.npcWoodMat = new THREE.MeshStandardMaterial({
			color: 0x5d4037, // Weathered oak for others
			roughness: 0.75,
			metalness: 0.1,
			transparent: true,
			opacity: 1.0,
			depthWrite: true
		});

		this.darkTrimMat = new THREE.MeshStandardMaterial({
			color: 0x3e2723, // Dark charred timber
			roughness: 0.85,
			transparent: true,
			opacity: 1.0,
			depthWrite: true
		});

		this.ironMat = new THREE.MeshStandardMaterial({
			color: 0x212121, // Black cast iron
			roughness: 0.5,
			metalness: 0.8,
			transparent: true,
			opacity: 1.0,
			depthWrite: true
		});

		this.brassMat = new THREE.MeshStandardMaterial({
			color: 0xd4af37, // Burnished brass
			roughness: 0.35,
			metalness: 0.85,
			transparent: true,
			opacity: 1.0,
			depthWrite: true
		});

		this.shieldMat = new THREE.MeshBasicMaterial({
			color: 0xffd700,
			transparent: true,
			opacity: 0.35,
			wireframe: true,
			depthWrite: false
		});

		this.pirateFlagMat = new THREE.MeshBasicMaterial({
			color: 0x111111,
			side: THREE.DoubleSide,
			transparent: true,
			opacity: 1.0
		});

		// Geometries
		this.midHullGeo = new THREE.BoxGeometry(6.2, 3.2, 10);

		this.bowGeo = new THREE.CylinderGeometry(0.1, 3.1, 6.0, 4);
		this.bowGeo.rotateZ(Math.PI / 2);
		this.bowGeo.rotateY(Math.PI / 4);

		this.poopDeckGeo = new THREE.BoxGeometry(5.6, 2.4, 4.2);
		this.helmStandGeo = new THREE.CylinderGeometry(0.2, 0.25, 1.5, 6);
		this.helmWheelGeo = new THREE.TorusGeometry(0.6, 0.08, 6, 8);
		this.lanternGeo = new THREE.DodecahedronGeometry(0.5, 0);

		this.cannonBarrelGeo = new THREE.CylinderGeometry(0.2, 0.28, 2.0, 8);
		this.cannonBarrelGeo.rotateZ(Math.PI / 2);
		this.cannonMountGeo = new THREE.BoxGeometry(0.6, 0.5, 0.8);

		this.bowspritGeo = new THREE.CylinderGeometry(0.15, 0.3, 7.0, 6);
		this.bowspritGeo.rotateX(Math.PI / 2);

		this.mainMastGeo = new THREE.CylinderGeometry(0.35, 0.5, 18.0, 8);
		this.crowsNestGeo = new THREE.CylinderGeometry(1.2, 0.9, 1.4, 8, 1, true);
		this.yardGeo = new THREE.CylinderGeometry(0.18, 0.22, 10.0, 6);
		this.yardGeo.rotateZ(Math.PI / 2);

		this.flagGeo = new THREE.PlaneGeometry(1.6, 1.0);
		this.flagGeo.rotateY(Math.PI / 2);

		this.shieldGeo = new THREE.SphereGeometry(6.5, 24, 16);
		this.shieldGeo.scale(0.8, 0.7, 1.8);
	}

	public getSailTexture(): THREE.Texture | null {
		if (this.sailTexture) return this.sailTexture;
		if (typeof document === 'undefined') return null;

		const canvas = document.createElement('canvas');
		canvas.width = 256;
		canvas.height = 256;
		const ctx = canvas.getContext('2d');
		if (!ctx) return null;

		// Base sail cloth
		ctx.fillStyle = '#f4ecd8';
		ctx.fillRect(0, 0, 256, 256);

		// Vertical cloth seams
		ctx.strokeStyle = '#e0d5be';
		ctx.lineWidth = 2;
		for (let x = 32; x < 256; x += 32) {
			ctx.beginPath();
			ctx.moveTo(x, 0);
			ctx.lineTo(x, 256);
			ctx.stroke();
		}

		// Pirate Heraldry Stencil in weathered charcoal
		ctx.fillStyle = '#262626';
		ctx.strokeStyle = '#262626';
		ctx.lineWidth = 7;
		ctx.lineCap = 'round';

		// Crossed Bones
		ctx.beginPath();
		ctx.moveTo(64, 185);
		ctx.lineTo(192, 95);
		ctx.moveTo(192, 185);
		ctx.lineTo(64, 95);
		ctx.stroke();

		// Skull
		ctx.beginPath();
		ctx.arc(128, 120, 32, 0, Math.PI * 2);
		ctx.fill();

		// Jaw
		ctx.fillRect(114, 142, 28, 16);

		// Eye sockets & nose
		ctx.fillStyle = '#f4ecd8';
		ctx.beginPath();
		ctx.arc(116, 122, 6.5, 0, Math.PI * 2);
		ctx.arc(140, 122, 6.5, 0, Math.PI * 2);
		ctx.fill();

		ctx.beginPath();
		ctx.moveTo(128, 130);
		ctx.lineTo(124, 138);
		ctx.lineTo(132, 138);
		ctx.closePath();
		ctx.fill();

		this.sailTexture = new THREE.CanvasTexture(canvas);
		return this.sailTexture;
	}

	public createSailMaterial(): THREE.MeshStandardMaterial {
		this.init();
		return new THREE.MeshStandardMaterial({
			map: this.getSailTexture(),
			roughness: 0.9,
			metalness: 0.0,
			side: THREE.DoubleSide,
			transparent: true,
			opacity: 1.0,
			depthWrite: true
		});
	}
}

export const NauticalPalette = new NauticalPaletteRegistry();
