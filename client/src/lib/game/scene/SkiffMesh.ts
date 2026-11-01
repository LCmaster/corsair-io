import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { sampleWaveHeight } from './Ocean';
import { worldToScene, headingToSceneYaw } from './coords';
import { WakeRibbon } from './WakeRibbon';
import { BowSpray } from './BowSpray';
import { ShipBillboard } from './ShipBillboard';
import { NauticalPalette } from './NauticalPalette';

let gltfSkiffTemplate: THREE.Group | null = null;
let gltfSkiffPromise: Promise<THREE.Group | null> | null = null;

export function getCachedSkiffModel(): THREE.Group | null {
	return gltfSkiffTemplate;
}

export function setCachedSkiffModel(template: THREE.Group | null): void {
	gltfSkiffTemplate = template;
}

export async function preloadSkiffModel(): Promise<THREE.Group | null> {
	if (gltfSkiffTemplate) return gltfSkiffTemplate;
	if (gltfSkiffPromise) return gltfSkiffPromise;
	if (typeof window === 'undefined') return null;

	gltfSkiffPromise = new Promise((resolve) => {
		const loader = new GLTFLoader();
		loader.load(
			'/models/skiff.glb',
			(gltf) => {
				gltfSkiffTemplate = gltf.scene;
				resolve(gltfSkiffTemplate);
			},
			undefined,
			(err) => {
				console.warn('Failed to load /models/skiff.glb, falling back to procedural mesh:', err);
				resolve(null);
			}
		);
	});
	return gltfSkiffPromise;
}

/**
 * Compact, agile single-masted Starter Skiff representation.
 * Uses client/static/models/skiff.glb (LOA ~6.6m, Beam ~2.0m).
 */
export class SkiffMesh {
	public readonly group: THREE.Group;
	public readonly proceduralGroup: THREE.Group;
	public readonly gltfGroup: THREE.Group;
	public readonly wake: WakeRibbon;
	public readonly bowSpray: BowSpray;
	public readonly billboard: ShipBillboard;
	private readonly shieldMesh: THREE.Mesh;
	private isDocked = false;
	private isInvulnerable = false;
	private currentShipOpacity = 1.0;
	private chaseSailOpacity = 1.0;
	private healthRatio = 1.0;
	private useGLTF = false;
	private readonly isSelf: boolean;
	private gltfClothMaterial?: THREE.MeshStandardMaterial;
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

		this.proceduralGroup = new THREE.Group();
		this.proceduralGroup.name = 'ProceduralSkiff';
		this.group.add(this.proceduralGroup);

		this.gltfGroup = new THREE.Group();
		this.gltfGroup.name = 'GLTFSkiff';
		this.group.add(this.gltfGroup);

		NauticalPalette.init();

		// Scaled Invulnerability Shield for Skiff hull
		this.shieldMesh = new THREE.Mesh(NauticalPalette.shieldGeo, NauticalPalette.shieldMat.clone());
		this.shieldMesh.scale.set(2.0, 2.0, 2.0);
		this.shieldMesh.position.set(0, 5.0, 0);
		this.shieldMesh.visible = false;
		this.group.add(this.shieldMesh);

		// Adjust billboard height to hover above Skiff's masthead (~15.7m)
		this.billboard.sprite.position.y = 17.5;

		// Procedural Fallback Hull (scaled starter skiff)
		const fallbackHullMat = new THREE.MeshStandardMaterial({
			color: isSelf ? 0x2e7d32 : 0x5d4037,
			roughness: 0.72,
			metalness: 0.12,
			transparent: true,
			opacity: this.currentShipOpacity
		});
		this.shipMaterials.push(fallbackHullMat);

		const hullBox = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.2, 20.0), fallbackHullMat);
		hullBox.name = 'ProceduralSkiffHull';
		hullBox.position.set(0, 1.1, 0);
		this.proceduralGroup.add(hullBox);

		// Single mast & yardarm fallback
		const mastMat = new THREE.MeshStandardMaterial({ color: 0x3e2723, roughness: 0.8 });
		const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 15.0, 8), mastMat);
		mast.position.set(0, 7.5, -1.5);
		this.proceduralGroup.add(mast);

		const sailMat = NauticalPalette.createSailMaterial();
		const sail = new THREE.Mesh(new THREE.PlaneGeometry(9.0, 7.5), sailMat);
		sail.position.set(0, 8.5, -1.8);
		this.proceduralGroup.add(sail);
		this.shipMaterials.push(sailMat);

		if (gltfSkiffTemplate) {
			this.applyGLTFModel(gltfSkiffTemplate);
		} else if (typeof window !== 'undefined') {
			preloadSkiffModel().then((template) => {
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

		// skiff.glb dimensions: LOA ~7.1m, Beam ~2.0m, Mast height ~5.5m
		// Scale = 3.2 produces LOA ~22.7m, Beam ~6.4m, Mast height ~15.7m
		// At scale 3.2, total hull vertical depth is ~3.0m, raising deck +1.56m above water
		const scale = 3.2;
		clone.scale.set(scale, scale, scale);
		// In Blender, length was on X (Bow +X, Stern -X) and width on Y.
		// Rotating +90 deg (Math.PI / 2) aligns Bow to Three.js -Z (Forward) and Starboard to +X (Right)
		clone.rotation.y = Math.PI / 2;
		// Keel is at mesh Y=0. Y=-0.6m submerges keel to 0.6m draft with deck sitting safely +1.55m above sea level
		clone.position.set(0, -0.6, 0);

		const sailTex = NauticalPalette.getSailTexture();

		const hullMat = new THREE.MeshStandardMaterial({
			color: this.isSelf ? 0x2e7d32 : 0x5d4037,
			roughness: 0.72,
			metalness: 0.12,
			transparent: true,
			opacity: this.currentShipOpacity,
			depthWrite: true
		});

		const deckMat = new THREE.MeshStandardMaterial({
			color: 0x8d6e63,
			roughness: 0.8,
			metalness: 0.05,
			transparent: true,
			opacity: this.currentShipOpacity,
			depthWrite: true
		});

		const mastMat = new THREE.MeshStandardMaterial({
			color: 0x3e2723,
			roughness: 0.85,
			metalness: 0.05,
			transparent: true,
			opacity: this.currentShipOpacity,
			depthWrite: true
		});

		const rudderMat = new THREE.MeshStandardMaterial({
			color: 0x4e342e,
			roughness: 0.75,
			metalness: 0.1,
			transparent: true,
			opacity: this.currentShipOpacity,
			depthWrite: true
		});

		const sailMatParams: THREE.MeshStandardMaterialParameters = {
			color: 0xf5f5f0,
			roughness: 0.88,
			metalness: 0.05,
			side: THREE.DoubleSide,
			transparent: true,
			opacity: Math.min(this.chaseSailOpacity, this.currentShipOpacity),
			depthWrite: true
		};
		if (sailTex) {
			// Skiff sail UV orientation requires a 180 deg rotation to display the skull upright
			const skiffSailTex = sailTex.clone();
			skiffSailTex.center.set(0.5, 0.5);
			skiffSailTex.rotation = Math.PI;
			skiffSailTex.needsUpdate = true;
			sailMatParams.map = skiffSailTex;
		}
		const clothMat = new THREE.MeshStandardMaterial(sailMatParams);
		this.gltfClothMaterial = clothMat;

		clone.traverse((child) => {
			if (child instanceof THREE.Mesh) {
				child.castShadow = true;
				child.receiveShadow = true;
				const lowerName = child.name.toLowerCase();
				if (lowerName.includes('deck')) {
					child.material = deckMat;
				} else if (lowerName.includes('hull')) {
					child.material = hullMat;
				} else if (lowerName.includes('mast')) {
					child.material = mastMat;
				} else if (lowerName.includes('ruder') || lowerName.includes('rudder')) {
					child.material = rudderMat;
				} else if (lowerName.includes('sail') || lowerName.includes('cloth')) {
					child.material = clothMat;
				} else {
					child.material = hullMat;
				}
			}
		});

		this.shipMaterials.push(hullMat, deckMat, mastMat, rudderMat, clothMat);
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
		this.group.position.set(scenePos.x, wave.y + damageSink, scenePos.z);

		const sceneYaw = headingToSceneYaw(heading);
		this.group.rotation.set(0, sceneYaw, 0);

		const cosH = Math.cos(heading);
		const sinH = Math.sin(heading);

		// Buoyant pitch and roll over waves with safe deck clearance above wave crests
		const wavePitch = (wave.normal.x * sinH + wave.normal.z * cosH) * 0.18;
		const waveRoll = (wave.normal.x * cosH - wave.normal.z * sinH) * 0.22;

		const speedRatio = Math.max(0, Math.min(1.0, speed / 35.0));
		const rollHeel = rudder * speedRatio * 0.10;
		const pitchSquat = throttle > 0 ? 0.02 : 0.0;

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
		if (this.gltfClothMaterial) {
			this.gltfClothMaterial.opacity = Math.min(clamped, this.currentShipOpacity);
		}
	}

	getSailOpacity(): number {
		return this.chaseSailOpacity;
	}

	getGunwaleWorldPos(side: 'port' | 'starboard'): THREE.Vector3 {
		this.group.updateMatrixWorld(true);
		const local = new THREE.Vector3(side === 'port' ? -3.2 : 3.2, 1.9, 0);
		return this.group.localToWorld(local);
	}

	dispose(): void {
		this.wake.dispose();
		this.billboard.dispose();
		this.bowSpray.dispose();
		this.shieldMesh.geometry.dispose();
		(this.shieldMesh.material as THREE.Material).dispose();
		if (this.gltfClothMaterial?.map) {
			this.gltfClothMaterial.map.dispose();
		}

		this.group.traverse((child) => {
			if (child instanceof THREE.Mesh) {
				child.geometry?.dispose();
				if (Array.isArray(child.material)) {
					child.material.forEach((m) => m.dispose());
				} else if (child.material) {
					child.material.dispose();
				}
			}
		});
	}
}

