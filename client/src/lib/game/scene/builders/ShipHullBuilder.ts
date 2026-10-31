import * as THREE from 'three';
import { NauticalPalette } from '../NauticalPalette';

export interface BuiltHull {
	group: THREE.Group;
	materials: THREE.Material[];
}

/**
 * Procedural Tapered Wooden Hull Builder.
 * Reuses geometries and materials from NauticalPalette to avoid GPU allocations.
 */
export function buildShipHull(isSelf = false): BuiltHull {
	NauticalPalette.init();

	const hull = new THREE.Group();
	hull.name = 'Hull';

	const woodMat = isSelf ? NauticalPalette.playerWoodMat : NauticalPalette.npcWoodMat;
	const darkMat = NauticalPalette.darkTrimMat;
	const brassMat = NauticalPalette.brassMat;
	const ironMat = NauticalPalette.ironMat;

	// 1. Midship hull block
	const midHull = new THREE.Mesh(NauticalPalette.midHullGeo, woodMat);
	midHull.position.set(0, 1.2, 0);
	midHull.castShadow = true;
	midHull.receiveShadow = true;
	hull.add(midHull);

	// 2. Flared Bow cutwater wedge (-Z)
	const bow = new THREE.Mesh(NauticalPalette.bowGeo, woodMat);
	bow.position.set(0, 1.2, -6.8);
	bow.scale.set(1.0, 1.0, 1.4);
	bow.castShadow = true;
	hull.add(bow);

	// 3. Poop deck castle (+Z)
	const poopDeck = new THREE.Mesh(NauticalPalette.poopDeckGeo, darkMat);
	poopDeck.position.set(0, 2.8, 3.5);
	poopDeck.castShadow = true;
	poopDeck.receiveShadow = true;
	hull.add(poopDeck);

	// 4. Helm wheel station
	const helmStand = new THREE.Mesh(NauticalPalette.helmStandGeo, darkMat);
	helmStand.position.set(0, 4.3, 3.2);
	hull.add(helmStand);

	const helmWheel = new THREE.Mesh(NauticalPalette.helmWheelGeo, brassMat);
	helmWheel.position.set(0, 4.8, 3.2);
	hull.add(helmWheel);

	// 5. Stern lantern
	const lantern = new THREE.Mesh(NauticalPalette.lanternGeo, brassMat);
	lantern.name = 'SternLantern';
	lantern.position.set(0, 4.5, 5.8);
	hull.add(lantern);

	// 6. Protruding Cast-Iron Cannons along Port & Starboard Gunports
	const cannonsGroup = new THREE.Group();
	cannonsGroup.name = 'Cannons';

	const cannonZPositions = [-1.5, 1.5];
	for (const z of cannonZPositions) {
		// Port Cannon (-X)
		const portCannon = new THREE.Mesh(NauticalPalette.cannonBarrelGeo, ironMat);
		portCannon.position.set(-3.2, 1.6, z);
		portCannon.rotation.y = -Math.PI / 2;
		portCannon.castShadow = true;
		cannonsGroup.add(portCannon);

		// Starboard Cannon (+X)
		const stbdCannon = new THREE.Mesh(NauticalPalette.cannonBarrelGeo, ironMat);
		stbdCannon.position.set(3.2, 1.6, z);
		stbdCannon.rotation.y = Math.PI / 2;
		stbdCannon.castShadow = true;
		cannonsGroup.add(stbdCannon);
	}
	hull.add(cannonsGroup);

	return {
		group: hull,
		materials: [woodMat, darkMat, brassMat, ironMat]
	};
}
