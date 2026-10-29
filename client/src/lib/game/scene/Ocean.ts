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
	// Primary rolling swell (broad 55m wavelength, slow 1.0 m/s)
	amplitude1: 0.45,
	wavelength1: 55.0,
	speed1: 1.0,
	dir1: new THREE.Vector2(0.8, 0.6).normalize(),

	// Secondary angled cross swell (38m wavelength)
	amplitude2: 0.25,
	wavelength2: 38.0,
	speed2: 1.4,
	dir2: new THREE.Vector2(-0.6, 0.8).normalize(),

	// Fine surface ripples
	amplitude3: 0.10,
	wavelength3: 16.0,
	speed3: 2.2,
	dir3: new THREE.Vector2(0.9, -0.4).normalize(),

	amplitude4: 0.05,
	wavelength4: 10.0,
	speed4: 2.8,
	dir4: new THREE.Vector2(-0.3, -0.95).normalize()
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

	const k3 = (2 * Math.PI) / WaveParams.wavelength3;
	const phase3 = k3 * (WaveParams.dir3.x * x + WaveParams.dir3.y * z) + WaveParams.speed3 * time;
	const h3 = WaveParams.amplitude3 * Math.sin(phase3);

	const k4 = (2 * Math.PI) / WaveParams.wavelength4;
	const phase4 = k4 * (WaveParams.dir4.x * x + WaveParams.dir4.y * z) + WaveParams.speed4 * time;
	const h4 = WaveParams.amplitude4 * Math.sin(phase4);

	const y = h1 + h2 + h3 + h4;

	// Surface derivatives for normal
	const dhdx =
		WaveParams.amplitude1 * k1 * WaveParams.dir1.x * Math.cos(phase1) +
		WaveParams.amplitude2 * k2 * WaveParams.dir2.x * Math.cos(phase2) +
		WaveParams.amplitude3 * k3 * WaveParams.dir3.x * Math.cos(phase3) +
		WaveParams.amplitude4 * k4 * WaveParams.dir4.x * Math.cos(phase4);

	const dhdz =
		WaveParams.amplitude1 * k1 * WaveParams.dir1.y * Math.cos(phase1) +
		WaveParams.amplitude2 * k2 * WaveParams.dir2.y * Math.cos(phase2) +
		WaveParams.amplitude3 * k3 * WaveParams.dir3.y * Math.cos(phase3) +
		WaveParams.amplitude4 * k4 * WaveParams.dir4.y * Math.cos(phase4);

	const normal = new THREE.Vector3(-dhdx, 1.0, -dhdz).normalize();

	return { y, normal };
}

const MAX_TERRAIN = 16;

function createRadialOceanGeometry(size: number, segments: number): THREE.BufferGeometry {
	const geo = new THREE.PlaneGeometry(size, size, segments, segments);
	geo.rotateX(-Math.PI / 2);
	const pos = geo.attributes.position;
	const half = size / 2;
	for (let i = 0; i < pos.count; i++) {
		const u = pos.getX(i) / half; // in [-1, 1]
		const v = pos.getZ(i) / half; // in [-1, 1]
		// Power curve concentrates vertices near center (u, v = 0)
		const signU = u < 0 ? -1 : 1;
		const signV = v < 0 ? -1 : 1;
		const newU = signU * Math.pow(Math.abs(u), 1.8) * half;
		const newV = signV * Math.pow(Math.abs(v), 1.8) * half;
		pos.setX(i, newU);
		pos.setZ(i, newV);
	}
	geo.computeVertexNormals();
	return geo;
}

export class Ocean {
	public readonly mesh: THREE.Mesh;
	public readonly material: THREE.ShaderMaterial;
	private readonly size: number;
	private readonly segments: number;

	constructor(size = 6000, segments = 150) {
		this.size = size;
		this.segments = segments;

		const geometry = createRadialOceanGeometry(size, segments);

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
					
					// 4-Harmonic Gerstner spectrum synchronized with CPU
					// Harmonic 1: 55m primary rolling swell (A1=0.45, speed=1.0, dir=(0.8, 0.6))
					float k1 = 6.2831853 / 55.0;
					float phase1 = k1 * (0.8 * worldPosition.x + 0.6 * worldPosition.z) + 1.0 * uTime;
					float h1 = 0.45 * sin(phase1);

					// Harmonic 2: 38m angled cross swell (A2=0.25, speed=1.4, dir=(-0.6, 0.8))
					float k2 = 6.2831853 / 38.0;
					float phase2 = k2 * (-0.6 * worldPosition.x + 0.8 * worldPosition.z) + 1.4 * uTime;
					float h2 = 0.25 * sin(phase2);

					// Harmonic 3: 16m surface ripple (A3=0.10, speed=2.2, dir=(0.9, -0.4))
					float k3 = 6.2831853 / 16.0;
					float phase3 = k3 * (0.9 * worldPosition.x - 0.4 * worldPosition.z) + 2.2 * uTime;
					float h3 = 0.10 * sin(phase3);

					// Harmonic 4: 10m fine ripple (A4=0.05, speed=2.8, dir=(-0.3, -0.95))
					float k4 = 6.2831853 / 10.0;
					float phase4 = k4 * (-0.3 * worldPosition.x - 0.95 * worldPosition.z) + 2.8 * uTime;
					float h4 = 0.05 * sin(phase4);

					worldPosition.y = h1 + h2 + h3 + h4;
					vElevation = worldPosition.y;
					vWorldPos = worldPosition.xyz;

					// Analytical normal from 4-wave derivatives
					float dhdx = 0.45 * k1 * 0.8 * cos(phase1) +
					             0.25 * k2 * (-0.6) * cos(phase2) +
					             0.10 * k3 * 0.9 * cos(phase3) +
					             0.05 * k4 * (-0.3) * cos(phase4);

					float dhdz = 0.45 * k1 * 0.6 * cos(phase1) +
					             0.25 * k2 * 0.8 * cos(phase2) +
					             0.10 * k3 * (-0.4) * cos(phase3) +
					             0.05 * k4 * (-0.95) * cos(phase4);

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

					// 2. Optical depth absorption (Beer-Lambert law simulation)
					vec3 waterColor = uDeepColor;
					float alpha = 0.96; // Open ocean is deeply colored

					if (minShoreDist < 350.0) {
						if (minShoreDist < 60.0) {
							float t = clamp((minShoreDist + 15.0) / 75.0, 0.0, 1.0);
							waterColor = mix(uBeachColor, uShallowColor, t);
							// Crystal clear shallows revealing seabed caustics & reefs
							alpha = mix(0.70, 0.86, t);
						} else {
							float t = clamp((minShoreDist - 60.0) / 290.0, 0.0, 1.0);
							waterColor = mix(uShallowColor, uDeepColor, t);
							alpha = mix(0.86, 0.96, t);
						}
					}

					// 3. Modulate slightly with wave elevation for surface light play
					float waveMix = clamp((vElevation + 0.85) / 1.7, 0.0, 1.0);
					waterColor = mix(waterColor * 0.94, waterColor * 1.06, waveMix);

					// 4. Sunward subsurface scattering on wave crests
					vec3 viewDir = normalize(cameraPosition - vWorldPos);
					float sunViewDot = max(0.0, dot(-viewDir, uSunDir));
					float sss = pow(sunViewDot, 3.5) * smoothstep(0.15, 0.65, vElevation);
					vec3 sssColor = vec3(0.12, 0.88, 0.96);
					waterColor += sssColor * sss * 0.35;

					// 5. Sun specular highlights with organic multi-angle ripples (no checkerboard moiré)
					vec3 halfVec = normalize(uSunDir + viewDir);

					// Non-orthogonal directional micro-ripples to eliminate grid lattices
					vec2 d1 = vec2(0.53, 0.85);   // ~58 deg
					vec2 d2 = vec2(-0.83, 0.56);  // ~146 deg
					vec2 d3 = vec2(0.28, -0.96);  // ~286 deg

					float p1 = dot(vWorldPos.xz, d1) * 0.38 + uTime * 1.6;
					float p2 = dot(vWorldPos.xz, d2) * 0.58 - uTime * 1.9;
					float p3 = dot(vWorldPos.xz, d3) * 0.92 + uTime * 2.4;

					// Analytical 2D gradient of ripples
					vec2 rippleGrad =
						d1 * (cos(p1) * 0.032) +
						d2 * (cos(p2) * 0.024) +
						d3 * (cos(p3) * 0.015);

					vec3 perturbedNormal = normalize(vNormal + vec3(rippleGrad.x, 0.0, rippleGrad.y));

					float NdotH = max(0.0, dot(perturbedNormal, halfVec));

					// Distance attenuation to prevent far-field specular aliasing & moiré
					float distToCam = length(cameraPosition - vWorldPos);
					float specDistAtten = smoothstep(1000.0, 70.0, distToCam);

					// Dual-lobe specular: soft broad sheen + crisp glint
					float broadSheen = pow(NdotH, 16.0) * 0.16;
					float sharpGlint = pow(NdotH, 48.0) * 0.65;
					float specular = (broadSheen + sharpGlint) * specDistAtten;

					waterColor += vec3(1.0, 0.97, 0.88) * specular;

					// 6. Breaking surf foam line along island and sandbar edges
					if (minShoreDist < 30.0 && minShoreDist > -15.0) {
						float shoreNoise = sin(dot(vWorldPos.xz, vec2(0.707, 0.707)) * 0.32 + uTime * 2.0) * 0.6
						                 + sin(dot(vWorldPos.xz, vec2(-0.6, 0.8)) * 0.51 - uTime * 1.6) * 0.4;
						float foamDist = abs(minShoreDist - (2.5 + shoreNoise * 3.5));
						float shoreFoam = smoothstep(14.0, 0.0, foamDist);
						waterColor = mix(waterColor, uFoamColor, shoreFoam * 0.8);
						alpha = max(alpha, shoreFoam * 0.95);
					}

					// 7. Wave crest foam for whitecaps on swell peaks
					if (vElevation > 0.60) {
						float crestFoam = smoothstep(0.60, 0.85, vElevation);
						waterColor = mix(waterColor, uFoamColor, crestFoam * 0.65);
						alpha = max(alpha, crestFoam);
					}

					// 8. Horizon atmospheric fog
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
