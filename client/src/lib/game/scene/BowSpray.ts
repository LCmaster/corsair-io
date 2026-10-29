import * as THREE from 'three';

export class BowSpray {
	public readonly group: THREE.Group;
	private readonly leftWing: THREE.Mesh;
	private readonly rightWing: THREE.Mesh;
	private readonly material: THREE.MeshBasicMaterial;

	constructor() {
		this.group = new THREE.Group();
		this.group.name = 'BowSpray';

		// Foam sheet angled along ship prow
		const wingGeo = new THREE.PlaneGeometry(3.5, 7.0, 4, 6);
		wingGeo.rotateX(-Math.PI / 2);

		this.material = new THREE.MeshBasicMaterial({
			color: 0xf0faff,
			transparent: true,
			opacity: 0.65,
			side: THREE.DoubleSide,
			depthWrite: false
		});

		// Port spray wing (angled ~25 degrees outward)
		this.leftWing = new THREE.Mesh(wingGeo, this.material);
		this.leftWing.position.set(-1.2, 0.2, -7.5);
		this.leftWing.rotation.y = Math.PI / 7;
		this.leftWing.rotation.z = -Math.PI / 10;
		this.group.add(this.leftWing);

		// Starboard spray wing
		this.rightWing = new THREE.Mesh(wingGeo, this.material);
		this.rightWing.position.set(1.2, 0.2, -7.5);
		this.rightWing.rotation.y = -Math.PI / 7;
		this.rightWing.rotation.z = Math.PI / 10;
		this.group.add(this.rightWing);

		this.group.visible = false;
	}

	update(speed: number, time: number): void {
		if (speed < 1.5) {
			this.group.visible = false;
			return;
		}

		this.group.visible = true;
		const intensity = Math.min(1.2, speed / 22.0);
		const flutter = 1.0 + Math.sin(time * 12.0) * 0.12;

		this.group.scale.set(intensity * flutter, 1.0, intensity * flutter);
		this.material.opacity = Math.min(0.75, 0.25 + intensity * 0.5);
	}

	dispose(): void {
		this.leftWing.geometry.dispose();
		this.rightWing.geometry.dispose();
		this.material.dispose();
	}
}
