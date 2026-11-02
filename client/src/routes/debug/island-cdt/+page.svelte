<script lang="ts">
	import { onMount } from 'svelte';
	import * as THREE from 'three';
	import { validateAndNormalizePolygon } from '$lib/game/terrain/shape/polygon-validation';
	import { createCanonicalCoastline } from '$lib/game/terrain/shape/canonical-coastline';
	import { SignedDistanceField } from '$lib/game/terrain/shape/signed-distance';
	import { analyzeShape } from '$lib/game/terrain/shape/shape-analysis';
	import { buildBaseTriangulatedMesh } from '$lib/game/terrain/topology/base-mesh-builder';
	import { validateMeshTopology } from '$lib/game/terrain/topology/topology-validation';
	import { BaseMeshVisualizer } from '$lib/game/terrain/debug/BaseMeshVisualizer';
	import { PRNG } from '$lib/game/terrain/core/random';
	import type { Point2D, Polygon2D, TopologyValidationResult } from '$lib/game/terrain/core/types';

	let container: HTMLDivElement | null = $state(null);
	let selectedFixture = $state('crescent');
	let seed = $state(42);
	let minSpacing = $state(16);
	let maxSegmentLength = $state(12);

	let showSurface = $state(true);
	let showWireframe = $state(true);
	let showCoastlines = $state(true);

	// Diagnostic state
	let executionTimeMs = $state(0);
	let vertexCount = $state(0);
	let triangleCount = $state(0);
	let validationResult: TopologyValidationResult | null = $state(null);

	// Three.js instances
	let renderer: THREE.WebGLRenderer | null = null;
	let scene: THREE.Scene | null = null;
	let camera: THREE.PerspectiveCamera | null = null;
	let currentVisualizer: BaseMeshVisualizer | null = null;

	// Fixture generators
	function getFixturePolygon(type: string): Polygon2D {
		if (type === 'crescent') {
			const pts: Point2D[] = [];
			const n = 36;
			for (let i = 0; i < n; i++) {
				const theta = (i / n) * Math.PI * 2;
				const r = 200 * (0.8 + 0.3 * Math.cos(theta) - 0.3 * Math.max(0, Math.sin(theta)));
				pts.push([Math.cos(theta) * r, Math.sin(theta) * r]);
			}
			return pts;
		} else if (type === 'peninsula') {
			const pts: Point2D[] = [];
			const n = 40;
			for (let i = 0; i < n; i++) {
				const theta = (i / n) * Math.PI * 2;
				const r = 160 + 60 * Math.sin(theta * 2);
				pts.push([Math.cos(theta) * r, Math.sin(theta) * r]);
			}
			return pts;
		} else if (type === 'irregular') {
			const pts: Point2D[] = [];
			const n = 48;
			for (let i = 0; i < n; i++) {
				const theta = (i / n) * Math.PI * 2;
				const r = 180 + 35 * Math.sin(theta * 3) + 20 * Math.cos(theta * 7);
				pts.push([Math.cos(theta) * r, Math.sin(theta) * r]);
			}
			return pts;
		} else {
			// Square island
			return [
				[-150, -150],
				[150, -150],
				[150, 150],
				[-150, 150]
			];
		}
	}

	function regenerateMesh(): void {
		if (!scene) return;

		if (currentVisualizer) {
			scene.remove(currentVisualizer.group);
			currentVisualizer.dispose();
			currentVisualizer = null;
		}

		const t0 = performance.now();
		const raw = getFixturePolygon(selectedFixture);
		const norm = validateAndNormalizePolygon(raw);
		const canonical = createCanonicalCoastline(norm.cleanPolygon, maxSegmentLength);
		const sdf = new SignedDistanceField(canonical.originalPolygon);
		const prng = new PRNG(seed);

		const mesh = buildBaseTriangulatedMesh(canonical, norm.bounds, sdf, prng, {
			minSpacing,
			coastMargin: 8.0
		});

		const t1 = performance.now();
		executionTimeMs = Math.round((t1 - t0) * 100) / 100;
		vertexCount = mesh.vertexCount;
		triangleCount = mesh.triangleCount;

		validationResult = validateMeshTopology(mesh, canonical);

		currentVisualizer = new BaseMeshVisualizer(mesh, canonical, {
			showWireframe,
			showCoastlines,
			surfaceColor: 0x2e7d32
		});

		currentVisualizer.setVisibility({
			surface: showSurface,
			wireframe: showWireframe,
			coastlines: showCoastlines
		});

		scene.add(currentVisualizer.group);
	}

	$effect(() => {
		// Watch reactive controls
		selectedFixture;
		seed;
		minSpacing;
		maxSegmentLength;
		regenerateMesh();
	});

	$effect(() => {
		if (currentVisualizer) {
			currentVisualizer.setVisibility({
				surface: showSurface,
				wireframe: showWireframe,
				coastlines: showCoastlines
			});
		}
	});

	onMount(() => {
		if (!container) return;

		const width = container.clientWidth;
		const height = container.clientHeight;

		scene = new THREE.Scene();
		scene.background = new THREE.Color(0x0a1622); // Deep nautical sea

		camera = new THREE.PerspectiveCamera(45, width / height, 1, 3000);
		camera.position.set(0, 480, 240);
		camera.lookAt(0, 0, 0);

		renderer = new THREE.WebGLRenderer({ antialias: true });
		renderer.setSize(width, height);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
		container.appendChild(renderer.domElement);

		// Ambient & Directional Lights
		const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 1.2);
		scene.add(hemiLight);

		const dirLight = new THREE.DirectionalLight(0xfff4e6, 1.5);
		dirLight.position.set(200, 350, 150);
		scene.add(dirLight);

		// Grid ground helper for spatial reference
		const gridHelper = new THREE.GridHelper(600, 30, 0x1e3a5f, 0x112233);
		gridHelper.position.y = -0.5;
		scene.add(gridHelper);

		regenerateMesh();

		let animId: number;
		let rotSpeed = 0.002;
		let isPointerDown = false;
		let prevPointerX = 0;
		let prevPointerY = 0;

		const onDown = (e: MouseEvent) => {
			isPointerDown = true;
			prevPointerX = e.clientX;
			prevPointerY = e.clientY;
		};

		const onMove = (e: MouseEvent) => {
			if (!isPointerDown || !camera) return;
			const dx = e.clientX - prevPointerX;
			const dy = e.clientY - prevPointerY;
			prevPointerX = e.clientX;
			prevPointerY = e.clientY;

			// Orbit around origin
			const radius = camera.position.length();
			let theta = Math.atan2(camera.position.x, camera.position.z);
			let phi = Math.acos(camera.position.y / radius);

			theta -= dx * 0.008;
			phi = Math.max(0.1, Math.min(Math.PI * 0.48, phi - dy * 0.008));

			camera.position.x = radius * Math.sin(phi) * Math.sin(theta);
			camera.position.y = radius * Math.cos(phi);
			camera.position.z = radius * Math.sin(phi) * Math.cos(theta);
			camera.lookAt(0, 0, 0);
		};

		const onUp = () => {
			isPointerDown = false;
		};

		const onWheel = (e: WheelEvent) => {
			e.preventDefault();
			if (!camera) return;
			const factor = e.deltaY > 0 ? 1.1 : 0.9;
			camera.position.multiplyScalar(factor);
			camera.position.clampLength(100, 1500);
		};

		container.addEventListener('mousedown', onDown);
		window.addEventListener('mousemove', onMove);
		window.addEventListener('mouseup', onUp);
		container.addEventListener('wheel', onWheel, { passive: false });

		const animate = () => {
			animId = requestAnimationFrame(animate);
			if (renderer && scene && camera) {
				renderer.render(scene, camera);
			}
		};
		animate();

		const onResize = () => {
			if (!container || !renderer || !camera) return;
			const w = container.clientWidth;
			const h = container.clientHeight;
			camera.aspect = w / h;
			camera.updateProjectionMatrix();
			renderer.setSize(w, h);
		};
		window.addEventListener('resize', onResize);

		return () => {
			cancelAnimationFrame(animId);
			window.removeEventListener('resize', onResize);
			window.removeEventListener('mousemove', onMove);
			window.removeEventListener('mouseup', onUp);
			if (currentVisualizer) currentVisualizer.dispose();
			renderer?.dispose();
		};
	});
</script>

<svelte:head>
	<title>Corsair.io — Milestone 1 CDT Base Mesh Inspector</title>
</svelte:head>

<div class="flex h-screen w-screen bg-[#070e17] text-amber-50 font-sans overflow-hidden select-none">
	<!-- 3D Canvas Viewport -->
	<div bind:this={container} class="flex-1 h-full cursor-grab active:cursor-grabbing relative">
		<!-- Overlay Info -->
		<div class="absolute top-4 left-4 bg-black/75 backdrop-blur border border-amber-900/60 rounded-lg p-3 text-xs pointer-events-none space-y-1">
			<div class="text-brass-gold font-bold text-sm">Milestone 1 — Constrained Base Triangulation</div>
			<div class="text-emerald-400 font-mono">Execution: {executionTimeMs} ms</div>
			<div class="text-zinc-300">Vertices: <span class="font-mono text-amber-300">{vertexCount}</span> | Triangles: <span class="font-mono text-amber-300">{triangleCount}</span></div>
			<div class="text-[10px] text-zinc-400">Left-drag to Orbit • Scroll to Zoom</div>
		</div>

		<!-- Legend -->
		<div class="absolute bottom-4 left-4 bg-black/75 backdrop-blur border border-amber-900/60 rounded-lg p-3 text-xs pointer-events-none space-y-1.5 font-mono">
			<div class="flex items-center space-x-2">
				<span class="w-3 h-3 rounded-full bg-[#ff2222] inline-block"></span>
				<span class="text-zinc-200">Authoritative Server Coastline</span>
			</div>
			<div class="flex items-center space-x-2">
				<span class="w-3 h-3 rounded-full bg-[#00e5ff] inline-block"></span>
				<span class="text-zinc-200">Resampled Visual Boundary</span>
			</div>
			<div class="flex items-center space-x-2">
				<span class="w-3 h-3 rounded-full bg-[#2e7d32] inline-block"></span>
				<span class="text-zinc-200">Constrained Delaunay Surface</span>
			</div>
		</div>
	</div>

	<!-- Sidebar Controls & Diagnostic Panel -->
	<aside class="w-80 bg-[#0d1622] border-l border-[#243447] p-5 flex flex-col space-y-5 overflow-y-auto">
		<div>
			<a href="/" class="text-xs text-amber-400/80 hover:text-amber-300 flex items-center space-x-1 mb-2">
				<span>← Back to Haven</span>
			</a>
			<h1 class="text-lg font-bold text-brass-gold tracking-wide">CDT Mesh Inspector</h1>
			<p class="text-xs text-zinc-400 mt-0.5">Stage 1 Shape & Constrained Triangulation</p>
		</div>

		<hr class="border-[#1b2b3d]" />

		<!-- Fixture Selector -->
		<div class="space-y-1.5">
			<label for="fixture-select" class="text-xs font-semibold text-zinc-300 uppercase tracking-wider">Island Fixture</label>
			<select
				id="fixture-select"
				bind:value={selectedFixture}
				class="w-full bg-[#132030] border border-[#2b3e55] rounded px-2.5 py-1.5 text-xs text-amber-100 focus:outline-none focus:border-amber-400"
			>
				<option value="crescent">Crescent Bay (Concave C-Shape)</option>
				<option value="peninsula">Twin Peninsula (Elongated)</option>
				<option value="irregular">Organic Multi-Cove Island</option>
				<option value="square">Standard Quad Atoll</option>
			</select>
		</div>

		<!-- Numeric Parameters -->
		<div class="space-y-3">
			<div class="space-y-1">
				<div class="flex justify-between text-xs">
					<label for="seed-input" class="text-zinc-300">Seed</label>
					<span class="font-mono text-amber-300">{seed}</span>
				</div>
				<input
					id="seed-input"
					type="range"
					min="1"
					max="500"
					bind:value={seed}
					class="w-full accent-amber-400"
				/>
			</div>

			<div class="space-y-1">
				<div class="flex justify-between text-xs">
					<label for="spacing-input" class="text-zinc-300">Interior Spacing (m)</label>
					<span class="font-mono text-amber-300">{minSpacing}m</span>
				</div>
				<input
					id="spacing-input"
					type="range"
					min="8"
					max="35"
					bind:value={minSpacing}
					class="w-full accent-amber-400"
				/>
			</div>

			<div class="space-y-1">
				<div class="flex justify-between text-xs">
					<label for="segment-input" class="text-zinc-300">Coastline Segment (m)</label>
					<span class="font-mono text-amber-300">{maxSegmentLength}m</span>
				</div>
				<input
					id="segment-input"
					type="range"
					min="6"
					max="25"
					bind:value={maxSegmentLength}
					class="w-full accent-amber-400"
				/>
			</div>
		</div>

		<hr class="border-[#1b2b3d]" />

		<!-- Layer Toggles -->
		<div class="space-y-2">
			<span class="text-xs font-semibold text-zinc-300 uppercase tracking-wider block">Visual Layers</span>
			<label class="flex items-center space-x-2 text-xs text-zinc-200 cursor-pointer">
				<input type="checkbox" bind:checked={showSurface} class="accent-amber-400 rounded" />
				<span>Filled Triangulation Surface</span>
			</label>
			<label class="flex items-center space-x-2 text-xs text-zinc-200 cursor-pointer">
				<input type="checkbox" bind:checked={showWireframe} class="accent-amber-400 rounded" />
				<span>Triangulation Wireframe</span>
			</label>
			<label class="flex items-center space-x-2 text-xs text-zinc-200 cursor-pointer">
				<input type="checkbox" bind:checked={showCoastlines} class="accent-amber-400 rounded" />
				<span>Authoritative Coastline Outlines</span>
			</label>
		</div>

		<hr class="border-[#1b2b3d]" />

		<!-- Invariants & Diagnostics -->
		<div class="space-y-2 flex-1">
			<span class="text-xs font-semibold text-zinc-300 uppercase tracking-wider block">Topology Diagnostics</span>
			{#if validationResult}
				<div class="bg-[#121c29] border {validationResult.isValid ? 'border-emerald-600/60' : 'border-rose-600/60'} rounded-lg p-3 space-y-1.5 text-xs font-mono">
					<div class="flex items-center justify-between">
						<span class="text-zinc-400">Topology Status:</span>
						<span class="{validationResult.isValid ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}">
							{validationResult.isValid ? '✓ PASSED' : '✗ FAILED'}
						</span>
					</div>
					<div class="flex justify-between text-zinc-300">
						<span>Degenerate Faces:</span>
						<span class="{validationResult.degenerateCount === 0 ? 'text-emerald-400' : 'text-rose-400'}">{validationResult.degenerateCount}</span>
					</div>
					<div class="flex justify-between text-zinc-300">
						<span>Inverted Faces:</span>
						<span class="{validationResult.invertedCount === 0 ? 'text-emerald-400' : 'text-rose-400'}">{validationResult.invertedCount}</span>
					</div>
					<div class="flex justify-between text-zinc-300">
						<span>Exterior Faces:</span>
						<span class="{validationResult.exteriorCount === 0 ? 'text-emerald-400' : 'text-rose-400'}">{validationResult.exteriorCount}</span>
					</div>
					<div class="flex justify-between text-zinc-300">
						<span>Area Dev:</span>
						<span class="text-amber-300">{(validationResult.areaDifferenceRatio * 100).toFixed(2)}%</span>
					</div>
					{#if validationResult.errors.length > 0}
						<div class="mt-2 text-[10px] text-rose-300 border-t border-rose-900/40 pt-1 space-y-0.5">
							{#each validationResult.errors as err}
								<div>• {err}</div>
							{/each}
						</div>
					{/if}
				</div>
			{/if}
		</div>
	</aside>
</div>
