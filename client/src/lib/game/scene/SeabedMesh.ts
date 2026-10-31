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
				uSandColor: { value: new THREE.Color(0xf4dcb4) }, // Sunlit shallow golden coral sand
				uDeepSandColor: { value: new THREE.Color(0x3e372c) }, // Deep sea trench silt
				uTerrainCount: { value: 0 },
				uTerrainPosRadius: { value: terrainVectors }
			},
			vertexShader: `
				uniform int uTerrainCount;
				uniform vec4 uTerrainPosRadius[${MAX_TERRAIN}];

				varying float vElevation;

				void main() {
					vec4 worldPosition = modelMatrix * vec4(position, 1.0);
					
					// Base ocean trench depth: -12.0m
					worldPosition.y = -12.0;

					// Smooth bathymetric slope: rises cleanly to -2.5m around islands ONLY
					// Sandbars have their own dedicated smooth 3D bathymetric mesh that slopes down to -12.0m
					float maxShoalLift = 0.0;
					for (int i = 0; i < ${MAX_TERRAIN}; i++) {
						if (i >= uTerrainCount) break;
						vec4 t = uTerrainPosRadius[i];
						if (t.z < 0.5) { // Islands only
							float dist = length(worldPosition.xz - t.xy);
							float normDist = dist / (t.w * 1.8);
							if (normDist < 1.0) {
								float lift = (1.0 - normDist * normDist) * 9.5;
								maxShoalLift = max(maxShoalLift, lift);
							}
						}
					}
					worldPosition.y += maxShoalLift;

					vElevation = worldPosition.y;
					gl_Position = projectionMatrix * viewMatrix * worldPosition;
				}
			`,
			fragmentShader: `
				uniform vec3 uSandColor;
				uniform vec3 uDeepSandColor;

				varying float vElevation;

				void main() {
					// Clean Wind Waker stylized bathymetric gradient (zero procedural grid noise)
					// Transitions smoothly from deep silt (-12m) to warm golden sand (-2.5m)
					float depthFactor = clamp((vElevation + 12.0) / 9.5, 0.0, 1.0);
					vec3 color = mix(uDeepSandColor, uSandColor, depthFactor);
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
			arr[i].set(scenePos.x, scenePos.z, item.isSandbar ? 1.0 : 0.0, item.radius);
		}
	}

	update(centerX: number, centerZ: number, _time = 0): void {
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
