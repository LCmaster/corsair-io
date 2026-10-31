import * as THREE from 'three';
import { worldToScene } from './coords';

export interface TerrainItem {
	x: number;
	z: number;
	radius: number;
	isSandbar?: boolean;
	coastline?: [number, number][];
}

// 4-Harmonic Gerstner wave spectrum: all harmonics disperse naturally along the dominant
// wind heading (~28 deg) within a 42-degree fan to completely eliminate square/checkered patterns
export const WaveParams = {
	dir1: new THREE.Vector2(0.883, 0.469).normalize(), // Primary swell (heading +28 deg)
	dir2: new THREE.Vector2(0.719, 0.695).normalize(), // Secondary swell (heading +44 deg)
	dir3: new THREE.Vector2(0.985, 0.174).normalize(), // Surface ripple (heading +10 deg)
	dir4: new THREE.Vector2(0.616, 0.788).normalize(), // Fine wavelet (heading +52 deg)
	length1: 58.0,
	length2: 41.0,
	length3: 19.0,
	length4: 11.0,
	amplitude1: 0.42,
	amplitude2: 0.22,
	amplitude3: 0.09,
	amplitude4: 0.04,
	speed1: 1.0,
	speed2: 1.35,
	speed3: 2.1,
	speed4: 2.7
};

export function sampleWaveHeight(
	worldX: number,
	worldZ: number,
	time: number
): { y: number; normal: THREE.Vector3 } {
	const k1 = (2.0 * Math.PI) / WaveParams.length1;
	const k2 = (2.0 * Math.PI) / WaveParams.length2;
	const k3 = (2.0 * Math.PI) / WaveParams.length3;
	const k4 = (2.0 * Math.PI) / WaveParams.length4;

	const phase1 =
		k1 * (WaveParams.dir1.x * worldX + WaveParams.dir1.y * worldZ) + WaveParams.speed1 * time;
	const phase2 =
		k2 * (WaveParams.dir2.x * worldX + WaveParams.dir2.y * worldZ) + WaveParams.speed2 * time;
	const phase3 =
		k3 * (WaveParams.dir3.x * worldX + WaveParams.dir3.y * worldZ) + WaveParams.speed3 * time;
	const phase4 =
		k4 * (WaveParams.dir4.x * worldX + WaveParams.dir4.y * worldZ) + WaveParams.speed4 * time;

	const h1 = WaveParams.amplitude1 * Math.sin(phase1);
	const h2 = WaveParams.amplitude2 * Math.sin(phase2);
	const h3 = WaveParams.amplitude3 * Math.sin(phase3);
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

/**
 * Creates a high-density concentric ocean plane geometry centered at (0, 0).
 * Density is dense near the center (~1.5m spacing near the ship)
 * and smoothly falls off towards the horizon (covering 5000m+).
 */
function createRadialOceanGeometry(size: number, segments: number): THREE.BufferGeometry {
	const geo = new THREE.PlaneGeometry(size, size, segments, segments);
	geo.rotateX(-Math.PI / 2);
	const pos = geo.attributes.position;
	const half = size / 2;

	// Continuous cubic polynomial mapping: g(t) = c1*t + c2*t^2 + c3*t^3
	// High vertex density near t=0 (under the ship), expanding outwards to `half`
	const c1 = 0.06;
	const c2 = 0.24;
	const c3 = 0.7;

	for (let i = 0; i < pos.count; i++) {
		const u = pos.getX(i) / half; // in [-1, 1]
		const v = pos.getZ(i) / half; // in [-1, 1]

		const signU = u < 0 ? -1 : 1;
		const signV = v < 0 ? -1 : 1;
		const absU = Math.abs(u);
		const absV = Math.abs(v);

		const newU = signU * (c1 * absU + c2 * absU * absU + c3 * absU * absU * absU) * half;
		const newV = signV * (c1 * absV + c2 * absV * absV + c3 * absV * absV * absV) * half;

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

	constructor(size = 5000, segments = 200) {
		this.size = size;
		this.segments = segments;

		const geometry = createRadialOceanGeometry(size, segments);

		const terrainVectors: THREE.Vector4[] = [];
		for (let i = 0; i < MAX_TERRAIN; i++) {
			terrainVectors.push(new THREE.Vector4(0, 0, 0, 0));
		}

		// 32-sector radial distance map per island for organic shoreline evaluation
		const texWidth = 32;
		const texHeight = MAX_TERRAIN;
		const initialShoreData = new Float32Array(texWidth * texHeight * 4);
		for (let i = 0; i < texWidth * texHeight * 4; i += 4) {
			initialShoreData[i] = 200.0;
		}
		const shorelineTexture = new THREE.DataTexture(
			initialShoreData,
			texWidth,
			texHeight,
			THREE.RGBAFormat,
			THREE.FloatType
		);
		shorelineTexture.wrapS = THREE.RepeatWrapping;
		shorelineTexture.wrapT = THREE.ClampToEdgeWrapping;
		shorelineTexture.minFilter = THREE.LinearFilter;
		shorelineTexture.magFilter = THREE.LinearFilter;
		shorelineTexture.needsUpdate = true;

		this.material = new THREE.ShaderMaterial({
			transparent: true,
			uniforms: {
				uTime: { value: 0 },
				uDeepColor: { value: new THREE.Color(0x0b3d59) }, // Rich dark-blue / dark-turquoise (deep sea)
				uShallowColor: { value: new THREE.Color(0x2eb8d5) }, // Light Caribbean blue shallows
				uBeachColor: { value: new THREE.Color(0x9ee8f8) }, // Near-transparent light-blue near shores/sandbars
				uFoamColor: { value: new THREE.Color(0xf6fcff) }, // Crisp white surf froth
				uSunDir: { value: new THREE.Vector3(0.6, 0.7, 0.4).normalize() },
				uTerrainCount: { value: 0 },
				uTerrainPosRadius: { value: terrainVectors },
				uShorelineMap: { value: shorelineTexture },
				uFogColor: { value: new THREE.Color(0xb2ebf2) }, // Matching SkyDome horizon haze
				uFogNear: { value: 380.0 },
				uFogFar: { value: 800.0 }
			},
			vertexShader: `
				uniform float uTime;
				varying vec3 vWorldPos;
				varying float vElevation;
				varying vec3 vNormal;

				void main() {
					vec4 worldPosition = modelMatrix * vec4(position, 1.0);
					
					// 4-Harmonic Gerstner spectrum synchronized with CPU
					// All harmonics travel generally with the dominant wind (28 deg fan) to prevent checkered grids
					// Harmonic 1: 58m primary rolling swell (A1=0.42, speed=1.0, dir=(0.883, 0.469))
					float k1 = 6.2831853 / 58.0;
					float phase1 = k1 * (0.883 * worldPosition.x + 0.469 * worldPosition.z) + 1.0 * uTime;
					float h1 = 0.42 * sin(phase1);

					// Harmonic 2: 41m secondary swell (A2=0.22, speed=1.35, dir=(0.719, 0.695))
					float k2 = 6.2831853 / 41.0;
					float phase2 = k2 * (0.719 * worldPosition.x + 0.695 * worldPosition.z) + 1.35 * uTime;
					float h2 = 0.22 * sin(phase2);

					// Harmonic 3: 19m surface ripple (A3=0.09, speed=2.1, dir=(0.985, 0.174))
					float k3 = 6.2831853 / 19.0;
					float phase3 = k3 * (0.985 * worldPosition.x + 0.174 * worldPosition.z) + 2.1 * uTime;
					float h3 = 0.09 * sin(phase3);

					// Harmonic 4: 11m fine wavelet (A4=0.04, speed=2.7, dir=(0.616, 0.788))
					float k4 = 6.2831853 / 11.0;
					float phase4 = k4 * (0.616 * worldPosition.x + 0.788 * worldPosition.z) + 2.7 * uTime;
					float h4 = 0.04 * sin(phase4);

					worldPosition.y = h1 + h2 + h3 + h4;
					vElevation = worldPosition.y;
					vWorldPos = worldPosition.xyz;

					// Analytical normal from 4-wave derivatives
					float dhdx = 0.42 * k1 * 0.883 * cos(phase1) +
					             0.22 * k2 * 0.719 * cos(phase2) +
					             0.09 * k3 * 0.985 * cos(phase3) +
					             0.04 * k4 * 0.616 * cos(phase4);

					float dhdz = 0.42 * k1 * 0.469 * cos(phase1) +
					             0.22 * k2 * 0.695 * cos(phase2) +
					             0.09 * k3 * 0.174 * cos(phase3) +
					             0.04 * k4 * 0.788 * cos(phase4);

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
				uniform vec3 uSunDir;
				uniform int uTerrainCount;
				uniform vec4 uTerrainPosRadius[${MAX_TERRAIN}];
				uniform sampler2D uShorelineMap;
				uniform vec3 uFogColor;
				uniform float uFogNear;
				uniform float uFogFar;

				varying vec3 vWorldPos;
				varying float vElevation;
				varying vec3 vNormal;

				void main() {
					// 1. Calculate minimum distance to nearest island or sandbar shoreline
					float minIslandShoreDist = 9999.0;
					float minSandbarDist = 9999.0;
					for (int i = 0; i < ${MAX_TERRAIN}; i++) {
						if (i >= uTerrainCount) break;
						vec4 t = uTerrainPosRadius[i];
						float distToCenter = length(vWorldPos.xz - t.xy);
						float shoreRadius = t.w;

						if (t.z < 0.5) {
							// Island (emergent landmass with physical shoreline above water)
							float angle = atan(vWorldPos.z - t.y, vWorldPos.x - t.x);
							float organicRadius = t.w * (0.92 +
								0.12 * sin(angle * 2.0 + float(i) * 1.6) +
								0.07 * cos(angle * 3.0 - float(i) * 2.1) +
								0.04 * sin(angle * 5.0 + float(i) * 0.8));
							shoreRadius = organicRadius;
							float distToShore = distToCenter - shoreRadius;
							minIslandShoreDist = min(minIslandShoreDist, distToShore);
						} else {
							// Submerged sandbar shoal: effective radius covers the extended submarine apron (1.45x)
							float distToShoal = distToCenter - (shoreRadius * 1.45);
							minSandbarDist = min(minSandbarDist, distToShoal);
						}
					}

					// 2. Optical depth absorption & shallow transparency (clean Wind Waker gradient)
					vec3 waterColor = uDeepColor;
					float alpha = 0.95; // Deep sea is rich dark-blue/dark-turquoise

					if (minIslandShoreDist < 350.0) {
						if (minIslandShoreDist < 60.0) {
							float t = clamp((minIslandShoreDist + 15.0) / 75.0, 0.0, 1.0);
							waterColor = mix(uBeachColor, uShallowColor, t);
							// Near-transparent light-blue in shallows revealing clean golden seabed
							alpha = mix(0.24, 0.55, t);
						} else {
							float t = clamp((minIslandShoreDist - 60.0) / 290.0, 0.0, 1.0);
							waterColor = mix(uShallowColor, uDeepColor, t);
							alpha = mix(0.55, 0.95, t);
						}
					} else if (minSandbarDist < 160.0) {
						// Submerged shoal: gentle 300m cubic falloff matching the submarine apron
						float t = smoothstep(-140.0, 160.0, minSandbarDist);
						waterColor = mix(mix(uDeepColor, uShallowColor, 0.40), uDeepColor, t);
						alpha = mix(0.42, 0.95, t);
					}

					// 3. Modulate slightly with wave elevation for surface light play
					float waveMix = clamp((vElevation + 0.85) / 1.7, 0.0, 1.0);
					waterColor = mix(waterColor * 0.93, waterColor * 1.07, waveMix);

					// 4. Directional micro-ripples naturally dispersed along wind fan
					vec2 d1 = vec2(0.88, 0.47);   // ~28 deg
					vec2 d2 = vec2(0.72, 0.70);   // ~44 deg
					vec2 d3 = vec2(0.98, 0.17);   // ~10 deg

					float p1 = dot(vWorldPos.xz, d1) * 0.38 + uTime * 1.6;
					float p2 = dot(vWorldPos.xz, d2) * 0.58 - uTime * 1.9;
					float p3 = dot(vWorldPos.xz, d3) * 0.92 + uTime * 2.4;

					// Analytical 2D gradient of ripples
					vec2 rippleGrad =
						d1 * (cos(p1) * 0.022) +
						d2 * (cos(p2) * 0.016) +
						d3 * (cos(p3) * 0.011);

					vec3 perturbedNormal = normalize(vNormal + vec3(rippleGrad.x, 0.0, rippleGrad.y));

					// 5. Hemisphere ambient skylight (gives water rich dark-turquoise body from all angles)
					float skyHemisphere = clamp(perturbedNormal.y * 0.5 + 0.5, 0.0, 1.0);
					vec3 ambientSky = mix(waterColor * 0.88, vec3(0.10, 0.48, 0.68), skyHemisphere * 0.35);
					waterColor = mix(waterColor, ambientSky, 0.40);

					vec3 viewDir = normalize(cameraPosition - vWorldPos);

					// 6. Physical Schlick Fresnel reflection
					float NdotV = max(0.0, dot(perturbedNormal, viewDir));
					float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);
					waterColor = mix(waterColor, uFogColor, fresnel * 0.45);

					// 7. Sunward subsurface scattering on wave crests
					float sunViewDot = max(0.0, dot(-viewDir, uSunDir));
					float sss = pow(sunViewDot, 2.5) * smoothstep(0.05, 0.65, vElevation);
					vec3 sssColor = vec3(0.12, 0.92, 0.96);
					waterColor += sssColor * sss * 0.40;

					// 8. Dual-lobe PBR specular glitter (broad sheen + sharp glint)
					vec3 halfVec = normalize(uSunDir + viewDir);
					float NdotH = max(0.0, dot(perturbedNormal, halfVec));

					float distToCam = length(cameraPosition - vWorldPos);
					float specDistAtten = smoothstep(1400.0, 60.0, distToCam);

					float broadSheen = pow(NdotH, 14.0) * 0.22;
					float sharpGlint = pow(NdotH, 64.0) * 0.85;
					float specular = (broadSheen + sharpGlint) * specDistAtten;

					waterColor += vec3(1.0, 0.98, 0.90) * specular;

					// 9. Shoreline surf foam: smooth organic beach wash with gentle swell ebb & flow
					// ONLY generated for islands (emergent landmasses), NOT sandbars (submerged shoals)
					if (minIslandShoreDist < 32.0 && minIslandShoreDist > -18.0) {
						// Gentle large-scale curving along beach perimeter (no high-frequency sawteeth)
						float shoreCove = sin(vWorldPos.x * 0.045 + vWorldPos.z * 0.035 + uTime * 0.8) * 2.2;
						float washDist = minIslandShoreDist + shoreCove;

						// Solid beach wash: thickest right at the sand waterline, softly dissipating outward
						float shoreWash = smoothstep(16.0, -2.0, washDist);

						// Rhythmic rolling breaker crest that ebbs and flows with the ocean swell
						float swellPulse = sin(uTime * 1.5) * 2.5;
						float breaker = smoothstep(5.0, 0.0, abs(washDist - (6.5 + swellPulse)));

						// Combined velvety surf foam with soft feathered edges
						float shoreFoam = clamp(shoreWash * 0.68 + breaker * 0.42, 0.0, 1.0);
						waterColor = mix(waterColor, uFoamColor, shoreFoam * 0.85);
						alpha = max(alpha, shoreFoam * 0.90);
					}

					// 10. Horizon atmospheric fog (synchronized with scene linear fog 380m - 800m)
					float dist = length(vWorldPos - cameraPosition);
					float fogFactor = clamp((dist - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);

					vec3 finalColor = mix(waterColor, uFogColor, fogFactor);
					float finalAlpha = mix(alpha, 1.0, fogFactor);
					gl_FragColor = vec4(finalColor, finalAlpha);
				}
			`
		});

		this.mesh = new THREE.Mesh(geometry, this.material);
	}

	setTerrain(terrains: TerrainItem[]): void {
		const count = Math.min(terrains.length, MAX_TERRAIN);
		this.material.uniforms.uTerrainCount.value = count;

		const arr = this.material.uniforms.uTerrainPosRadius.value as THREE.Vector4[];
		const tex = this.material.uniforms.uShorelineMap.value as THREE.DataTexture;
		const shoreData = tex.image.data as Float32Array;

		for (let i = 0; i < count; i++) {
			const item = terrains[i];
			const scenePos = worldToScene(item.x, item.z);
			arr[i].set(scenePos.x, scenePos.z, item.isSandbar ? 1.0 : 0.0, item.radius);

			const rowOffset = i * 32 * 4;
			if (item.coastline && item.coastline.length > 0) {
				const polyLen = item.coastline.length;
				for (let j = 0; j < 32; j++) {
					const polyIdx = Math.floor((j / 32) * polyLen);
					const pt = item.coastline[polyIdx];
					const r = Math.hypot(pt[0], pt[1]);
					shoreData[rowOffset + j * 4] = r;
				}
			} else {
				for (let j = 0; j < 32; j++) {
					shoreData[rowOffset + j * 4] = item.radius;
				}
			}
		}
		tex.needsUpdate = true;
	}

	update(time: number, centerX = 0, centerZ = 0): void {
		this.material.uniforms.uTime.value = time;
		// Follow camera/ship position so the highest-density mesh region remains directly beneath the vessel
		this.mesh.position.set(centerX, 0, centerZ);
	}

	dispose(): void {
		this.mesh.geometry.dispose();
		const tex = this.material.uniforms.uShorelineMap?.value as THREE.DataTexture | undefined;
		if (tex) {
			tex.dispose();
		}
		this.material.dispose();
	}
}
