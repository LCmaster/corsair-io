import * as THREE from 'three';

export class BowSpray {
	public readonly group: THREE.Group;
	private readonly leftWing: THREE.Mesh;
	private readonly rightWing: THREE.Mesh;
	private readonly material: THREE.ShaderMaterial;

	constructor() {
		this.group = new THREE.Group();
		this.group.name = 'BowSpray';

		// Sleek, narrow spray geometry tucked tightly along the prow cutwater
		const wingGeo = new THREE.PlaneGeometry(0.85, 2.6, 6, 8);
		wingGeo.rotateX(-Math.PI / 2);

		this.material = new THREE.ShaderMaterial({
			transparent: true,
			depthWrite: false,
			blending: THREE.AdditiveBlending, // Pure additive froth: never dark, grey, or muddy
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
					// Smooth elliptical Gaussian falloff from center: zero sharp edges or polygon corners
					vec2 centered = (vUv - vec2(0.5, 0.5)) * vec2(2.2, 1.5);
					float distSq = dot(centered, centered);
					if (distSq > 1.0) discard;

					float gaussian = exp(-distSq * 3.5);

					// Dynamic rolling ripple noise
					float ripple = 0.75 + 0.25 * sin(vUv.y * 16.0 - uTime * 10.0 + vUv.x * 8.0);

					float alpha = gaussian * ripple * uOpacity;
					if (alpha < 0.005) discard;

					gl_FragColor = vec4(uColor, alpha);
				}
			`
		});

		// Port spray wing (tucked flush along the bow water line)
		this.leftWing = new THREE.Mesh(wingGeo, this.material);
		this.leftWing.position.set(-0.55, 0.05, -7.2);
		this.leftWing.rotation.y = Math.PI / 10;
		this.leftWing.rotation.z = -Math.PI / 16;
		this.leftWing.renderOrder = 4;
		this.group.add(this.leftWing);

		// Starboard spray wing
		this.rightWing = new THREE.Mesh(wingGeo, this.material);
		this.rightWing.position.set(0.55, 0.05, -7.2);
		this.rightWing.rotation.y = -Math.PI / 10;
		this.rightWing.rotation.z = Math.PI / 16;
		this.rightWing.renderOrder = 4;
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
