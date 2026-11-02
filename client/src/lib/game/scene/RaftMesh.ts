import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { sampleWaveHeight } from './Ocean';
import { worldToScene, headingToSceneYaw } from './coords';
import { WakeRibbon } from './WakeRibbon';
import { BowSpray } from './BowSpray';
import { ShipBillboard } from './ShipBillboard';
import { NauticalPalette } from './NauticalPalette';

let gltfRaftTemplate: THREE.Group | null = null;
let gltfRaftPromise: Promise<THREE.Group | null> | null = null;

export function getCachedRaftModel(): THREE.Group | null {
	return gltfRaftTemplate;
}

export function setCachedRaftModel(template: THREE.Group | null): void {
	gltfRaftTemplate = template;
}

export async function preloadRaftModel(): Promise<THREE.Group | null> {
	if (gltfRaftTemplate) return gltfRaftTemplate;
	if (gltfRaftPromise) return gltfRaftPromise;
	if (typeof window === 'undefined') return null;

	gltfRaftPromise = new Promise((resolve) => {
		const loader = new GLTFLoader();
		loader.load(
			'/models/raft.glb',
			(gltf) => {
				gltfRaftTemplate = gltf.scene;
				resolve(gltfRaftTemplate);
			},
			undefined,
			(err) => {
				console.warn('Failed to load /models/raft.glb, falling back to procedural mesh:', err);
				resolve(null);
			}
		);
	});
	return gltfRaftPromise;
}

/**
 * Tier 0 Survival Raft representation.
 * Uses client/static/models/raft.glb (lashed driftwood logs, spar mast, rigging ropes, patched canvas sail).
 */
export class RaftMesh {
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
		this.proceduralGroup.name = 'ProceduralRaft';
		this.group.add(this.proceduralGroup);

		this.gltfGroup = new THREE.Group();
		this.gltfGroup.name = 'GLTFRaft';
		this.group.add(this.gltfGroup);

		NauticalPalette.init();

		// Scaled Invulnerability Shield for Raft
		this.shieldMesh = new THREE.Mesh(NauticalPalette.shieldGeo, NauticalPalette.shieldMat.clone());
		this.shieldMesh.scale.set(2.2, 1.8, 2.2);
		this.shieldMesh.position.set(0, 4.5, 0);
		this.shieldMesh.visible = false;
		this.group.add(this.shieldMesh);

		// Adjust billboard height to hover above Raft's masthead (~14.5m)
		this.billboard.sprite.position.y = 14.5;

		// Procedural Fallback Hull (lashed log raft)
		const fallbackLogMat = new THREE.MeshStandardMaterial({
			color: isSelf ? 0x2e7d32 : 0x5d4037,
			roughness: 0.85,
			metalness: 0.05,
			transparent: true,
			opacity: this.currentShipOpacity
		});
		this.shipMaterials.push(fallbackLogMat);

		const raftDeck = new THREE.Mesh(new THREE.BoxGeometry(8.0, 1.4, 12.0), fallbackLogMat);
		raftDeck.name = 'ProceduralRaftHull';
		raftDeck.position.set(0, 1.2, 0);
		this.proceduralGroup.add(raftDeck);

		// Central spar mast
		const mastMat = new THREE.MeshStandardMaterial({ color: 0x3e2723, roughness: 0.85 });
		const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 10.0, 8), mastMat);
		mast.position.set(0, 5.5, 0);
		this.proceduralGroup.add(mast);

		// Makeshift sail
		const sailMat = NauticalPalette.createSailMaterial();
		const sail = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 6.0), sailMat);
		sail.position.set(0, 6.5, -0.2);
		this.proceduralGroup.add(sail);
		this.shipMaterials.push(sailMat);

		if (gltfRaftTemplate) {
			this.applyGLTFModel(gltfRaftTemplate);
		} else if (typeof window !== 'undefined') {
			preloadRaftModel().then((template) => {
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

		// raft.glb dimensions: Deck ~5.0m LOA, ~3.65m Beam, Mast height ~3.35m
		// Scale = 3.0 produces Deck ~15.0m LOA, ~11.0m Beam, Mast height ~10.1m
		const scale = 3.0;
		clone.scale.set(scale, scale, scale);
		// In Blender, length was on X with pointed bow at -X and flat stern at +X.
		// Rotating -90 deg (-Math.PI / 2) aligns pointed Bow (-X) to Three.js -Z (Forward) and Starboard to +X (Right)
		clone.rotation.y = -Math.PI / 2;
		// Position Y=+0.45m raises deck freeboard so the raft floats buoyantly on top of the ocean (+1.44m above calm sea level)
		clone.position.set(0, 0.45, 0);

		const sailTex = NauticalPalette.getSailTexture();

		const deckLogsMat = new THREE.MeshStandardMaterial({
			color: this.isSelf ? 0x2e7d32 : 0x6d4c41,
			roughness: 0.82,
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

		const ropeMat = new THREE.MeshStandardMaterial({
			color: 0xc2a649,
			roughness: 0.9,
			metalness: 0.02,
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
			const raftSailTex = sailTex.clone();
			raftSailTex.center.set(0.5, 0.5);
			raftSailTex.rotation = Math.PI * 0.5;
			raftSailTex.needsUpdate = true;
			sailMatParams.map = raftSailTex;
		}
		const clothMat = new THREE.MeshStandardMaterial(sailMatParams);
		this.gltfClothMaterial = clothMat;

		clone.traverse((child) => {
			if (child instanceof THREE.Mesh) {
				child.castShadow = true;
				child.receiveShadow = true;
				const lowerName = child.name.toLowerCase();
				if (lowerName.includes('deck') || lowerName.includes('hull') || lowerName.includes('log')) {
					child.material = deckLogsMat;
				} else if (lowerName.includes('mast')) {
					child.material = mastMat;
				} else if (lowerName.includes('rope')) {
					child.material = ropeMat;
				} else if (lowerName.includes('sail') || lowerName.includes('cloth')) {
					child.material = clothMat;
				} else {
					child.material = deckLogsMat;
				}
			}
		});

		this.shipMaterials.push(deckLogsMat, mastMat, ropeMat, clothMat);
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

		// Progressive sinking as raft logs become waterlogged (up to -0.40m at 0 HP)
		const damageSink = -0.4 * (1.0 - this.healthRatio);
		this.group.position.set(scenePos.x, wave.y + damageSink, scenePos.z);

		const sceneYaw = headingToSceneYaw(heading);
		this.group.rotation.set(0, sceneYaw, 0);

		const cosH = Math.cos(heading);
		const sinH = Math.sin(heading);

		// Buoyant pitch and roll over waves
		const wavePitch = (wave.normal.x * sinH + wave.normal.z * cosH) * 0.16;
		const waveRoll = (wave.normal.x * cosH - wave.normal.z * sinH) * 0.2;

		const speedRatio = Math.max(0, Math.min(1.0, speed / 35.0));
		const rollHeel = rudder * speedRatio * 0.08;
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
		const local = new THREE.Vector3(side === 'port' ? -4.0 : 4.0, 1.2, 0);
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

