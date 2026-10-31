import * as THREE from 'three';
import { sampleWaveHeight } from './Ocean';
import { worldToScene, headingToSceneYaw, sceneToWorld } from './coords';
import { DefaultWakeConfig, type WakeConfig } from './wake_config';
import { WakeHistory } from './WakeHistory';

const MAX_SAMPLES = 75;

export class WakeRibbon {
	public readonly group: THREE.Group;
	// Backward compatibility alias so scene.add(wake.mesh) continues to work seamlessly
	public readonly mesh: THREE.Group;
	public readonly leftMesh: THREE.Mesh;
	public readonly rightMesh: THREE.Mesh;
	public readonly config: WakeConfig;

	private readonly history: WakeHistory;
	private readonly leftGeometry: THREE.BufferGeometry;
	private readonly rightGeometry: THREE.BufferGeometry;
	public readonly material: THREE.ShaderMaterial;

	private readonly leftPositions: Float32Array;
	private readonly leftUvs: Float32Array;
	private readonly rightPositions: Float32Array;
	private readonly rightUvs: Float32Array;

	constructor(config: Partial<WakeConfig> = {}) {
		this.config = { ...DefaultWakeConfig, ...config };
		this.history = new WakeHistory(MAX_SAMPLES);

		this.group = new THREE.Group();
		this.group.name = 'DualShipWake';
		this.mesh = this.group;

		// Provide backward-compatible geometry & material getters on group
		Object.defineProperty(this.group, 'geometry', {
			get: () => this.leftGeometry,
			configurable: true
		});
		Object.defineProperty(this.group, 'material', {
			get: () => this.material,
			configurable: true
		});

		const maxVertices = MAX_SAMPLES * 2;
		this.leftPositions = new Float32Array(maxVertices * 3);
		this.leftUvs = new Float32Array(maxVertices * 2);
		this.rightPositions = new Float32Array(maxVertices * 3);
		this.rightUvs = new Float32Array(maxVertices * 2);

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

		// 1. Left Trail Geometry
		this.leftGeometry = new THREE.BufferGeometry();
		this.leftGeometry.setAttribute(
			'position',
			new THREE.BufferAttribute(this.leftPositions, 3).setUsage(THREE.DynamicDrawUsage)
		);
		this.leftGeometry.setAttribute(
			'uv',
			new THREE.BufferAttribute(this.leftUvs, 2).setUsage(THREE.DynamicDrawUsage)
		);
		this.leftGeometry.setIndex(new THREE.BufferAttribute(indices, 1));
		this.leftGeometry.setDrawRange(0, 0);

		// 2. Right Trail Geometry
		this.rightGeometry = new THREE.BufferGeometry();
		this.rightGeometry.setAttribute(
			'position',
			new THREE.BufferAttribute(this.rightPositions, 3).setUsage(THREE.DynamicDrawUsage)
		);
		this.rightGeometry.setAttribute(
			'uv',
			new THREE.BufferAttribute(this.rightUvs, 2).setUsage(THREE.DynamicDrawUsage)
		);
		this.rightGeometry.setIndex(new THREE.BufferAttribute(indices.slice(), 1));
		this.rightGeometry.setDrawRange(0, 0);

		// 3. Shared Cartoon Foam Shader with Procedural Noise Dissolution
		this.material = new THREE.ShaderMaterial({
			transparent: true,
			depthWrite: false,
			side: THREE.DoubleSide,
			uniforms: {
				uTime: { value: 0 },
				uColor: { value: new THREE.Color(0xf6fcff) }, // Crisp off-white froth
				uSeafoamColor: { value: new THREE.Color(0xcbf1f5) }, // Light turquoise seafoam
				uFoamOpacity: { value: this.config.foamOpacity },
				uDissolvePower: { value: this.config.dissolvePower }
			},
			vertexShader: `
				varying vec2 vUv;
				varying vec3 vWorldPos;

				void main() {
					vUv = uv;
					vec4 worldPos = modelMatrix * vec4(position, 1.0);
					vWorldPos = worldPos.xyz;
					gl_Position = projectionMatrix * viewMatrix * worldPos;
				}
			`,
			fragmentShader: `
				uniform vec3 uColor;
				uniform vec3 uSeafoamColor;
				uniform float uTime;
				uniform float uFoamOpacity;
				uniform float uDissolvePower;

				varying vec2 vUv;
				varying vec3 vWorldPos;

				// Fast procedural 2D value noise for cartoon bubbles
				float hash(vec2 p) {
					return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
				}

				float noise(vec2 p) {
					vec2 i = floor(p);
					vec2 f = fract(p);
					f = f * f * (3.0 - 2.0 * f);
					return mix(
						mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), f.x),
						mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
						f.y
					);
				}

				void main() {
					// vUv.y: 0.0 at ship stern (fresh foam), 1.0 at tail (aged wake)
					// 1. Organic procedural dissolution: older foam develops irregular holes before vanishing
					float dissolveThreshold = pow(vUv.y, uDissolvePower) * 0.92;
					vec2 foamUv = vec2(vUv.x * 6.0, vUv.y * 22.0 - uTime * 0.55);
					float n = noise(foamUv);
					float fineNoise = noise(foamUv * 2.5 + vec2(1.7, 3.2));
					float combinedNoise = n * 0.75 + fineNoise * 0.25;

					if (combinedNoise < dissolveThreshold) {
						discard;
					}

					// 2. Soft scalloped cartoon edges: rounded organic foam borders instead of straight lines
					float scallop = sin(vUv.y * 18.0 - uTime * 2.2 + vUv.x * 4.0) * 0.08;
					float edgeFade = smoothstep(0.0, 0.28, vUv.x + scallop) * smoothstep(1.0, 0.72, vUv.x - scallop);

					// 3. Progressive age fade
					float ageFade = 1.0 - smoothstep(0.55, 1.0, vUv.y);
					float alpha = edgeFade * ageFade * uFoamOpacity;
					if (alpha < 0.01) discard;

					// 4. Subtle color transition from frothy white center to turquoise perimeter
					float centerFroth = smoothstep(0.15, 0.50, combinedNoise);
					vec3 finalColor = mix(uSeafoamColor, uColor, centerFroth);

					gl_FragColor = vec4(finalColor, alpha);
				}
			`
		});

		this.leftMesh = new THREE.Mesh(this.leftGeometry, this.material);
		this.leftMesh.name = 'LeftWakeTrail';
		this.leftMesh.frustumCulled = false;
		this.leftMesh.renderOrder = 3;
		this.group.add(this.leftMesh);

		this.rightMesh = new THREE.Mesh(this.rightGeometry, this.material);
		this.rightMesh.name = 'RightWakeTrail';
		this.rightMesh.frustumCulled = false;
		this.rightMesh.renderOrder = 3;
		this.group.add(this.rightMesh);
	}

	public update(worldX: number, worldZ: number, heading: number, speed: number, elapsed: number): void {
		if (this.material.uniforms.uTime) {
			this.material.uniforms.uTime.value = elapsed;
		}

		// Prune expired samples
		this.history.prune(elapsed, this.config.lifetime);

		// Record new sample at stern position if moving
		const scenePos = worldToScene(worldX, worldZ);
		const sceneYaw = headingToSceneYaw(heading);
		const sternOffset = 7.2; // Distance from ship center to poop deck stern
		const sternX = scenePos.x - Math.sin(sceneYaw) * sternOffset;
		const sternZ = scenePos.z + Math.cos(sceneYaw) * sternOffset;
		const sternPos = new THREE.Vector3(sternX, 0, sternZ);

		this.history.addSample(sternPos, sceneYaw, speed, elapsed, this.config);

		const samples = this.history.getSamples();
		const n = samples.length;

		if (n < 2) {
			this.leftGeometry.setDrawRange(0, 0);
			this.rightGeometry.setDrawRange(0, 0);
			return;
		}

		// Rebuild dual ribbon vertex buffers from newest (i=0) to oldest (i=n-1)
		for (let i = 0; i < n; i++) {
			const s = samples[n - 1 - i]; // 0 is newest, n-1 is oldest
			const ageFactor = Math.min(1.0, (elapsed - s.timestamp) / this.config.lifetime);

			// Normalized vessel speed ratio
			const speedRatio = Math.max(
				0,
				Math.min(1.0, (s.speed - this.config.minSpeed) / (this.config.maxSpeed - this.config.minSpeed))
			);

			// Divergence: left and right trails move progressively outward from the central trajectory
			const divergence =
				this.config.sternSeparation * 0.5 + Math.pow(ageFactor, 0.85) * this.config.maxDivergence;

			// Trail width: scales with ship speed and widens slightly as foam disperses
			const width =
				(this.config.minWidth + speedRatio * (this.config.maxWidth - this.config.minWidth)) *
				(1.0 + ageFactor * 0.65);
			const halfW = width * 0.5;

			// Normal vector in horizontal plane (perpendicular right to path)
			const nx = s.normal.x;
			const nz = s.normal.z;

			// 1. Left Trail Vertices (separated outward to the port side)
			const leftCenterX = s.position.x - nx * divergence;
			const leftCenterZ = s.position.z - nz * divergence;
			const leftOutX = leftCenterX - nx * halfW;
			const leftOutZ = leftCenterZ - nz * halfW;
			const leftInX = leftCenterX + nx * halfW;
			const leftInZ = leftCenterZ + nz * halfW;

			// 2. Right Trail Vertices (separated outward to the starboard side)
			const rightCenterX = s.position.x + nx * divergence;
			const rightCenterZ = s.position.z + nz * divergence;
			const rightInX = rightCenterX - nx * halfW;
			const rightInZ = rightCenterZ - nz * halfW;
			const rightOutX = rightCenterX + nx * halfW;
			const rightOutZ = rightCenterZ + nz * halfW;

			// Re-sample wave heights at all 4 vertices so both ribbons conform smoothly to water surface
			const wLeftOut = sceneToWorld(leftOutX, leftOutZ);
			const wLeftIn = sceneToWorld(leftInX, leftInZ);
			const wRightIn = sceneToWorld(rightInX, rightInZ);
			const wRightOut = sceneToWorld(rightOutX, rightOutZ);

			const waveLeftOut = sampleWaveHeight(wLeftOut.x, wLeftOut.z, elapsed);
			const waveLeftIn = sampleWaveHeight(wLeftIn.x, wLeftIn.z, elapsed);
			const waveRightIn = sampleWaveHeight(wRightIn.x, wRightIn.z, elapsed);
			const waveRightOut = sampleWaveHeight(wRightOut.x, wRightOut.z, elapsed);

			const vIdx = i * 2;
			const pIdx = vIdx * 3;

			// Left Ribbon Buffer
			this.leftPositions[pIdx] = leftOutX;
			this.leftPositions[pIdx + 1] = waveLeftOut.y + 0.12;
			this.leftPositions[pIdx + 2] = leftOutZ;
			this.leftUvs[vIdx * 2] = 0.0;
			this.leftUvs[vIdx * 2 + 1] = ageFactor;

			this.leftPositions[pIdx + 3] = leftInX;
			this.leftPositions[pIdx + 4] = waveLeftIn.y + 0.12;
			this.leftPositions[pIdx + 5] = leftInZ;
			this.leftUvs[(vIdx + 1) * 2] = 1.0;
			this.leftUvs[(vIdx + 1) * 2 + 1] = ageFactor;

			// Right Ribbon Buffer
			this.rightPositions[pIdx] = rightInX;
			this.rightPositions[pIdx + 1] = waveRightIn.y + 0.12;
			this.rightPositions[pIdx + 2] = rightInZ;
			this.rightUvs[vIdx * 2] = 1.0;
			this.rightUvs[vIdx * 2 + 1] = ageFactor;

			this.rightPositions[pIdx + 3] = rightOutX;
			this.rightPositions[pIdx + 4] = waveRightOut.y + 0.12;
			this.rightPositions[pIdx + 5] = rightOutZ;
			this.rightUvs[(vIdx + 1) * 2] = 0.0;
			this.rightUvs[(vIdx + 1) * 2 + 1] = ageFactor;
		}

		(this.leftGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
		(this.leftGeometry.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
		this.leftGeometry.setDrawRange(0, (n - 1) * 6);

		(this.rightGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
		(this.rightGeometry.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
		this.rightGeometry.setDrawRange(0, (n - 1) * 6);
	}

	public getPointCount(): number {
		return this.history.getCount();
	}

	public dispose(): void {
		this.leftGeometry.dispose();
		this.rightGeometry.dispose();
		this.material.dispose();
	}
}
