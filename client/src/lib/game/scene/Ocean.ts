import * as THREE from 'three';
import { worldToScene } from './coords';

export interface TerrainItem {
	x: number;
	z: number;
	radius: number;
}

// 4-Harmonic Gerstner wave spectrum tuned for tropical Caribbean waters
export const WaveParams = {
	dir1: new THREE.Vector2(0.8, 0.6).normalize(),
	dir2: new THREE.Vector2(-0.6, 0.8).normalize(),
	dir3: new THREE.Vector2(0.9, -0.4).normalize(),
	dir4: new THREE.Vector2(-0.3, -0.95).normalize(),
	length1: 55.0,
	length2: 38.0,
	length3: 16.0,
	length4: 10.0,
	amplitude1: 0.45,
	amplitude2: 0.25,
	amplitude3: 0.10,
	amplitude4: 0.05,
	speed1: 1.0,
	speed2: 1.4,
	speed3: 2.2,
	speed4: 2.8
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

	const phase1 = k1 * (WaveParams.dir1.x * worldX + WaveParams.dir1.y * worldZ) + WaveParams.speed1 * time;
	const phase2 = k2 * (WaveParams.dir2.x * worldX + WaveParams.dir2.y * worldZ) + WaveParams.speed2 * time;
	const phase3 = k3 * (WaveParams.dir3.x * worldX + WaveParams.dir3.y * worldZ) + WaveParams.speed3 * time;
	const phase4 = k4 * (WaveParams.dir4.x * worldX + WaveParams.dir4.y * worldZ) + WaveParams.speed4 * time;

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

function loadTextureSafe(url: string): THREE.Texture {
	if (typeof document !== 'undefined') {
		const loader = new THREE.TextureLoader();
		const tex = loader.load(url);
		tex.wrapS = THREE.RepeatWrapping;
		tex.wrapT = THREE.RepeatWrapping;
		return tex;
	}
	const tex = new THREE.Texture();
	tex.wrapS = THREE.RepeatWrapping;
	tex.wrapT = THREE.RepeatWrapping;
	return tex;
}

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
	private readonly normalTexture: THREE.Texture;
	private readonly causticTexture: THREE.Texture;
	private readonly foamTexture: THREE.Texture;

	constructor(size = 6000, segments = 150) {
		this.size = size;
		this.segments = segments;

		const geometry = createRadialOceanGeometry(size, segments);

		const terrainVectors: THREE.Vector4[] = [];
		for (let i = 0; i < MAX_TERRAIN; i++) {
			terrainVectors.push(new THREE.Vector4(0, 0, 0, 0));
		}

		// Load baked seamless PBR textures
		this.normalTexture = loadTextureSafe('/textures/water/water_normal.png');
		this.causticTexture = loadTextureSafe('/textures/water/water_caustic.png');
		this.foamTexture = loadTextureSafe('/textures/water/water_foam.png');

		this.material = new THREE.ShaderMaterial({
			transparent: true,
			uniforms: {
				uTime: { value: 0 },
				uNormalMap: { value: this.normalTexture },
				uCausticMap: { value: this.causticTexture },
				uFoamMap: { value: this.foamTexture },
				uDeepColor: { value: new THREE.Color(0x13658d) }, // Vibrant Caribbean azure (not murky black)
				uShallowColor: { value: new THREE.Color(0x1ec3d4) }, // Crystal turquoise shallows
				uBeachColor: { value: new THREE.Color(0x62efe3) }, // Pale aqua-cyan near sandbars
				uFoamColor: { value: new THREE.Color(0xf6fcff) }, // Crisp white surf froth
				uCausticColor: { value: new THREE.Color(0xbaf7fc) }, // Sunlight caustics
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
				uniform sampler2D uNormalMap;
				uniform sampler2D uCausticMap;
				uniform sampler2D uFoamMap;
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

					// 2. Optical depth absorption & shallow transparency (exposing corals & sandbars)
					vec3 waterColor = uDeepColor;
					float alpha = 0.96; // Deep sea is rich and opaque

					if (minShoreDist < 350.0) {
						if (minShoreDist < 60.0) {
							float t = clamp((minShoreDist + 15.0) / 75.0, 0.0, 1.0);
							waterColor = mix(uBeachColor, uShallowColor, t);
							// Crystal clear shallows revealing seabed caustics & reefs
							alpha = mix(0.58, 0.78, t);
						} else {
							float t = clamp((minShoreDist - 60.0) / 290.0, 0.0, 1.0);
							waterColor = mix(uShallowColor, uDeepColor, t);
							alpha = mix(0.78, 0.96, t);
						}
					}

					// 3. Modulate slightly with wave elevation for surface light play
					float waveMix = clamp((vElevation + 0.85) / 1.7, 0.0, 1.0);
					waterColor = mix(waterColor * 0.94, waterColor * 1.08, waveMix);

					// 4. Dual scrolling PBR normal map sampling (Macro wavelets + micro ripples)
					vec2 uvMacro = vWorldPos.xz * 0.042 + vec2(uTime * 0.022, uTime * 0.012);
					vec2 uvMicro = vWorldPos.xz * 0.145 - vec2(uTime * 0.018, -uTime * 0.028);

					vec3 nMacro = texture2D(uNormalMap, uvMacro).rgb * 2.0 - 1.0;
					vec3 nMicro = texture2D(uNormalMap, uvMicro).rgb * 2.0 - 1.0;

					// Reoriented normal blend
					vec3 blendedNormalMap = normalize(vec3(nMacro.xy * 0.7 + nMicro.xy * 0.5, nMacro.z * nMicro.z));

					// Perturb world normal
					vec3 perturbedNormal = normalize(vec3(
						vNormal.x + blendedNormalMap.x * 0.35,
						vNormal.y * blendedNormalMap.z,
						vNormal.z + blendedNormalMap.y * 0.35
					));

					// 5. Hemisphere ambient skylight (gives water vibrant tropical body from all angles)
					float skyHemisphere = clamp(perturbedNormal.y * 0.5 + 0.5, 0.0, 1.0);
					vec3 ambientSky = mix(waterColor * 0.85, vec3(0.20, 0.72, 0.92), skyHemisphere * 0.35);
					waterColor = mix(waterColor, ambientSky, 0.55);

					vec3 viewDir = normalize(cameraPosition - vWorldPos);

					// 6. Physical Schlick Fresnel reflection
					float NdotV = max(0.0, dot(perturbedNormal, viewDir));
					float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);
					// Glancing angles reflect horizon sky color
					waterColor = mix(waterColor, uFogColor, fresnel * 0.50);

					// 7. Sunlight Caustics in shallow waters
					if (minShoreDist < 180.0) {
						vec2 causticUv1 = vWorldPos.xz * 0.075 + vec2(uTime * 0.035, uTime * 0.018);
						vec2 causticUv2 = vWorldPos.xz * 0.075 - vec2(uTime * 0.025, -uTime * 0.032);
						float c1 = texture2D(uCausticMap, causticUv1).r;
						float c2 = texture2D(uCausticMap, causticUv2).r;
						float causticSamp = min(c1, c2) * 1.5;

						float shallowFactor = smoothstep(180.0, 5.0, minShoreDist);
						waterColor += uCausticColor * causticSamp * shallowFactor * 0.65;
					}

					// 8. Sunward subsurface scattering on wave crests
					float sunViewDot = max(0.0, dot(-viewDir, uSunDir));
					float sss = pow(sunViewDot, 2.5) * smoothstep(0.05, 0.65, vElevation);
					vec3 sssColor = vec3(0.12, 0.92, 0.96);
					waterColor += sssColor * sss * 0.45;

					// 9. Dual-lobe PBR specular glitter (broad sheen + sharp glint)
					vec3 halfVec = normalize(uSunDir + viewDir);
					float NdotH = max(0.0, dot(perturbedNormal, halfVec));

					float distToCam = length(cameraPosition - vWorldPos);
					float specDistAtten = smoothstep(1400.0, 60.0, distToCam);

					float broadSheen = pow(NdotH, 14.0) * 0.25;
					float sharpGlint = pow(NdotH, 64.0) * 0.88;
					float specular = (broadSheen + sharpGlint) * specDistAtten;

					waterColor += vec3(1.0, 0.98, 0.90) * specular;

					// 10. Shoreline surf breaker foam along islands and sandbars (NO open-sea honeycomb patches)
					if (minShoreDist < 30.0 && minShoreDist > -15.0) {
						vec2 foamUv = vWorldPos.xz * 0.09 + vec2(uTime * 0.012, uTime * 0.018);
						float foamTex = texture2D(uFoamMap, foamUv).a;
						float shoreNoise = sin(dot(vWorldPos.xz, vec2(0.707, 0.707)) * 0.32 + uTime * 2.0) * 0.6
						                 + sin(dot(vWorldPos.xz, vec2(-0.6, 0.8)) * 0.51 - uTime * 1.6) * 0.4;
						float foamDist = abs(minShoreDist - (2.5 + shoreNoise * 3.5));
						float shoreFoam = smoothstep(14.0, 0.0, foamDist) * foamTex;
						waterColor = mix(waterColor, uFoamColor, shoreFoam * 0.88);
						alpha = max(alpha, shoreFoam * 0.94);
					}

					// 11. Horizon atmospheric fog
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
		this.normalTexture?.dispose();
		this.causticTexture?.dispose();
		this.foamTexture?.dispose();
	}
}
