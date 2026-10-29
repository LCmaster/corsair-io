import * as THREE from 'three';

const SKY_VERTEX_SHADER = `
varying vec3 vWorldPosition;
varying vec3 vNormal;

void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAGMENT_SHADER = `
uniform vec3 zenithColor;
uniform vec3 horizonColor;
uniform vec3 sunColor;
uniform vec3 sunDirection;

varying vec3 vWorldPosition;
varying vec3 vNormal;

void main() {
    // Normalized direction from center of dome
    vec3 dir = normalize(vWorldPosition);
    float height = clamp(dir.y, 0.0, 1.0);

    // Atmospheric curve: sharp haze near the horizon transitioning to deep azure sky
    float horizonMix = pow(1.0 - height, 2.5);
    vec3 sky = mix(zenithColor, horizonColor, horizonMix);

    // Sun disc and golden atmospheric scattering glow
    float sunDot = max(0.0, dot(dir, normalize(sunDirection)));
    float sunGlow = pow(sunDot, 16.0) * 0.45;
    float sunDisc = smoothstep(0.997, 0.999, sunDot) * 1.5;

    vec3 finalColor = sky + (sunColor * (sunGlow + sunDisc));
    gl_FragColor = vec4(finalColor, 1.0);
}
`;

export class SkyDome {
	public readonly group: THREE.Group;
	public readonly domeMesh: THREE.Mesh;
	private readonly cloudsGroup: THREE.Group;
	private readonly skyMaterial: THREE.ShaderMaterial;
	private readonly cloudMaterial: THREE.MeshStandardMaterial;

	constructor(radius = 1600) {
		this.group = new THREE.Group();

		// Inverted sphere for the sky dome
		const skyGeo = new THREE.SphereGeometry(radius, 32, 20);
		this.skyMaterial = new THREE.ShaderMaterial({
			vertexShader: SKY_VERTEX_SHADER,
			fragmentShader: SKY_FRAGMENT_SHADER,
			uniforms: {
				zenithColor: { value: new THREE.Color(0x1565c0) }, // Deep Caribbean azure
				horizonColor: { value: new THREE.Color(0xb2ebf2) }, // Pale tropical haze
				sunColor: { value: new THREE.Color(0xfff8e7) }, // Warm tropical sun
				sunDirection: { value: new THREE.Vector3(0.6, 0.7, 0.4).normalize() }
			},
			side: THREE.BackSide,
			depthWrite: false
		});

		this.domeMesh = new THREE.Mesh(skyGeo, this.skyMaterial);
		this.group.add(this.domeMesh);

		// Horizon low-poly cumulus clouds ring
		this.cloudsGroup = new THREE.Group();
		this.cloudMaterial = new THREE.MeshStandardMaterial({
			color: 0xffffff,
			roughness: 0.9,
			metalness: 0.05,
			flatShading: true
		});

		this.buildHorizonClouds(radius * 0.72);
		this.group.add(this.cloudsGroup);
	}

	private buildHorizonClouds(ringRadius: number): void {
		const cloudPuffGeo = new THREE.DodecahedronGeometry(1, 1);
		const cloudCount = 28;

		for (let i = 0; i < cloudCount; i++) {
			const angle = (i / cloudCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.15;
			const dist = ringRadius + (Math.random() - 0.5) * 80;
			const clusterX = Math.cos(angle) * dist;
			const clusterZ = Math.sin(angle) * dist;
			const clusterY = 60 + Math.random() * 45;

			const clusterGroup = new THREE.Group();
			clusterGroup.position.set(clusterX, clusterY, clusterZ);

			// Each cloud is formed by 4 to 7 clumped low-poly puffs
			const puffCount = 5 + Math.floor(Math.random() * 3);
			const baseScale = 35 + Math.random() * 30;

			for (let p = 0; p < puffCount; p++) {
				const puff = new THREE.Mesh(cloudPuffGeo, this.cloudMaterial);
				const px = (p - puffCount / 2) * (baseScale * 0.75);
				const py = (Math.random() - 0.2) * (baseScale * 0.35);
				const pz = (Math.random() - 0.5) * (baseScale * 0.5);

				puff.position.set(px, py, pz);
				const s = baseScale * (0.8 + Math.random() * 0.5);
				puff.scale.set(s, s * 0.65, s);
				clusterGroup.add(puff);
			}

			this.cloudsGroup.add(clusterGroup);
		}
	}

	update(camX: number, camY: number, camZ: number, time: number): void {
		this.group.position.set(camX, camY, camZ);
		// Gently drift horizon clouds around the dome
		this.cloudsGroup.rotation.y = time * 0.003;
	}

	dispose(): void {
		this.domeMesh.geometry.dispose();
		this.skyMaterial.dispose();
		this.cloudMaterial.dispose();
		this.cloudsGroup.traverse((obj) => {
			if (obj instanceof THREE.Mesh) {
				obj.geometry.dispose();
			}
		});
	}
}
