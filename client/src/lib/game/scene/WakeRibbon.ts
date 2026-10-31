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

		const maxVertices = (MAX_SAMPLES + 1) * 2;
		this.leftPositions = new Float32Array(maxVertices * 3);
		this.leftUvs = new Float32Array(maxVertices * 2);
		this.rightPositions = new Float32Array(maxVertices * 3);
		this.rightUvs = new Float32Array(maxVertices * 2);

		const indexCount = MAX_SAMPLES * 6;
		const indices = new Uint16Array(indexCount);
		for (let i = 0; i < MAX_SAMPLES; i++) {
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

		// 3. Shared Stylized Cartoon Foam Shader with Antialiased Procedural Dissolution
		this.material = new THREE.ShaderMaterial({
			transparent: true,
			depthWrite: false,
			side: THREE.DoubleSide,
			uniforms: {
				uTime: { value: 0 },
				uColor: { value: new THREE.Color(0xf8fcff) }, // Bright billowy cartoon froth
				uSeafoamColor: { value: new THREE.Color(0xbfeff5) }, // Tropical seafoam turquoise accent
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

				// Fast procedural 2D value noise for soft cartoon bubbles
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
					// vUv.y: 0.0 at ship stern, 1.0 at trail tail
					// 1. Soft head taper: leading tip originates softly near stern quarters
					float headFade = smoothstep(0.0, 0.10, vUv.y);

					// 2. Translucent billowy Gaussian cross-section across ribbon width:
					// Soft airy crest at the center fading smoothly toward the outer edges (zero rigid edges!)
					float centerDist = abs(vUv.x - 0.5) * 2.0; // 0.0 at center, 1.0 at outer edge
					float scallop = sin(vUv.y * 12.0 - uTime * 1.5 + vUv.x * 4.0) * 0.08;
					float edgeFade = smoothstep(1.0, 0.0, centerDist + scallop);
					edgeFade = pow(edgeFade, 1.35); // Soft velvety falloff

					// 3. Progressive age dissipation
					float ageFade = 1.0 - smoothstep(0.40, 1.0, vUv.y);

					// 4. Procedural multi-scale foam bubbles
					vec2 foamUv = vec2(vUv.x * 6.0, vUv.y * 16.0 - uTime * 0.40);
					float n1 = noise(foamUv);
					float n2 = noise(foamUv * 2.4 + vec2(1.7, 3.2));
					float foamNoise = n1 * 0.65 + n2 * 0.35;

					// Dissolution: older foam breaks apart into dispersed frothy clusters
					float dissolveThreshold = pow(vUv.y, uDissolvePower) * 0.80;
					float dissolve = smoothstep(dissolveThreshold - 0.20, dissolveThreshold + 0.20, foamNoise);

					float alpha = headFade * edgeFade * ageFade * dissolve * uFoamOpacity;
					if (alpha < 0.005) discard;

					// 5. Stylized two-tone palette: warm white frothy crown with soft seafoam cyan rim
					vec3 finalColor = mix(uSeafoamColor, uColor, smoothstep(0.25, 0.70, foamNoise * edgeFade));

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

	public update(
		worldX: number,
		worldZ: number,
		heading: number,
		speed: number,
		elapsed: number
	): void {
		if (this.material.uniforms.uTime) {
			this.material.uniforms.uTime.value = elapsed;
		}

		// Prune expired samples
		this.history.prune(elapsed, this.config.lifetime);

		// Vessel orientation in Three.js coordinates:
		// Forward heading: (sin(yaw), 0, -cos(yaw))
		// Starboard right: (cos(yaw), 0, sin(yaw))
		const scenePos = worldToScene(worldX, worldZ);
		const sceneYaw = headingToSceneYaw(heading);
		const sternOffset = 5.4; // Matches rear transom edge of hull

		const forwardX = Math.sin(sceneYaw);
		const forwardZ = -Math.cos(sceneYaw);
		const rightX = Math.cos(sceneYaw);
		const rightZ = Math.sin(sceneYaw);

		// Live stern center position
		const liveSternX = scenePos.x - forwardX * sternOffset;
		const liveSternZ = scenePos.z - forwardZ * sternOffset;
		const liveSternPos = new THREE.Vector3(liveSternX, 0, liveSternZ);

		this.history.addSample(liveSternPos, sceneYaw, speed, elapsed, this.config);

		const histSamples = this.history.getSamples();
		const histCount = histSamples.length;

		// Need at least 1 sample to render wake
		if (histCount === 0 || (speed < this.config.minSpeed && histCount < 2)) {
			this.leftGeometry.setDrawRange(0, 0);
			this.rightGeometry.setDrawRange(0, 0);
			return;
		}

		// Build composite path:
		// Index 0: LIVE ship stern position right now (pinned flush to hull corners, zero gap!)
		// Indices 1..histCount: Historical samples from newest to oldest
		const totalPoints = histCount + 1;

		for (let i = 0; i < totalPoints; i++) {
			let posX: number;
			let posZ: number;
			let nx: number;
			let nz: number;
			let sampleSpeed: number;
			let ageFactor: number;

			if (i === 0) {
				// Live ship stern head
				posX = liveSternX;
				posZ = liveSternZ;
				nx = rightX;
				nz = rightZ;
				sampleSpeed = speed;
				ageFactor = 0.0;
			} else {
				const s = histSamples[histCount - i];
				posX = s.position.x;
				posZ = s.position.z;
				nx = s.normal.x;
				nz = s.normal.z;
				sampleSpeed = s.speed;
				ageFactor = Math.min(1.0, (elapsed - s.timestamp) / this.config.lifetime);
			}

			// Normalized vessel speed ratio
			const speedRatio = Math.max(
				0,
				Math.min(
					1.0,
					(sampleSpeed - this.config.minSpeed) / (this.config.maxSpeed - this.config.minSpeed)
				)
			);

			// Divergence: left and right trails move progressively outward from the central trajectory in an elegant V-cone
			const divergence =
				this.config.sternSeparation * 0.5 + Math.pow(ageFactor, 0.7) * this.config.maxDivergence;

			// Trail width: starts tapered at the stern corners, smoothly expanding into billowy foam
			const width =
				(this.config.minWidth + speedRatio * (this.config.maxWidth - this.config.minWidth)) *
				(0.35 + ageFactor * 0.95);
			const halfW = width * 0.5;

			// 1. Left Trail Vertices (port quarter trail)
			const leftCenterX = posX - nx * divergence;
			const leftCenterZ = posZ - nz * divergence;
			const leftOutX = leftCenterX - nx * halfW;
			const leftOutZ = leftCenterZ - nz * halfW;
			const leftInX = leftCenterX + nx * halfW;
			const leftInZ = leftCenterZ + nz * halfW;

			// 2. Right Trail Vertices (starboard quarter trail)
			const rightCenterX = posX + nx * divergence;
			const rightCenterZ = posZ + nz * divergence;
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

			// Left Ribbon Buffer: elevated by +0.22m to conform smoothly over wave crests without clipping
			this.leftPositions[pIdx] = leftOutX;
			this.leftPositions[pIdx + 1] = waveLeftOut.y + 0.22;
			this.leftPositions[pIdx + 2] = leftOutZ;
			this.leftUvs[vIdx * 2] = 0.0;
			this.leftUvs[vIdx * 2 + 1] = ageFactor;

			this.leftPositions[pIdx + 3] = leftInX;
			this.leftPositions[pIdx + 4] = waveLeftIn.y + 0.22;
			this.leftPositions[pIdx + 5] = leftInZ;
			this.leftUvs[(vIdx + 1) * 2] = 1.0;
			this.leftUvs[(vIdx + 1) * 2 + 1] = ageFactor;

			// Right Ribbon Buffer: elevated by +0.22m to conform smoothly over wave crests without clipping
			this.rightPositions[pIdx] = rightInX;
			this.rightPositions[pIdx + 1] = waveRightIn.y + 0.22;
			this.rightPositions[pIdx + 2] = rightInZ;
			this.rightUvs[vIdx * 2] = 1.0;
			this.rightUvs[vIdx * 2 + 1] = ageFactor;

			this.rightPositions[pIdx + 3] = rightOutX;
			this.rightPositions[pIdx + 4] = waveRightOut.y + 0.22;
			this.rightPositions[pIdx + 5] = rightOutZ;
			this.rightUvs[(vIdx + 1) * 2] = 0.0;
			this.rightUvs[(vIdx + 1) * 2 + 1] = ageFactor;
		}

		(this.leftGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
		(this.leftGeometry.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
		this.leftGeometry.setDrawRange(0, (totalPoints - 1) * 6);

		(this.rightGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
		(this.rightGeometry.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
		this.rightGeometry.setDrawRange(0, (totalPoints - 1) * 6);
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
