import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { sampleWaveHeight } from './Ocean';
import { worldToScene, headingToSceneYaw } from './coords';
import { WakeRibbon } from './WakeRibbon';
import { BowSpray } from './BowSpray';
import { ShipBillboard } from './ShipBillboard';
import { NauticalPalette } from './NauticalPalette';

let gltfGalleonTemplate: THREE.Group | null = null;
let gltfGalleonPromise: Promise<THREE.Group | null> | null = null;

export function getCachedGalleonModel(): THREE.Group | null {
	return gltfGalleonTemplate;
}

export function setCachedGalleonModel(template: THREE.Group | null): void {
	gltfGalleonTemplate = template;
}

export async function preloadGalleonModel(): Promise<THREE.Group | null> {
	if (gltfGalleonTemplate) return gltfGalleonTemplate;
	if (gltfGalleonPromise) return gltfGalleonPromise;
	if (typeof window === 'undefined') return null;

	gltfGalleonPromise = new Promise((resolve) => {
		const loader = new GLTFLoader();
		loader.load(
			'/models/galleon.glb',
			(gltf) => {
				gltfGalleonTemplate = gltf.scene;
				resolve(gltfGalleonTemplate);
			},
			undefined,
			(err) => {
				console.warn('Failed to load /models/galleon.glb, falling back to procedural mesh:', err);
				resolve(null);
			}
		);
	});
	return gltfGalleonPromise;
}

/**
 * Three-masted War Galleon representation.
 * Noticeably larger than the single-masted Sloop (LOA ~32.7m vs 14.2m).
 */
export class GalleonMesh {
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
		this.proceduralGroup.name = 'ProceduralGalleon';
		this.group.add(this.proceduralGroup);

		this.gltfGroup = new THREE.Group();
		this.gltfGroup.name = 'GLTFGalleon';
		this.group.add(this.gltfGroup);

		NauticalPalette.init();

		// Scaled Invulnerability Shield for larger Galleon hull
		this.shieldMesh = new THREE.Mesh(NauticalPalette.shieldGeo, NauticalPalette.shieldMat.clone());
		this.shieldMesh.scale.set(4.8, 4.8, 4.8);
		this.shieldMesh.position.set(0, 12.0, 0);
		this.shieldMesh.visible = false;
		this.group.add(this.shieldMesh);

		// Adjust billboard height to hover above Galleon's massive masthead (~54m)
		this.billboard.sprite.position.y = 58.0;

		// Procedural Fallback Hull (scaled for a stately multi-masted galleon)
		const fallbackHullMat = new THREE.MeshStandardMaterial({
			color: isSelf ? 0x2e7d32 : 0x5d4037,
			roughness: 0.72,
			metalness: 0.12,
			transparent: true,
			opacity: this.currentShipOpacity
		});
		this.shipMaterials.push(fallbackHullMat);

		const hullBox = new THREE.Mesh(new THREE.BoxGeometry(11.5, 6.0, 32.0), fallbackHullMat);
		hullBox.name = 'ProceduralGalleonHull';
		hullBox.position.set(0, 1.0, 0);
		this.proceduralGroup.add(hullBox);

		// 3 Procedural Masts for the fallback
		const mastMat = new THREE.MeshStandardMaterial({ color: 0x3e2723, roughness: 0.8 });
		for (const zOffset of [-8, 0, 8]) {
			const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 18, 8), mastMat);
			mast.position.set(0, 9.0, zOffset);
			this.proceduralGroup.add(mast);
		}

		if (gltfGalleonTemplate) {
			this.applyGLTFModel(gltfGalleonTemplate);
		} else if (typeof window !== 'undefined') {
			preloadGalleonModel().then((template) => {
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

		// galleon.glb: 1:1 meter scale (LOA 54.45m, Height 40.06m, Beam 30.46m)
		// Scale = 1.35: Massive 3-masted flagship scale (LOA ~70m, Height ~54m, Beam ~31m)
		const scale = 1.35;
		clone.scale.set(scale, scale, scale);
		clone.rotation.y = 0; // Model is natively forward-facing (-Z)
		clone.position.set(0, -4.8, 5.4); // Sink keel into water (draft ~4.5m) and center hull along Z pivot

		const galleonMat = new THREE.MeshStandardMaterial({
			color: this.isSelf ? 0x2e7d32 : 0x5d4037,
			roughness: 0.72,
			metalness: 0.12,
			transparent: true,
			opacity: this.currentShipOpacity,
			depthWrite: true
		});

		clone.traverse((child) => {
			if (child instanceof THREE.Mesh) {
				child.castShadow = true;
				child.receiveShadow = true;
				child.material = galleonMat;
			}
		});

		this.shipMaterials.push(galleonMat);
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
		this.group.position.set(scenePos.x, wave.y - 0.4 + damageSink, scenePos.z);

		const sceneYaw = headingToSceneYaw(heading);
		this.group.rotation.set(0, sceneYaw, 0);

		const cosH = Math.cos(heading);
		const sinH = Math.sin(heading);

		// Heavier vessel rolls and pitches with lower amplitude
		const wavePitch = (wave.normal.x * sinH + wave.normal.z * cosH) * 0.22;
		const waveRoll = (wave.normal.x * cosH - wave.normal.z * sinH) * 0.28;

		const speedRatio = Math.max(0, Math.min(1.0, speed / 25.0));
		const rollHeel = rudder * speedRatio * 0.1;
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
	}

	getSailOpacity(): number {
		return this.chaseSailOpacity;
	}

	getGunwaleWorldPos(side: 'port' | 'starboard'): THREE.Vector3 {
		this.group.updateMatrixWorld(true);
		const local = new THREE.Vector3(side === 'port' ? -15.4 : 15.4, 6.2, 0);
		return this.group.localToWorld(local);
	}

	dispose(): void {
		this.wake.dispose();
		this.billboard.dispose();
		this.bowSpray.dispose();
		this.shieldMesh.geometry.dispose();
		(this.shieldMesh.material as THREE.Material).dispose();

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

