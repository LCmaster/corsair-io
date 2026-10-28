import * as THREE from 'three';

export interface WaveSample {
	y: number;
	normal: THREE.Vector3;
}

// Wave parameters (visual only, synced between CPU ship bobbing and GPU shader)
export const WaveParams = {
	amplitude1: 1.2,
	wavelength1: 35.0,
	speed1: 1.2,
	dir1: new THREE.Vector2(0.8, 0.6).normalize(),

	amplitude2: 0.6,
	wavelength2: 18.0,
	speed2: 1.8,
	dir2: new THREE.Vector2(-0.5, 0.866).normalize()
};

/**
 * Samples visual wave height and surface normal at world coordinate (x, z).
 * Used by vessels to calculate authentic nautical pitch, roll, and bobbing.
 */
export function sampleWaveHeight(x: number, z: number, time: number): WaveSample {
	const k1 = (2 * Math.PI) / WaveParams.wavelength1;
	const phase1 = k1 * (WaveParams.dir1.x * x + WaveParams.dir1.y * z) + WaveParams.speed1 * time;
	const h1 = WaveParams.amplitude1 * Math.sin(phase1);

	const k2 = (2 * Math.PI) / WaveParams.wavelength2;
	const phase2 = k2 * (WaveParams.dir2.x * x + WaveParams.dir2.y * z) + WaveParams.speed2 * time;
	const h2 = WaveParams.amplitude2 * Math.sin(phase2);

	const y = h1 + h2;

	// Surface derivatives for normal
	const dhdx =
		WaveParams.amplitude1 * k1 * WaveParams.dir1.x * Math.cos(phase1) +
		WaveParams.amplitude2 * k2 * WaveParams.dir2.x * Math.cos(phase2);
	const dhdz =
		WaveParams.amplitude1 * k1 * WaveParams.dir1.y * Math.cos(phase1) +
		WaveParams.amplitude2 * k2 * WaveParams.dir2.y * Math.cos(phase2);

	const normal = new THREE.Vector3(-dhdx, 1.0, -dhdz).normalize();

	return { y, normal };
}

export class Ocean {
	public readonly mesh: THREE.Mesh;
	private readonly material: THREE.ShaderMaterial;

	constructor(size = 3000) {
		const geometry = new THREE.PlaneGeometry(size, size, 128, 128);
		geometry.rotateX(-Math.PI / 2);

		this.material = new THREE.ShaderMaterial({
			uniforms: {
				uTime: { value: 0 },
				uDeepColor: { value: new THREE.Color(0x061e38) },
				uShallowColor: { value: new THREE.Color(0x136b8a) },
				uFoamColor: { value: new THREE.Color(0x8ee3ff) }
			},
			vertexShader: `
				uniform float uTime;
				varying vec3 vWorldPos;
				varying float vElevation;

				void main() {
					vec3 pos = position;
					
					float k1 = 6.28318 / 35.0;
					float phase1 = k1 * (0.8 * pos.x + 0.6 * pos.z) + 1.2 * uTime;
					float h1 = 1.2 * sin(phase1);

					float k2 = 6.28318 / 18.0;
					float phase2 = k2 * (-0.5 * pos.x + 0.866 * pos.z) + 1.8 * uTime;
					float h2 = 0.6 * sin(phase2);

					pos.y = h1 + h2;
					vElevation = pos.y;

					vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
					vWorldPos = worldPosition.xyz;
					gl_Position = projectionMatrix * viewMatrix * worldPosition;
				}
			`,
			fragmentShader: `
				uniform vec3 uDeepColor;
				uniform vec3 uShallowColor;
				uniform vec3 uFoamColor;
				varying vec3 vWorldPos;
				varying float vElevation;

				void main() {
					float mixFactor = clamp((vElevation + 1.5) / 3.0, 0.0, 1.0);
					vec3 waterColor = mix(uDeepColor, uShallowColor, mixFactor);

					// Foam crest highlights
					if (vElevation > 1.3) {
						float foam = smoothstep(1.3, 1.8, vElevation);
						waterColor = mix(waterColor, uFoamColor, foam * 0.7);
					}

					gl_FragColor = vec4(waterColor, 0.92);
				}
			`,
			transparent: true
		});

		this.mesh = new THREE.Mesh(geometry, this.material);
	}

	update(time: number): void {
		this.material.uniforms.uTime.value = time;
	}

	dispose(): void {
		this.mesh.geometry.dispose();
		this.material.dispose();
	}
}
