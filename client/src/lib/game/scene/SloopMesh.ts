import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { sampleWaveHeight } from './Ocean';
import { worldToScene, headingToSceneYaw } from './coords';
import { WakeRibbon } from './WakeRibbon';
import { BowSpray } from './BowSpray';
import { ShipBillboard } from './ShipBillboard';

let gltfShipTemplate: THREE.Group | null = null;
let gltfShipPromise: Promise<THREE.Group | null> | null = null;

export function getCachedShipModel(): THREE.Group | null {
	return gltfShipTemplate;
}

export function setCachedShipModel(template: THREE.Group | null): void {
	gltfShipTemplate = template;
}

export async function preloadShipModel(): Promise<THREE.Group | null> {
	if (gltfShipTemplate) return gltfShipTemplate;
	if (gltfShipPromise) return gltfShipPromise;
	if (typeof window === 'undefined') return null;

	gltfShipPromise = new Promise((resolve) => {
		const loader = new GLTFLoader();
		loader.load(
			'/models/ship.glb',
			(gltf) => {
				gltfShipTemplate = gltf.scene;
				resolve(gltfShipTemplate);
			},
			undefined,
			(err) => {
				console.warn('Failed to load /models/ship.glb, falling back to procedural mesh:', err);
				resolve(null);
			}
		);
	});
	return gltfShipPromise;
}

function createSailCanvasTexture(): THREE.Texture | null {
	if (typeof document === 'undefined') return null;
	const canvas = document.createElement('canvas');
	canvas.width = 256;
	canvas.height = 256;
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;

	// Base sail cloth
	ctx.fillStyle = '#f4ecd8';
	ctx.fillRect(0, 0, 256, 256);

	// Vertical cloth panel seams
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

	// Crossed Bones / Cutlasses
	ctx.beginPath();
	ctx.moveTo(64, 185);
	ctx.lineTo(192, 95);
	ctx.moveTo(192, 185);
	ctx.lineTo(64, 95);
	ctx.stroke();

	// Pirate Skull
	ctx.beginPath();
	ctx.arc(128, 120, 32, 0, Math.PI * 2);
	ctx.fill();

	// Skull jaw
	ctx.fillRect(114, 142, 28, 16);

	// Eye sockets & nose cutouts (cloth color)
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

	const texture = new THREE.CanvasTexture(canvas);
	return texture;
}

export class SloopMesh {
	public readonly group: THREE.Group;
	public readonly proceduralGroup: THREE.Group;
	public readonly gltfGroup: THREE.Group;
	public readonly wake: WakeRibbon;
	public readonly bowSpray: BowSpray;
	public readonly billboard: ShipBillboard;
	private readonly hull: THREE.Group;
	private readonly sailMaterial: THREE.MeshStandardMaterial;
	private gltfClothMaterial?: THREE.MeshStandardMaterial;
	private readonly shieldMesh: THREE.Mesh;
	private isDocked = false;
	private isInvulnerable = false;
	private currentShipOpacity = 1.0;
	private chaseSailOpacity = 1.0;
	private useGLTF = false;
	private readonly isSelf: boolean;
	private readonly shipMaterials: (THREE.Material & { opacity: number; transparent: boolean })[] = [];

	constructor(isSelf = false) {
		this.isSelf = isSelf;
		this.group = new THREE.Group();
		this.wake = new WakeRibbon();
		this.bowSpray = new BowSpray();
		this.billboard = new ShipBillboard();

		this.group.add(this.bowSpray.group);
		this.group.add(this.billboard.sprite);

		// Sub-groups for visual representation: Procedural and GLTF Model
		this.proceduralGroup = new THREE.Group();
		this.proceduralGroup.name = 'ProceduralShip';
		this.group.add(this.proceduralGroup);

		this.gltfGroup = new THREE.Group();
		this.gltfGroup.name = 'GLTFShip';
		this.group.add(this.gltfGroup);

		// Shimmering Golden Invulnerability Shield
		const shieldGeo = new THREE.SphereGeometry(6.5, 24, 16);
		shieldGeo.scale(0.8, 0.7, 1.8);
		const shieldMat = new THREE.MeshBasicMaterial({
			color: 0xffd700,
			transparent: true,
			opacity: 0.35,
			wireframe: true,
			depthWrite: false
		});
		this.shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
		this.shieldMesh.position.set(0, 3.5, -1.0);
		this.shieldMesh.visible = false;
		this.group.add(this.shieldMesh);

		// Common Materials with Dynamic Transparency for Safe Harbor Protection
		const oakWoodMat = new THREE.MeshStandardMaterial({
			color: isSelf ? 0x2e7d32 : 0x5d4037, // Greenish trim for player, rich weathered oak for others
			roughness: 0.75,
			metalness: 0.1,
			transparent: true,
			opacity: 1.0,
			depthWrite: true
		});

		const darkTrimMat = new THREE.MeshStandardMaterial({
			color: 0x3e2723, // Dark charred timber
			roughness: 0.85,
			transparent: true,
			opacity: 1.0,
			depthWrite: true
		});

		const ironMat = new THREE.MeshStandardMaterial({
			color: 0x212121, // Black cast iron
			roughness: 0.5,
			metalness: 0.8,
			transparent: true,
			opacity: 1.0,
			depthWrite: true
		});

		const brassMat = new THREE.MeshStandardMaterial({
			color: 0xd4af37, // Burnished brass
			roughness: 0.35,
			metalness: 0.85,
			transparent: true,
			opacity: 1.0,
			depthWrite: true
		});

		// 1. Procedural Tapered Wooden Hull
		this.hull = new THREE.Group();
		this.hull.name = 'Hull';

		// Main midship hull block with tumblehome inward taper
		const midHullGeo = new THREE.BoxGeometry(6.2, 3.2, 10);
		const midHull = new THREE.Mesh(midHullGeo, oakWoodMat);
		midHull.position.set(0, 1.2, 0);
		midHull.castShadow = true;
		midHull.receiveShadow = true;
		this.hull.add(midHull);

		// Flared Bow cutwater wedge pointing to -Z
		const bowGeo = new THREE.CylinderGeometry(0.1, 3.1, 6.0, 4);
		bowGeo.rotateZ(Math.PI / 2);
		bowGeo.rotateY(Math.PI / 4);
		const bow = new THREE.Mesh(bowGeo, oakWoodMat);
		bow.position.set(0, 1.2, -6.8);
		bow.scale.set(1.0, 1.0, 1.4);
		bow.castShadow = true;
		this.hull.add(bow);

		// Elevated Stern / Quarterdeck Castle (+Z in Three.js right-handed frame)
		const poopDeckGeo = new THREE.BoxGeometry(5.6, 2.4, 4.2);
		const poopDeck = new THREE.Mesh(poopDeckGeo, darkTrimMat);
		poopDeck.position.set(0, 2.8, 3.5);
		poopDeck.castShadow = true;
		poopDeck.receiveShadow = true;
		this.hull.add(poopDeck);

		// Wooden Helm Wheel Station on Poop Deck
		const helmStandGeo = new THREE.CylinderGeometry(0.2, 0.25, 1.5, 6);
		const helmStand = new THREE.Mesh(helmStandGeo, darkTrimMat);
		helmStand.position.set(0, 4.3, 3.2);
		this.hull.add(helmStand);

		const helmWheelGeo = new THREE.TorusGeometry(0.6, 0.08, 6, 8);
		const helmWheel = new THREE.Mesh(helmWheelGeo, brassMat);
		helmWheel.position.set(0, 4.8, 3.2);
		this.hull.add(helmWheel);

		// Burnished Brass Stern Lantern
		const lanternGeo = new THREE.DodecahedronGeometry(0.5, 0);
		const lantern = new THREE.Mesh(lanternGeo, brassMat);
		lantern.name = 'SternLantern';
		lantern.position.set(0, 4.5, 5.8);
		this.hull.add(lantern);

		// 2. Protruding Cast-Iron Cannons along Port & Starboard Gunports
		const cannonsGroup = new THREE.Group();
		cannonsGroup.name = 'Cannons';
		const barrelGeo = new THREE.CylinderGeometry(0.22, 0.32, 2.2, 8);
		barrelGeo.rotateX(Math.PI / 2);

		const cannonZPositions = [-1.5, 1.5];
		for (const z of cannonZPositions) {
			// Port Cannon (points toward -X)
			const portCannon = new THREE.Mesh(barrelGeo, ironMat);
			portCannon.position.set(-3.2, 1.6, z);
			portCannon.rotation.y = -Math.PI / 2;
			portCannon.castShadow = true;
			cannonsGroup.add(portCannon);

			// Starboard Cannon (points toward +X)
			const stbdCannon = new THREE.Mesh(barrelGeo, ironMat);
			stbdCannon.position.set(3.2, 1.6, z);
			stbdCannon.rotation.y = Math.PI / 2;
			stbdCannon.castShadow = true;
			cannonsGroup.add(stbdCannon);
		}
		this.hull.add(cannonsGroup);

		this.proceduralGroup.add(this.hull);

		// 3. Tall Wooden Main Mast & Spars
		const mastGeo = new THREE.CylinderGeometry(0.25, 0.4, 20, 8);
		const mast = new THREE.Mesh(mastGeo, darkTrimMat);
		mast.position.set(0, 11, -0.8);
		mast.castShadow = true;
		this.proceduralGroup.add(mast);

		// Horizontal Yardarm Spars
		const yardGeo = new THREE.CylinderGeometry(0.18, 0.18, 10.5, 6);
		yardGeo.rotateZ(Math.PI / 2);
		const yard = new THREE.Mesh(yardGeo, darkTrimMat);
		yard.position.set(0, 17.5, -0.8);
		this.proceduralGroup.add(yard);

		// Angled Bowsprit extending over the prow
		const bowspritGeo = new THREE.CylinderGeometry(0.16, 0.25, 8.5, 6);
		bowspritGeo.rotateX(-Math.PI / 3.8);
		const bowsprit = new THREE.Mesh(bowspritGeo, darkTrimMat);
		bowsprit.position.set(0, 3.8, -10.2);
		this.proceduralGroup.add(bowsprit);

		// 4. Billowing Cloth Main Sail with Pirate Heraldry
		const sailTex = createSailCanvasTexture();
		const sailMatParams: THREE.MeshStandardMaterialParameters = {
			color: 0xf5f5f0,
			roughness: 0.9,
			side: THREE.DoubleSide,
			transparent: true,
			opacity: 1.0,
			depthWrite: true
		};
		if (sailTex) {
			sailMatParams.map = sailTex;
		}
		this.sailMaterial = new THREE.MeshStandardMaterial(sailMatParams);
		const sailMat = this.sailMaterial;

		// Deformed curved billowing main sail
		const sailGeo = new THREE.PlaneGeometry(9.5, 12.5, 8, 8);
		const pos = sailGeo.attributes.position;
		for (let i = 0; i < pos.count; i++) {
			const x = pos.getX(i);
			const y = pos.getY(i);
			const nx = x / 4.75;
			const ny = y / 6.25;
			// Parabolic forward billow
			const billow = Math.max(0, (1.0 - nx * nx) * (1.0 - ny * ny)) * 2.2;
			pos.setZ(i, -billow);
		}
		sailGeo.computeVertexNormals();

		const sail = new THREE.Mesh(sailGeo, sailMat);
		sail.position.set(0, 11.5, -0.8);
		sail.castShadow = true;
		this.proceduralGroup.add(sail);

		// Triangular Jib Sail
		const jibGeo = new THREE.BufferGeometry();
		const jibVertices = new Float32Array([
			0, 16.0, -1.0, // Masthead
			0, 4.5, -13.5, // Bowsprit tip
			0, 3.2, -6.5   // Bow cutwater
		]);
		jibGeo.setAttribute('position', new THREE.BufferAttribute(jibVertices, 3));
		jibGeo.computeVertexNormals();

		const jibSail = new THREE.Mesh(jibGeo, sailMat);
		this.proceduralGroup.add(jibSail);

		// 5. Standing Nautical Rigging Lines
		const riggingGroup = new THREE.Group();
		riggingGroup.name = 'Rigging';

		const lineMat = new THREE.LineBasicMaterial({
			color: 0x1a120b,
			linewidth: 1,
			transparent: true,
			opacity: 1.0
		});

		const linePoints: THREE.Vector3[] = [
			// Forestay: masthead to bowsprit tip
			new THREE.Vector3(0, 19.5, -0.8),
			new THREE.Vector3(0, 4.5, -13.5),
			// Port Shroud: masthead to port gunwale
			new THREE.Vector3(0, 17.5, -0.8),
			new THREE.Vector3(-3.0, 2.5, 0.5),
			// Starboard Shroud: masthead to starboard gunwale
			new THREE.Vector3(0, 17.5, -0.8),
			new THREE.Vector3(3.0, 2.5, 0.5),
			// Backstay: masthead to stern
			new THREE.Vector3(0, 17.5, -0.8),
			new THREE.Vector3(0, 4.0, 4.8)
		];

		const lineGeo = new THREE.BufferGeometry().setFromPoints(linePoints);
		const rigging = new THREE.LineSegments(lineGeo, lineMat);
		riggingGroup.add(rigging);
		this.proceduralGroup.add(riggingGroup);

		this.shipMaterials.push(
			oakWoodMat,
			darkTrimMat,
			ironMat,
			brassMat,
			this.sailMaterial,
			lineMat
		);

		// Initialize with GLTF model if preloaded or asynchronously in browser
		if (gltfShipTemplate) {
			this.applyGLTFModel(gltfShipTemplate);
		} else if (typeof window !== 'undefined') {
			preloadShipModel().then((template) => {
				if (template && !this.useGLTF) {
					this.applyGLTFModel(template);
				}
			});
		}
	}

	applyGLTFModel(template: THREE.Group): void {
		while (this.gltfGroup.children.length > 0) {
			this.gltfGroup.remove(this.gltfGroup.children[0]);
		}

		const clone = template.clone(true);
		const scale = 3.6;
		clone.scale.set(scale, scale, scale);
		// Rotate 180 degrees around Y so the model bow points forward (-Z in Three.js coordinates)
		clone.rotation.y = Math.PI;
		// Position at waterline and centered near main mast
		clone.position.set(0, -0.6, -0.5);

		const sailTex = createSailCanvasTexture();

		const boatMat = new THREE.MeshStandardMaterial({
			color: this.isSelf ? 0x2e7d32 : 0x5d4037, // Green trim for self, rich oak for others
			roughness: 0.72,
			metalness: 0.12,
			transparent: true,
			opacity: this.currentShipOpacity,
			depthWrite: true
		});

		const clothMatParams: THREE.MeshStandardMaterialParameters = {
			color: 0xf5f5f0,
			roughness: 0.88,
			metalness: 0.05,
			side: THREE.DoubleSide,
			transparent: true,
			opacity: Math.min(this.chaseSailOpacity, this.currentShipOpacity),
			depthWrite: true
		};
		if (sailTex) {
			clothMatParams.map = sailTex;
		}
		const clothMat = new THREE.MeshStandardMaterial(clothMatParams);
		this.gltfClothMaterial = clothMat;

		const ropesMat = new THREE.MeshStandardMaterial({
			color: 0x1a120b,
			roughness: 0.9,
			metalness: 0.1,
			transparent: true,
			opacity: this.currentShipOpacity,
			depthWrite: true
		});

		clone.traverse((child) => {
			if (child instanceof THREE.Mesh) {
				child.castShadow = true;
				child.receiveShadow = true;
				if (child.name === 'boat') {
					child.material = boatMat;
				} else if (child.name === 'cloth') {
					child.material = clothMat;
				} else if (child.name === 'ropes') {
					child.material = ropesMat;
				}
			}
		});

		this.shipMaterials.push(boatMat, clothMat, ropesMat);
		this.gltfGroup.add(clone);

		// Switch active visibility: GLTF model is shown, procedural mesh is hidden
		this.useGLTF = true;
		this.proceduralGroup.visible = false;
		this.gltfGroup.visible = true;
	}

	isUsingGLTF(): boolean {
		return this.useGLTF;
	}

	setUseGLTF(use: boolean): void {
		this.useGLTF = use;
		this.proceduralGroup.visible = !use;
		this.gltfGroup.visible = use;
	}

	setDocked(isDocked: boolean): void {
		this.isDocked = isDocked;
	}

	isShipDocked(): boolean {
		return this.isDocked;
	}

	setInvulnerable(invulnerable: boolean): void {
		this.isInvulnerable = invulnerable;
		this.shieldMesh.visible = invulnerable;
	}

	isShipInvulnerable(): boolean {
		return this.isInvulnerable;
	}

	getShipOpacity(): number {
		return this.currentShipOpacity;
	}

	updateDockedOpacity(dt: number): void {
		const targetOpacity = this.isDocked ? 0.65 : 1.0;
		if (Math.abs(this.currentShipOpacity - targetOpacity) > 0.005) {
			const step = 2.0 * dt; // Fade transition takes ~0.35s - 0.5s
			if (this.currentShipOpacity < targetOpacity) {
				this.currentShipOpacity = Math.min(targetOpacity, this.currentShipOpacity + step);
			} else {
				this.currentShipOpacity = Math.max(targetOpacity, this.currentShipOpacity - step);
			}

			for (const mat of this.shipMaterials) {
				mat.opacity = this.currentShipOpacity;
			}
			this.sailMaterial.opacity = Math.min(this.chaseSailOpacity, this.currentShipOpacity);
			if (this.gltfClothMaterial) {
				this.gltfClothMaterial.opacity = Math.min(this.chaseSailOpacity, this.currentShipOpacity);
			}
		}
	}

	updatePose(
		worldX: number,
		worldZ: number,
		heading: number,
		waveTime: number,
		rudder = 0,
		speed = 0,
		throttle = 0
	): void {
		// Sample wave height and normal for pitch/roll bobbing in world space
		const wave = sampleWaveHeight(worldX, worldZ, waveTime);
		const scenePos = worldToScene(worldX, worldZ);

		this.group.position.set(scenePos.x, wave.y - 0.3, scenePos.z);

		// Set rotation around Y from canonical heading to Three.js scene yaw
		const sceneYaw = headingToSceneYaw(heading);
		this.group.rotation.set(0, sceneYaw, 0);

		// Calculate pitch and roll from wave normal relative to ship orientation
		const cosH = Math.cos(heading);
		const sinH = Math.sin(heading);

		// Forward vector: (sinH, cosH), Right vector: (cosH, -sinH)
		const wavePitch = (wave.normal.x * sinH + wave.normal.z * cosH) * 0.35;
		const waveRoll = (wave.normal.x * cosH - wave.normal.z * sinH) * 0.45;

		// Dynamic 3D Hull Heeling (roll outward based on turn rate and speed)
		const speedRatio = Math.max(0, Math.min(1.0, speed / 25.0));
		const rollHeel = rudder * speedRatio * 0.15;

		// Acceleration Squat (pitch bow up on forward throttle)
		const pitchSquat = throttle > 0 ? 0.04 : 0.0;

		this.group.rotateX(wavePitch + pitchSquat);
		this.group.rotateZ(waveRoll + rollHeel);

		// Update dynamic foaming wake ribbon and bow spray
		this.wake.update(worldX, worldZ, heading, speed, waveTime);
		this.bowSpray.update(speed, waveTime);

		// Animate shimmering golden shield when invulnerable
		if (this.isInvulnerable) {
			const pulse = 0.25 + 0.15 * Math.sin(waveTime * 8.0);
			(this.shieldMesh.material as THREE.MeshBasicMaterial).opacity = pulse;
			this.shieldMesh.rotation.y = waveTime * 1.5;
		}
	}

	setSailOpacity(opacity: number): void {
		const clamped = Math.max(0.1, Math.min(1.0, opacity));
		this.chaseSailOpacity = clamped;
		const effective = Math.min(clamped, this.currentShipOpacity);
		if (Math.abs(this.sailMaterial.opacity - effective) > 0.005) {
			this.sailMaterial.opacity = effective;
		}
		if (this.gltfClothMaterial && Math.abs(this.gltfClothMaterial.opacity - effective) > 0.005) {
			this.gltfClothMaterial.opacity = effective;
		}
	}

	getSailOpacity(): number {
		return this.sailMaterial.opacity;
	}

	getGunwaleWorldPos(side: 'port' | 'starboard'): THREE.Vector3 {
		this.group.updateMatrixWorld(true);
		const local = new THREE.Vector3(side === 'port' ? -3.4 : 3.4, 1.8, 0);
		return this.group.localToWorld(local);
	}

	dispose(): void {
		this.billboard.dispose();
		this.wake.dispose();
		this.bowSpray.dispose();
		this.group.traverse((obj) => {
			if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
				obj.geometry.dispose();
				if (Array.isArray(obj.material)) {
					obj.material.forEach((m) => m.dispose());
				} else {
					obj.material.dispose();
				}
			}
		});
	}
}
