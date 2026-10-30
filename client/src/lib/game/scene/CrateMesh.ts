import * as THREE from 'three';

/**
 * Creates a stylized wooden flotsam crate with iron-reinforced corners and cross-braces.
 */
export function createWoodenCrateMesh(): THREE.Group {
	const group = new THREE.Group();

	// Main weathered wooden crate body
	const bodyGeo = new THREE.BoxGeometry(2.4, 2.4, 2.4);
	const bodyMat = new THREE.MeshStandardMaterial({
		color: 0x825431, // Warm weathered oak
		roughness: 0.85,
		metalness: 0.1
	});
	const body = new THREE.Mesh(bodyGeo, bodyMat);
	body.castShadow = true;
	body.receiveShadow = true;
	group.add(body);

	// Dark iron trim/corner edge bands
	const trimGeo = new THREE.BoxGeometry(2.48, 2.48, 0.2);
	const trimMat = new THREE.MeshStandardMaterial({
		color: 0x2e3440, // Cast iron dark metal
		roughness: 0.5,
		metalness: 0.7
	});

	// Iron strapping around Z-axis and X-axis
	const strap1 = new THREE.Mesh(trimGeo, trimMat);
	group.add(strap1);

	const strap2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.48, 2.48), trimMat);
	group.add(strap2);

	// Top iron eyelet ring for grappling hook snagging
	const ringGeo = new THREE.TorusGeometry(0.3, 0.08, 8, 16);
	const ringMat = new THREE.MeshStandardMaterial({
		color: 0xd4af37, // Burnished brass ring
		roughness: 0.4,
		metalness: 0.8
	});
	const ring = new THREE.Mesh(ringGeo, ringMat);
	ring.position.set(0, 1.25, 0);
	ring.rotation.x = Math.PI / 2;
	group.add(ring);

	// Scale up by 1.8x for distinct visibility from ship deck
	group.scale.set(1.8, 1.8, 1.8);

	return group;
}

/**
 * Creates an ornate, gleaming royal gilded treasure chest with gold filigree and lock.
 */
export function createGoldenCrateMesh(): THREE.Group {
	const group = new THREE.Group();

	// Ornate ebony/mahogany chest base
	const baseGeo = new THREE.BoxGeometry(3.2, 1.6, 2.0);
	const woodMat = new THREE.MeshStandardMaterial({
		color: 0x241208, // Royal polished ebony mahogany
		roughness: 0.35,
		metalness: 0.15
	});
	const base = new THREE.Mesh(baseGeo, woodMat);
	base.position.set(0, 0.8, 0);
	base.castShadow = true;
	group.add(base);

	// Arched / rounded gilded chest lid
	const lidGeo = new THREE.CylinderGeometry(1.0, 1.0, 3.2, 16, 1, false, 0, Math.PI);
	const goldMat = new THREE.MeshStandardMaterial({
		color: 0xffd700, // Vibrant 24K Royal Gold
		roughness: 0.25,
		metalness: 0.9,
		emissive: 0x443000,
		emissiveIntensity: 0.4
	});
	const lid = new THREE.Mesh(lidGeo, goldMat);
	lid.rotation.z = Math.PI / 2;
	lid.position.set(0, 1.6, 0);
	group.add(lid);

	// Heavy golden corner reinforcements and bands
	const bandMat = new THREE.MeshStandardMaterial({
		color: 0xffc107, // Burnished golden banding
		roughness: 0.3,
		metalness: 0.85
	});

	// Left and Right Gold Straps
	const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.68, 2.08), bandMat);
	strapL.position.set(-1.0, 0.8, 0);
	group.add(strapL);

	const strapR = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.68, 2.08), bandMat);
	strapR.position.set(1.0, 0.8, 0);
	group.add(strapR);

	// Golden Keyhole Padlock on front
	const lockGeo = new THREE.BoxGeometry(0.4, 0.5, 0.2);
	const lock = new THREE.Mesh(lockGeo, goldMat);
	lock.position.set(0, 1.3, 1.05);
	group.add(lock);

	// Top Golden Hoist Ring
	const ringGeo = new THREE.TorusGeometry(0.35, 0.09, 8, 16);
	const ring = new THREE.Mesh(ringGeo, bandMat);
	ring.position.set(0, 2.65, 0);
	ring.rotation.x = Math.PI / 2;
	group.add(ring);

	// Scale up by 1.8x for distinct visibility from ship deck
	group.scale.set(1.8, 1.8, 1.8);

	return group;
}

