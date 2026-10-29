import * as THREE from 'three';
import { worldToScene } from './coords';
import type { TerrainItem } from './Ocean';

const MAX_TERRAIN = 16;

export class SeabedMesh {
	public readonly mesh: THREE.Mesh;
	public readonly material: THREE.ShaderMaterial;
	private readonly size: number;
	private readonly segments: number;

	constructor(size = 6000, segments = 120) {
		this.size = size;
		this.segments = segments;

		const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
		geometry.rotateX(-Math.PI / 2);

		const terrainVectors: THREE.Vector4[] = [];
		for (let i = 0; i < MAX_TERRAIN; i++) {
			terrainVectors.push(new THREE.Vector4(0, 0, 0, 0));
		}

		this.material = new THREE.ShaderMaterial({
			uniforms: {
				uTime: { value: 0 },
				uSandColor: { value: new THREE.Color(0xf4dcb4) }, // Sunlit shallow golden coral sand
				uDeepSandColor: { value: new THREE.Color(0x3e372c) }, // Deep sea trench silt
				uCausticColor: { value: new THREE.Color(0xc2fbfe) }, // Luminous sunlight caustics
				uTerrainCount: { value: 0 },
				uTerrainPosRadius: { value: terrainVectors }
			},
			vertexShader: `
				uniform float uTime;
				uniform int uTerrainCount;
				uniform vec4 uTerrainPosRadius[${MAX_TERRAIN}];

				varying vec3 vWorldPos;
				varying float vElevation;

				void main() {
					vec4 worldPosition = modelMatrix * vec4(position, 1.0);
					
					// Base ocean trench depth: -12.0m
					worldPosition.y = -12.0;

					// Subtle organic sandbanks undulation
					float wave = sin(worldPosition.x * 0.025) * cos(worldPosition.z * 0.025) * 0.8;
					worldPosition.y += wave;

					// Bathymetric slope: naturally rises to -2.5m around islands and sandbars
					float maxShoalLift = 0.0;
					for (int i = 0; i < ${MAX_TERRAIN}; i++) {
						if (i >= uTerrainCount) break;
						vec4 t = uTerrainPosRadius[i];
						float dist = length(worldPosition.xz - t.xy);
						float normDist = dist / (t.w * 1.8);
						if (normDist < 1.0) {
							float lift = (1.0 - normDist * normDist) * 9.5;
							maxShoalLift = max(maxShoalLift, lift);
						}
					}
					worldPosition.y += maxShoalLift;

					vElevation = worldPosition.y;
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
				varying float vElevation;

				void main() {
					// 1. Organic sand ripples
					float ripple1 = sin(vWorldPos.x * 0.45 + vWorldPos.z * 0.25);
					float ripple2 = cos(vWorldPos.x * 0.25 - vWorldPos.z * 0.45);
					float rippleMix = clamp((ripple1 * ripple2) * 0.5 + 0.5, 0.0, 1.0);

					// Bathymetric color blend: deep silt trenches (-12m) to warm golden shallows (-2.5m)
					float depthFactor = clamp((vElevation + 12.0) / 9.5, 0.0, 1.0);
					vec3 baseSand = mix(uDeepSandColor, uSandColor, depthFactor * 0.72 + rippleMix * 0.28);

					// 2. Animated sun caustics dancing on seabed
					float c1 = sin(vWorldPos.x * 0.22 + uTime * 1.5) * cos(vWorldPos.z * 0.22 - uTime * 1.3);
					float c2 = sin(vWorldPos.x * 0.45 - uTime * 2.0) * cos(vWorldPos.z * 0.45 + uTime * 1.8);
					float causticSamp = pow(clamp(c1 * 0.6 + c2 * 0.4 + 0.5, 0.0, 1.0), 3.0);

					// Caustics are bright in shallow waters and soften in deep trenches
					float causticIntensity = 0.50 * depthFactor;
					vec3 color = mix(baseSand, uCausticColor, causticSamp * causticIntensity);
					gl_FragColor = vec4(color, 1.0);
				}
			`
		});

		this.mesh = new THREE.Mesh(geometry, this.material);
		this.mesh.position.y = 0;
		this.mesh.receiveShadow = true;
	}

	setTerrain(terrains: TerrainItem[]): void {
		const count = Math.min(terrains.length, MAX_TERRAIN);
		this.material.uniforms.uTerrainCount.value = count;

		const arr = this.material.uniforms.uTerrainPosRadius.value as THREE.Vector4[];
		for (let i = 0; i < count; i++) {
			const item = terrains[i];
			const scenePos = worldToScene(item.x, item.z);
			arr[i].set(scenePos.x, scenePos.z, 0, item.radius);
		}
	}

	update(centerX: number, centerZ: number, time = 0): void {
		this.material.uniforms.uTime.value = time;

		// Snap to vertex grid spacing to prevent vertex swimming
		const gridStep = this.size / this.segments;
		const snappedX = Math.floor(centerX / gridStep) * gridStep;
		const snappedZ = Math.floor(centerZ / gridStep) * gridStep;
		this.mesh.position.set(snappedX, 0, snappedZ);
	}

	dispose(): void {
		this.mesh.geometry.dispose();
		this.material.dispose();
	}
}
