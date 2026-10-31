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

function createCloudTexture(): THREE.Texture | null {
	if (typeof document === 'undefined') return null;

	const canvas = document.createElement('canvas');
	canvas.width = 256;
	canvas.height = 256;
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;

	ctx.clearRect(0, 0, 256, 256);

	// Painterly multi-puff stylized cumulus
	const puffs = [
		{ x: 128, y: 138, r: 68 },
		{ x: 88, y: 148, r: 52 },
		{ x: 168, y: 148, r: 52 },
		{ x: 112, y: 108, r: 48 },
		{ x: 146, y: 114, r: 44 },
		{ x: 62, y: 162, r: 38 },
		{ x: 194, y: 162, r: 38 }
	];

	for (const p of puffs) {
		const grad = ctx.createRadialGradient(p.x, p.y - p.r * 0.25, p.r * 0.08, p.x, p.y, p.r);
		// Sunlit warm top highlight
		grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
		grad.addColorStop(0.55, 'rgba(240, 248, 255, 0.82)');
		// Subtle soft tropical blue-grey shadow base
		grad.addColorStop(0.85, 'rgba(195, 220, 240, 0.45)');
		grad.addColorStop(1.0, 'rgba(195, 220, 240, 0.0)');

		ctx.fillStyle = grad;
		ctx.beginPath();
		ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
		ctx.fill();
	}

	const texture = new THREE.CanvasTexture(canvas);
	texture.minFilter = THREE.LinearFilter;
	texture.magFilter = THREE.LinearFilter;
	return texture;
}

export class SkyDome {
	public readonly group: THREE.Group;
	public readonly domeMesh: THREE.Mesh;
	public readonly cloudsGroup: THREE.Group;
	private readonly skyMaterial: THREE.ShaderMaterial;
	private readonly cloudMaterial: THREE.SpriteMaterial;
	private readonly cloudTexture: THREE.Texture | null;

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

		// Layered billboard clouds
		this.cloudsGroup = new THREE.Group();
		this.cloudTexture = createCloudTexture();
		this.cloudMaterial = new THREE.SpriteMaterial({
			map: this.cloudTexture,
			transparent: true,
			depthWrite: false,
			opacity: 0.88
		});

		this.buildLayeredClouds(radius);
		this.group.add(this.cloudsGroup);
	}

	private buildLayeredClouds(radius: number): void {
		// Tier 1: Mid-distance cumulus clouds
		this.buildCloudTier(16, radius * 0.55, 95, 140, 100, 160);

		// Tier 2: Distant horizon atmospheric cloud banks
		this.buildCloudTier(22, radius * 0.78, 65, 110, 150, 240);
	}

	private buildCloudTier(
		clusterCount: number,
		ringRadius: number,
		minY: number,
		maxY: number,
		minScale: number,
		maxScale: number
	): void {
		for (let i = 0; i < clusterCount; i++) {
			const angle = (i / clusterCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
			const dist = ringRadius + (Math.random() - 0.5) * (ringRadius * 0.15);
			const clusterX = Math.cos(angle) * dist;
			const clusterZ = Math.sin(angle) * dist;
			const clusterY = minY + Math.random() * (maxY - minY);

			const clusterGroup = new THREE.Group();
			clusterGroup.position.set(clusterX, clusterY, clusterZ);

			// Each cloud cluster is formed by 3-5 layered billboard sprites
			const puffCount = 3 + Math.floor(Math.random() * 3);
			const clusterScale = minScale + Math.random() * (maxScale - minScale);

			for (let p = 0; p < puffCount; p++) {
				const sprite = new THREE.Sprite(this.cloudMaterial);
				const offsetX =
					(p - (puffCount - 1) / 2) * (clusterScale * 0.38) + (Math.random() - 0.5) * 15;
				const offsetY = (Math.random() - 0.4) * (clusterScale * 0.2);
				const offsetZ = (Math.random() - 0.5) * 20;

				sprite.position.set(offsetX, offsetY, offsetZ);

				const width = clusterScale * (0.8 + Math.random() * 0.4);
				const height = width * (0.45 + Math.random() * 0.15);
				sprite.scale.set(width, height, 1);

				clusterGroup.add(sprite);
			}

			this.cloudsGroup.add(clusterGroup);
		}
	}

	update(camX: number, camY: number, camZ: number, time: number): void {
		this.group.position.set(camX, camY, camZ);
		// Gently drift horizon clouds around the dome
		this.cloudsGroup.rotation.y = time * 0.002;
	}

	dispose(): void {
		this.domeMesh.geometry.dispose();
		this.skyMaterial.dispose();
		this.cloudTexture?.dispose();
		this.cloudMaterial.dispose();
	}
}
