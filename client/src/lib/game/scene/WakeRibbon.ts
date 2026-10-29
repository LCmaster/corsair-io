import * as THREE from 'three';
import { sampleWaveHeight } from './Ocean';
import { worldToScene, headingToSceneYaw } from './coords';

interface WakeSample {
	time: number;
	left: THREE.Vector3;
	right: THREE.Vector3;
}

const MAX_SAMPLES = 60;
const WAKE_LIFETIME = 3.5; // seconds
const MIN_SPEED = 0.5;
const SAMPLE_INTERVAL = 0.06; // ~16 Hz

export class WakeRibbon {
	public readonly mesh: THREE.Mesh;
	private readonly geometry: THREE.BufferGeometry;
	private readonly material: THREE.ShaderMaterial;

	private readonly samples: WakeSample[] = [];
	private lastSampleTime = 0;

	private readonly positions: Float32Array;
	private readonly uvs: Float32Array;

	constructor() {
		this.geometry = new THREE.BufferGeometry();

		const maxVertices = MAX_SAMPLES * 2;
		this.positions = new Float32Array(maxVertices * 3);
		this.uvs = new Float32Array(maxVertices * 2);

		this.geometry.setAttribute(
			'position',
			new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage)
		);
		this.geometry.setAttribute(
			'uv',
			new THREE.BufferAttribute(this.uvs, 2).setUsage(THREE.DynamicDrawUsage)
		);

		// Pre-allocate index buffer for quads
		const indexCount = (MAX_SAMPLES - 1) * 6;
		const indices = new Uint16Array(indexCount);
		for (let i = 0; i < MAX_SAMPLES - 1; i++) {
			const i2 = i * 2;
			const idx = i * 6;
			indices[idx] = i2;
			indices[idx + 1] = i2 + 1;
			indices[idx + 2] = i2 + 2;
			indices[idx + 3] = i2 + 1;
			indices[idx + 4] = i2 + 3;
			indices[idx + 5] = i2 + 2;
		}
		this.geometry.setIndex(new THREE.BufferAttribute(indices, 1));
		this.geometry.setDrawRange(0, 0);

		this.material = new THREE.ShaderMaterial({
			transparent: true,
			depthWrite: false,
			side: THREE.DoubleSide,
			uniforms: {
				uColor: { value: new THREE.Color(0xf6fcff) }
			},
			vertexShader: `
				varying vec2 vUv;
				void main() {
					vUv = uv;
					gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
				}
			`,
			fragmentShader: `
				uniform vec3 uColor;
				varying vec2 vUv;
				void main() {
					// vUv.y: 0.0 at stern (fresh), 1.0 at tail (aged)
					float ageFade = 1.0 - smoothstep(0.0, 1.0, vUv.y);
					// Edge taper across width (vUv.x: 0.0 to 1.0)
					float edgeFade = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x);
					float alpha = ageFade * edgeFade * 0.7;
					if (alpha < 0.01) discard;
					gl_FragColor = vec4(uColor, alpha);
				}
			`
		});

		this.mesh = new THREE.Mesh(this.geometry, this.material);
		this.mesh.frustumCulled = false;
	}

	update(worldX: number, worldZ: number, heading: number, speed: number, elapsed: number): void {
		// Prune expired samples
		while (this.samples.length > 0 && elapsed - this.samples[0].time > WAKE_LIFETIME) {
			this.samples.shift();
		}

		// Record new sample if moving
		if (speed >= MIN_SPEED && elapsed - this.lastSampleTime >= SAMPLE_INTERVAL) {
			this.lastSampleTime = elapsed;

			const scenePos = worldToScene(worldX, worldZ);
			const sceneYaw = headingToSceneYaw(heading);

			// Stern is at local +Z = 7.5 in SloopMesh
			const sternOffset = 7.5;
			const sternX = scenePos.x - Math.sin(sceneYaw) * sternOffset;
			const sternZ = scenePos.z + Math.cos(sceneYaw) * sternOffset;

			// Perpendicular normal (right vector in scene space)
			const rightX = Math.cos(sceneYaw);
			const rightZ = Math.sin(sceneYaw);

			const halfWidth = 2.2;
			const wave = sampleWaveHeight(worldX, worldZ, elapsed);
			const y = wave.y + 0.12; // Just above water surface

			const left = new THREE.Vector3(sternX - rightX * halfWidth, y, sternZ - rightZ * halfWidth);
			const right = new THREE.Vector3(sternX + rightX * halfWidth, y, sternZ + rightZ * halfWidth);

			this.samples.push({ time: elapsed, left, right });
			if (this.samples.length > MAX_SAMPLES) {
				this.samples.shift();
			}
		}

		const n = this.samples.length;
		if (n < 2) {
			this.geometry.setDrawRange(0, 0);
			return;
		}

		// Rebuild vertex buffers from newest to oldest
		for (let i = 0; i < n; i++) {
			const s = this.samples[n - 1 - i]; // 0 is newest, n-1 is oldest
			const ageFactor = Math.min(1.0, (elapsed - s.time) / WAKE_LIFETIME);

			// Wake widens as it ages
			const expand = 1.0 + ageFactor * 2.2;
			const midX = (s.left.x + s.right.x) * 0.5;
			const midZ = (s.left.z + s.right.z) * 0.5;
			const dx = (s.right.x - s.left.x) * 0.5 * expand;
			const dz = (s.right.z - s.left.z) * 0.5 * expand;

			const vIdx = i * 2;
			const pIdx = vIdx * 3;

			// Left vertex
			this.positions[pIdx] = midX - dx;
			this.positions[pIdx + 1] = s.left.y;
			this.positions[pIdx + 2] = midZ - dz;
			this.uvs[vIdx * 2] = 0.0;
			this.uvs[vIdx * 2 + 1] = ageFactor;

			// Right vertex
			this.positions[pIdx + 3] = midX + dx;
			this.positions[pIdx + 4] = s.right.y;
			this.positions[pIdx + 5] = midZ + dz;
			this.uvs[(vIdx + 1) * 2] = 1.0;
			this.uvs[(vIdx + 1) * 2 + 1] = ageFactor;
		}

		const posAttr = this.geometry.attributes.position as THREE.BufferAttribute;
		const uvAttr = this.geometry.attributes.uv as THREE.BufferAttribute;
		posAttr.needsUpdate = true;
		uvAttr.needsUpdate = true;

		this.geometry.setDrawRange(0, (n - 1) * 6);
	}

	getPointCount(): number {
		return this.samples.length;
	}

	dispose(): void {
		this.geometry.dispose();
		this.material.dispose();
	}
}
