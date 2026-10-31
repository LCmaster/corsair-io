import * as THREE from 'three';

export class BowSpray {
	public readonly group: THREE.Group;
	private readonly leftWing: THREE.Mesh;
	private readonly rightWing: THREE.Mesh;
	private readonly material: THREE.ShaderMaterial;

	constructor() {
		this.group = new THREE.Group();
		this.group.name = 'BowSpray';

		// Streamlined spray geometry along ship prow
		const wingGeo = new THREE.PlaneGeometry(2.8, 5.5, 6, 8);
		wingGeo.rotateX(-Math.PI / 2);

		this.material = new THREE.ShaderMaterial({
			transparent: true,
			depthWrite: false,
			side: THREE.DoubleSide,
			uniforms: {
				uTime: { value: 0 },
				uOpacity: { value: 0 },
				uColor: { value: new THREE.Color(0xf6fcff) }
			},
			vertexShader: `
				varying vec2 vUv;
				void main() {
					vUv = uv;
					gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
				}
			`,
			fragmentShader: `
				uniform float uTime;
				uniform float uOpacity;
				uniform vec3 uColor;
				varying vec2 vUv;

				void main() {
					// Soft elliptical feathering: alpha smoothly drops to 0.0 at all four edges
					float edgeX = smoothstep(0.0, 0.40, vUv.x) * smoothstep(1.0, 0.60, vUv.x);
					float edgeY = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.35, vUv.y);

					// Dynamic rolling ripple noise
					float ripple = 0.70 + 0.30 * sin(vUv.y * 18.0 - uTime * 9.0 + vUv.x * 6.0);

					float alpha = edgeX * edgeY * ripple * uOpacity;
					if (alpha < 0.005) discard;

					gl_FragColor = vec4(uColor, alpha);
				}
			`
		});

		// Port spray wing (tucked flush along the bow water line)
		this.leftWing = new THREE.Mesh(wingGeo, this.material);
		this.leftWing.position.set(-1.0, 0.08, -7.0);
		this.leftWing.rotation.y = Math.PI / 8;
		this.leftWing.rotation.z = -Math.PI / 12;
		this.group.add(this.leftWing);

		// Starboard spray wing
		this.rightWing = new THREE.Mesh(wingGeo, this.material);
		this.rightWing.position.set(1.0, 0.08, -7.0);
		this.rightWing.rotation.y = -Math.PI / 8;
		this.rightWing.rotation.z = Math.PI / 12;
		this.group.add(this.rightWing);

		this.group.visible = false;
	}

	update(speed: number, time: number): void {
		// Only display noticeable spray when moving
		if (speed < 2.0) {
			this.group.visible = false;
			this.material.uniforms.uOpacity.value = 0;
			return;
		}

		this.group.visible = true;
		this.material.uniforms.uTime.value = time;

		const intensity = Math.min(1.2, speed / 20.0);
		const flutter = 1.0 + Math.sin(time * 14.0) * 0.08;

		this.group.scale.set(intensity * flutter, 1.0, intensity * flutter);
		this.material.uniforms.uOpacity.value = 0.55 * Math.min(1.0, intensity);
	}

	dispose(): void {
		this.leftWing.geometry.dispose();
		this.rightWing.geometry.dispose();
		this.material.dispose();
	}
}
