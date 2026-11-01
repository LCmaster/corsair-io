import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { sampleWaveHeight } from './Ocean';
import { worldToScene, headingToSceneYaw } from './coords';
import { WakeRibbon } from './WakeRibbon';
import { BowSpray } from './BowSpray';
import { ShipBillboard } from './ShipBillboard';
import { NauticalPalette } from './NauticalPalette';
import { buildShipHull } from './builders/ShipHullBuilder';
import { buildShipRigging } from './builders/ShipRiggingBuilder';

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

export class SloopMesh {
	public readonly group: THREE.Group;
	public readonly proceduralGroup: THREE.Group;
	public readonly gltfGroup: THREE.Group;
	public readonly wake: WakeRibbon;
	public readonly bowSpray: BowSpray;
	public readonly billboard: ShipBillboard;
	public readonly hull: THREE.Group;
	private readonly sailMaterial: THREE.MeshStandardMaterial;
	private gltfClothMaterial?: THREE.MeshStandardMaterial;
	private readonly shieldMesh: THREE.Mesh;
	private isDocked = false;
	private isInvulnerable = false;
	private currentShipOpacity = 1.0;
	private chaseSailOpacity = 1.0;
	private healthRatio = 1.0;
	private useGLTF = false;
	private readonly isSelf: boolean;
	private readonly shipMaterials: (THREE.Material & { opacity: number; transparent: boolean })[] =
		[];

	constructor(isSelf = false) {
		this.isSelf = isSelf;
		this.group = new THREE.Group();
		this.wake = new WakeRibbon();
		this.bowSpray = new BowSpray();
		this.billboard = new ShipBillboard();

		this.group.add(this.bowSpray.group);
		this.group.add(this.billboard.sprite);

		// Position billboard clearly above the scaled Sloop masthead (~28m)
		this.billboard.sprite.position.y = 31.0;

		// Sub-groups for visual representation: Procedural and GLTF Model
		this.proceduralGroup = new THREE.Group();
		this.proceduralGroup.name = 'ProceduralShip';
		this.group.add(this.proceduralGroup);

		this.gltfGroup = new THREE.Group();
		this.gltfGroup.name = 'GLTFShip';
		this.group.add(this.gltfGroup);

		NauticalPalette.init();

		// Shimmering Golden Invulnerability Shield (shared geometry & material)
		this.shieldMesh = new THREE.Mesh(NauticalPalette.shieldGeo, NauticalPalette.shieldMat.clone());
		this.shieldMesh.scale.set(2.4, 2.4, 2.4);
		this.shieldMesh.position.set(0, 8.0, -2.0);
		this.shieldMesh.visible = false;
		this.group.add(this.shieldMesh);

		// 1. Procedural Hull
		const hullData = buildShipHull(isSelf);
		this.hull = hullData.group;
		this.proceduralGroup.add(this.hull);

		// 2. Procedural Rigging and Billowing Sails
		this.sailMaterial = NauticalPalette.createSailMaterial();
		const riggingData = buildShipRigging(this.sailMaterial);
		this.proceduralGroup.add(riggingData.group);

		// Track materials for safe harbor opacity transitions
		this.shipMaterials.push(
			...(hullData.materials as (THREE.Material & { opacity: number; transparent: boolean })[]),
			...(riggingData.materials as (THREE.Material & { opacity: number; transparent: boolean })[])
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
		// Scale = 8.8: LOA ~34.7m, Beam ~17.7m, Height ~28.4m (clearly larger than Skiff: LOA 22.7m, Beam 6.4m)
		const scale = 8.8;
		clone.scale.set(scale, scale, scale);
		clone.rotation.y = Math.PI;
		clone.position.set(0, -1.6, -1.2);

		const sailTex = NauticalPalette.getSailTexture();

		const boatMat = new THREE.MeshStandardMaterial({
			color: this.isSelf ? 0x2e7d32 : 0x5d4037,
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
			const step = 2.0 * dt;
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

	setHealth(health: number, maxHealth: number): void {
		this.healthRatio = Math.max(0, Math.min(1.0, maxHealth > 0 ? health / maxHealth : 1.0));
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
		const wave = sampleWaveHeight(worldX, worldZ, waveTime);
		const scenePos = worldToScene(worldX, worldZ);

		// Progressive sinking as hull takes waterlogging damage (up to -0.45m at 0 HP)
		const damageSink = -0.45 * (1.0 - this.healthRatio);
		this.group.position.set(scenePos.x, wave.y - 0.3 + damageSink, scenePos.z);

		const sceneYaw = headingToSceneYaw(heading);
		this.group.rotation.set(0, sceneYaw, 0);

		const cosH = Math.cos(heading);
		const sinH = Math.sin(heading);

		const wavePitch = (wave.normal.x * sinH + wave.normal.z * cosH) * 0.35;
		const waveRoll = (wave.normal.x * cosH - wave.normal.z * sinH) * 0.45;

		const speedRatio = Math.max(0, Math.min(1.0, speed / 25.0));
		const rollHeel = rudder * speedRatio * 0.15;
		const pitchSquat = throttle > 0 ? 0.04 : 0.0;

		this.group.rotateX(wavePitch + pitchSquat);
		this.group.rotateZ(waveRoll + rollHeel);

		this.wake.update(worldX, worldZ, heading, speed, waveTime);
		this.bowSpray.update(speed, waveTime);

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
		const local = new THREE.Vector3(side === 'port' ? -8.8 : 8.8, 4.2, 0);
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
