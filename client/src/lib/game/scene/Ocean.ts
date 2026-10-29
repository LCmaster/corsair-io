import * as THREE from 'three';
import { worldToScene } from './coords';

export interface WaveSample {
	y: number;
	normal: THREE.Vector3;
}

export interface TerrainItem {
	x: number;
	z: number;
	radius: number;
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

const MAX_TERRAIN = 16;

export class Ocean {
	public readonly mesh: THREE.Mesh;
	public readonly material: THREE.ShaderMaterial;
	private readonly size: number;
	private readonly segments: number;

	constructor(size = 6000, segments = 150) {
		this.size = size;
		this.segments = segments;

		const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
		geometry.rotateX(-Math.PI / 2);

		const terrainVectors: THREE.Vector4[] = [];
		for (let i = 0; i < MAX_TERRAIN; i++) {
			terrainVectors.push(new THREE.Vector4(0, 0, 0, 0));
		}

		this.material = new THREE.ShaderMaterial({
			transparent: true,
			uniforms: {
				uTime: { value: 0 },
				uDeepColor: { value: new THREE.Color(0x09315c) }, // Deep Caribbean azure
				uShallowColor: { value: new THREE.Color(0x21b5cf) }, // Crystal turquoise shallows
				uBeachColor: { value: new THREE.Color(0x76e2ee) }, // Pale aqua-cyan near sand
				uFoamColor: { value: new THREE.Color(0xf6fcff) }, // Crisp white frothy surf
				uCausticColor: { value: new THREE.Color(0xa5f3fc) }, // Sunlight caustics
				uSunDir: { value: new THREE.Vector3(0.6, 0.7, 0.4).normalize() },
				uTerrainCount: { value: 0 },
				uTerrainPosRadius: { value: terrainVectors },
				uFogColor: { value: new THREE.Color(0xb2ebf2) }, // Matching SkyDome horizon haze
				uFogDensity: { value: 0.00065 }
			},
			vertexShader: `
				uniform float uTime;
				varying vec3 vWorldPos;
				varying float vElevation;
				varying vec3 vNormal;

				void main() {
					vec4 worldPosition = modelMatrix * vec4(position, 1.0);
					
					// Gerstner wave displacement based on world coordinates
					float k1 = 6.2831853 / 35.0;
					float phase1 = k1 * (0.8 * worldPosition.x + 0.6 * worldPosition.z) + 1.2 * uTime;
					float h1 = 1.2 * sin(phase1);

					float k2 = 6.2831853 / 18.0;
					float phase2 = k2 * (-0.5 * worldPosition.x + 0.866 * worldPosition.z) + 1.8 * uTime;
					float h2 = 0.6 * sin(phase2);

					worldPosition.y = h1 + h2;
					vElevation = worldPosition.y;
					vWorldPos = worldPosition.xyz;

					// Analytical normal from wave derivatives
					float dhdx = 1.2 * k1 * 0.8 * cos(phase1) + 0.6 * k2 * (-0.5) * cos(phase2);
					float dhdz = 1.2 * k1 * 0.6 * cos(phase1) + 0.6 * k2 * 0.866 * cos(phase2);
					vNormal = normalize(vec3(-dhdx, 1.0, -dhdz));

					gl_Position = projectionMatrix * viewMatrix * worldPosition;
				}
			`,
			fragmentShader: `
				uniform float uTime;
				uniform vec3 uDeepColor;
				uniform vec3 uShallowColor;
				uniform vec3 uBeachColor;
				uniform vec3 uFoamColor;
				uniform vec3 uCausticColor;
				uniform vec3 uSunDir;
				uniform int uTerrainCount;
				uniform vec4 uTerrainPosRadius[${MAX_TERRAIN}];
				uniform vec3 uFogColor;
				uniform float uFogDensity;

				varying vec3 vWorldPos;
				varying float vElevation;
				varying vec3 vNormal;

				void main() {
					// 1. Calculate minimum distance to nearest island or sandbar shoreline
					float minShoreDist = 9999.0;
					for (int i = 0; i < ${MAX_TERRAIN}; i++) {
						if (i >= uTerrainCount) break;
						vec4 t = uTerrainPosRadius[i];
						float distToCenter = length(vWorldPos.xz - t.xy);
						float distToShore = distToCenter - t.w;
						minShoreDist = min(minShoreDist, distToShore);
					}

					// 2. Base tropical color gradient based on distance to shoreline
					vec3 waterColor = uDeepColor;
					float alpha = 0.96; // Open ocean is deeply colored

					if (minShoreDist < 350.0) {
						if (minShoreDist < 60.0) {
							float t = clamp((minShoreDist + 10.0) / 70.0, 0.0, 1.0);
							waterColor = mix(uBeachColor, uShallowColor, t);
							// Translucent shallows: reveals underwater seabed and corals
							alpha = mix(0.82, 0.90, t);
						} else {
							float t = clamp((minShoreDist - 60.0) / 290.0, 0.0, 1.0);
							waterColor = mix(uShallowColor, uDeepColor, t);
							alpha = mix(0.90, 0.96, t);
						}
					}

					// 3. Modulate slightly with wave elevation for surface light play
					float waveMix = clamp((vElevation + 1.5) / 3.0, 0.0, 1.0);
					waterColor = mix(waterColor * 0.92, waterColor * 1.08, waveMix);

					// 4. High-frequency micro-ripple normal & Sun specular glitter
					vec3 viewDir = normalize(cameraPosition - vWorldPos);
					vec3 halfVec = normalize(uSunDir + viewDir);

					// Micro normal detail
					float microWave = sin(vWorldPos.x * 0.8 + uTime * 2.2) * cos(vWorldPos.z * 0.8 - uTime * 2.0);
					vec3 perturbedNormal = normalize(vNormal + vec3(microWave * 0.08, 0.0, microWave * 0.08));

					float NdotH = max(0.0, dot(perturbedNormal, halfVec));
					float specularGlint = pow(NdotH, 64.0) * 0.85;
					waterColor += vec3(1.0, 0.96, 0.85) * specularGlint;

					// 5. Shoreline surf foam ring along island/sandbar edges
					if (minShoreDist < 25.0 && minShoreDist > -15.0) {
						float shoreNoise = sin(vWorldPos.x * 0.4 + uTime * 2.5) * cos(vWorldPos.z * 0.4 - uTime * 2.0);
						float foamDist = abs(minShoreDist - (2.0 + shoreNoise * 3.0));
						float shoreFoam = smoothstep(12.0, 0.0, foamDist);
						waterColor = mix(waterColor, uFoamColor, shoreFoam * 0.75);
						alpha = max(alpha, shoreFoam * 0.9);
					}

					// 6. Wave crest foam for whitecaps on swell peaks
					if (vElevation > 1.35) {
						float crestFoam = smoothstep(1.35, 1.8, vElevation);
						waterColor = mix(waterColor, uFoamColor, crestFoam * 0.65);
						alpha = max(alpha, crestFoam);
					}

					// 7. Horizon atmospheric fog
					float dist = length(vWorldPos - cameraPosition);
					float fogFactor = 1.0 - exp(-pow(uFogDensity * dist, 2.0));
					fogFactor = clamp(fogFactor, 0.0, 1.0);

					vec3 finalColor = mix(waterColor, uFogColor, fogFactor);
					gl_FragColor = vec4(finalColor, alpha);
				}
			`
		});

		this.mesh = new THREE.Mesh(geometry, this.material);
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

	update(time: number, centerX = 0, centerZ = 0): void {
		this.material.uniforms.uTime.value = time;

		// Snap mesh position to vertex grid spacing to prevent vertex swimming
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
