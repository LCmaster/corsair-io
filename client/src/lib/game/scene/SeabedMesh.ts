import * as THREE from 'three';

export class SeabedMesh {
	public readonly mesh: THREE.Mesh;
	public readonly material: THREE.ShaderMaterial;
	private readonly size: number;
	private readonly segments: number;

	constructor(size = 6000, segments = 100) {
		this.size = size;
		this.segments = segments;

		const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
		geometry.rotateX(-Math.PI / 2);

		this.material = new THREE.ShaderMaterial({
			uniforms: {
				uTime: { value: 0 },
				uSandColor: { value: new THREE.Color(0xd7ba89) },
				uDeepSandColor: { value: new THREE.Color(0x8d7a5b) },
				uCausticColor: { value: new THREE.Color(0xa5f3fc) }
			},
			vertexShader: `
				varying vec3 vWorldPos;

				void main() {
					vec4 worldPosition = modelMatrix * vec4(position, 1.0);
					
					// Subtle organic sandbanks undulation
					float wave = sin(worldPosition.x * 0.03) * cos(worldPosition.z * 0.03) * 0.8;
					worldPosition.y += wave;

					vWorldPos = worldPosition.xyz;
					gl_Position = projectionMatrix * viewMatrix * worldPosition;
				}
			`,
			fragmentShader: `
				uniform float uTime;
				uniform vec3 uSandColor;
				uniform vec3 uDeepSandColor;
				uniform vec3 uCausticColor;

				varying vec3 vWorldPos;

				void main() {
					// Procedural sand ripples
					float ripple1 = sin(vWorldPos.x * 0.5 + vWorldPos.z * 0.3);
					float ripple2 = cos(vWorldPos.x * 0.3 - vWorldPos.z * 0.5);
					float rippleMix = clamp((ripple1 * ripple2) * 0.5 + 0.5, 0.0, 1.0);

					vec3 baseSand = mix(uDeepSandColor, uSandColor, rippleMix * 0.3 + 0.7);

					// Animated sun caustics dancing on the seabed
					float c1 = sin(vWorldPos.x * 0.2 + uTime * 1.5);
					float c2 = cos(vWorldPos.z * 0.2 - uTime * 1.3);
					float caustic = pow(clamp(c1 * c2 * 0.5 + 0.5, 0.0, 1.0), 3.0);

					vec3 color = mix(baseSand, uCausticColor, caustic * 0.35);
					gl_FragColor = vec4(color, 1.0);
				}
			`
		});

		this.mesh = new THREE.Mesh(geometry, this.material);
		this.mesh.position.y = -6.5;
		this.mesh.receiveShadow = true;
	}

	update(centerX: number, centerZ: number, time = 0): void {
		this.material.uniforms.uTime.value = time;

		// Snap to vertex grid spacing to prevent shimmering
		const gridStep = this.size / this.segments;
		const snappedX = Math.floor(centerX / gridStep) * gridStep;
		const snappedZ = Math.floor(centerZ / gridStep) * gridStep;
		this.mesh.position.set(snappedX, -6.5, snappedZ);
	}

	dispose(): void {
		this.mesh.geometry.dispose();
		this.material.dispose();
	}
}
