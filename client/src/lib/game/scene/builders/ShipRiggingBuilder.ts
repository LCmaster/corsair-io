import * as THREE from 'three';
import { NauticalPalette } from '../NauticalPalette';

export interface BuiltRigging {
	group: THREE.Group;
	materials: THREE.Material[];
	sailMesh: THREE.Mesh;
}

/**
 * Procedural Masts, Billowing Cloth Sails, and Standing Rigging Builder.
 */
export function buildShipRigging(sailMaterial: THREE.MeshStandardMaterial): BuiltRigging {
	NauticalPalette.init();

	const riggingRoot = new THREE.Group();
	riggingRoot.name = 'RiggingAndSails';

	const darkMat = NauticalPalette.darkTrimMat;

	// 1. Tall Wooden Main Mast & Spars
	const mast = new THREE.Mesh(NauticalPalette.mainMastGeo, darkMat);
	mast.position.set(0, 11, -0.8);
	mast.castShadow = true;
	riggingRoot.add(mast);

	// Horizontal Yardarm Spars
	const yard = new THREE.Mesh(NauticalPalette.yardGeo, darkMat);
	yard.position.set(0, 17.5, -0.8);
	riggingRoot.add(yard);

	// Angled Bowsprit extending over the prow
	const bowsprit = new THREE.Mesh(NauticalPalette.bowspritGeo, darkMat);
	bowsprit.position.set(0, 3.8, -10.2);
	bowsprit.rotation.x = -Math.PI / 3.8;
	riggingRoot.add(bowsprit);

	// 2. Deformed curved billowing main sail
	const sailGeo = new THREE.PlaneGeometry(9.5, 12.5, 8, 8);
	const pos = sailGeo.attributes.position;
	for (let i = 0; i < pos.count; i++) {
		const x = pos.getX(i);
		const y = pos.getY(i);
		const nx = x / 4.75;
		const ny = y / 6.25;
		const billow = Math.max(0, (1.0 - nx * nx) * (1.0 - ny * ny)) * 2.2;
		pos.setZ(i, -billow);
	}
	sailGeo.computeVertexNormals();

	const mainSail = new THREE.Mesh(sailGeo, sailMaterial);
	mainSail.position.set(0, 11.5, -0.8);
	mainSail.castShadow = true;
	riggingRoot.add(mainSail);

	// 3. Triangular Jib Sail
	const jibGeo = new THREE.BufferGeometry();
	const jibVertices = new Float32Array([
		0,
		16.0,
		-1.0, // Masthead
		0,
		4.5,
		-13.5, // Bowsprit tip
		0,
		3.2,
		-6.5 // Bow cutwater
	]);
	jibGeo.setAttribute('position', new THREE.BufferAttribute(jibVertices, 3));
	jibGeo.computeVertexNormals();

	const jibSail = new THREE.Mesh(jibGeo, sailMaterial);
	riggingRoot.add(jibSail);

	// 4. Standing Nautical Rigging Lines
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
	rigging.name = 'Rigging';
	riggingRoot.add(rigging);

	return {
		group: riggingRoot,
		materials: [darkMat, sailMaterial, lineMat],
		sailMesh: mainSail
	};
}
