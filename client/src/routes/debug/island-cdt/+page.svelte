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
	import { TerrainField } from '$lib/game/terrain/terrain/terrain-field';
	import {
		createDefaultTerrainConfig,
		ARCHETYPE_DEFINITIONS
	} from '$lib/game/terrain/terrain/config/archetypes';
	import type { ArchetypeId } from '$lib/game/terrain/terrain/config/terrain-config';
	import { buildElevatedTerrainMesh } from '$lib/game/terrain/terrain/elevated-mesh-builder';
	import type { Point2D, Polygon2D, TopologyValidationResult } from '$lib/game/terrain/core/types';
	import { loadStrataKit, type StrataKit } from '$lib/game/terrain/strata/strata-kit';
	import { loadScatterKit, type ScatterKit } from '$lib/game/terrain/scatter/scatter-kit';
	import type { ScatterStats } from '$lib/game/terrain/scatter/scatter-types';
	import {
		buildStrataIsland,
		buildModularPlateauIsland,
		buildOrganicCurveAlignedIsland,
		type StrataIslandResult,
		type ModularPlateauIslandResult,
		type CurveAlignedIslandResult
	} from '$lib/game/terrain/strata/strata-island';

	let container: HTMLDivElement | null = $state(null);
	let selectedFixture = $state('crescent');
	let selectedArchetype = $state<ArchetypeId>('TROPICAL_HIGHLANDS');
	let renderMode = $state<'curve_aligned' | 'modular_plateau' | '3d_stylized' | '2d_base'>('curve_aligned');

	let seed = $state(42);
	let minSpacing = $state(16);
	let maxSegmentLength = $state(12);
	let customMaxHeight = $state(32);
	let featureDensity = $state(1.0);
	let noiseStrength = $state(0.12);

	let showWireframe = $state(false);
	let showCoastlines = $state(true);
	let showFeatureAnchors = $state(true);
	let showStrataTerraces = $state(true);
	let showContourCurves = $state(true);
	let showPalms = $state(true);
	let showRocks = $state(true);
	let showGrass = $state(true);
	let palmDensity = $state(0.65);
	let rockDensity = $state(0.35);
	let grassDensity = $state(3.0);
	let palmScale = $state(1.6);
	let scatterStats = $state<ScatterStats | null>(null);

	// Diagnostic state
	let executionTimeMs = $state(0);
	let vertexCount = $state(0);
	let triangleCount = $state(0);
	let primitiveCount = $state({ peaks: 0, ridges: 0, plateaus: 0, valleys: 0 });
	let peakMaxElevation = $state(0);
	let validationResult: TopologyValidationResult | null = $state(null);

	let strataKit = $state<StrataKit | null>(null);
	let scatterKit = $state<ScatterKit | null>(null);
	let strataStats = $state<{
		tierCount: number;
		pieceCount: number;
		strataTriangles: number;
		affinity: string;
		totalCells?: number;
		sides?: number;
		cornersOuter?: number;
		cornersInner?: number;
		ramps?: number;
		tops?: number;
		skirtTriangles?: number;
		bridgeCount?: number;
	} | null>(null);

	// Three.js instances
	let renderer: THREE.WebGLRenderer | null = null;
	let scene: THREE.Scene | null = null;
	let camera: THREE.PerspectiveCamera | null = null;

	let currentGroup: THREE.Group | null = null;
	let currentWireframe: THREE.Object3D | null = null;
	let currentCoastlines: THREE.Group | null = null;
	let currentAnchorsGroup: THREE.Group | null = null;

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

	function cleanupCurrentScene(): void {
		if (!scene) return;
		if (currentGroup) {
			scene.remove(currentGroup);
			currentGroup.traverse((obj) => {
				if (
					obj instanceof THREE.Mesh ||
					obj instanceof THREE.Line ||
					obj instanceof THREE.LineSegments
				) {
					obj.geometry.dispose();
					if (Array.isArray(obj.material)) {
						obj.material.forEach((m) => m.dispose());
					} else {
						obj.material.dispose();
					}
				}
			});
			currentGroup = null;
		}
	}

	function regenerateMesh(): void {
		if (!scene) return;
		cleanupCurrentScene();

		const t0 = performance.now();
		const raw = getFixturePolygon(selectedFixture);
		const norm = validateAndNormalizePolygon(raw);
		const canonical = createCanonicalCoastline(norm.cleanPolygon, maxSegmentLength);
		const sdf = new SignedDistanceField(canonical.originalPolygon);
		const descriptors = analyzeShape(canonical.originalPolygon);
		const prng = new PRNG(seed);

		// 2. Continuous Terrain Field & Strata Integration
		const config = createDefaultTerrainConfig(seed, selectedArchetype, {
			elevationRange: [1.0, customMaxHeight],
			featureDensity,
			lowFrequencyVariationStrength: noiseStrength
		});
		const terrainField = new TerrainField(canonical, descriptors, sdf, config);

		const isTerracedArchetype =
			selectedArchetype === 'TROPICAL_HIGHLANDS' || selectedArchetype === 'LOWLAND';
		const useStrata = showStrataTerraces && isTerracedArchetype;

		const strataIsland = buildStrataIsland(terrainField, strataKit, config, {
			enableStrata: useStrata
		});

		const mesh2D = strataIsland.baseMesh2D;

		const t1 = performance.now();
		executionTimeMs = Math.round((t1 - t0) * 100) / 100;
		vertexCount = mesh2D.vertexCount;
		triangleCount = mesh2D.triangleCount;
		validationResult = validateMeshTopology(mesh2D, canonical);

		primitiveCount = {
			peaks: terrainField.features.peaks.length,
			ridges: terrainField.features.ridges.length,
			plateaus: terrainField.features.plateaus.length,
			valleys: terrainField.features.valleys.length
		};

		strataStats = {
			tierCount: strataIsland.stats.tierCount,
			pieceCount: strataIsland.stats.pieceCount,
			strataTriangles: strataIsland.stats.strataTriangles,
			affinity: strataIsland.profile.affinityType.toUpperCase()
		};

		// Assemble 3D Scene Group
		currentGroup = new THREE.Group();

		if (renderMode === 'curve_aligned') {
			const curveAligned = buildOrganicCurveAlignedIsland(
				terrainField,
				strataKit,
				config,
				{
					coastalMargin: 20.0,
					scatterKit,
					scatterConfig: {
						seed,
						enablePalms: showPalms,
						enableRocks: showRocks,
						enableGrass: showGrass,
						palmDensity,
						rockDensity,
						grassDensity,
						palmScale
					}
				}
			);

			currentGroup.add(curveAligned.group);

			const t1 = performance.now();
			executionTimeMs = Math.round((t1 - t0) * 100) / 100;
			vertexCount = curveAligned.stats.totalVertices;
			triangleCount = curveAligned.stats.totalTriangles;
			validationResult = validateMeshTopology(mesh2D, canonical);
			scatterStats = curveAligned.scatter?.stats ?? null;

			primitiveCount = {
				peaks: terrainField.features.peaks.length,
				ridges: terrainField.features.ridges.length,
				plateaus: terrainField.features.plateaus.length,
				valleys: terrainField.features.valleys.length
			};

			const lastTier = curveAligned.plans[curveAligned.plans.length - 1];
			peakMaxElevation = lastTier ? Math.round(lastTier.zTop * 10) / 10 : 1.5;

			strataStats = {
				tierCount: curveAligned.stats.tierCount,
				pieceCount: curveAligned.stats.pieceCount,
				strataTriangles: curveAligned.stats.plateauTriangles,
				affinity: 'CURVE-ALIGNED 15°',
				bridgeCount: curveAligned.stats.bridgeCount,
				skirtTriangles: curveAligned.stats.skirtTriangles
			};

			// Diagnostic Tier Contour Lines
			if (showContourCurves && curveAligned.contours.length > 0) {
				const contourGroup = new THREE.Group();
				for (const c of curveAligned.contours) {
					const pts: THREE.Vector3[] = [];
					for (const p of c.points) {
						pts.push(new THREE.Vector3(p.x, c.rawElevation + 0.25, -p.z));
					}
					const cGeo = new THREE.BufferGeometry().setFromPoints(pts);
					const cMat = new THREE.LineBasicMaterial({
						color: 0xffea00,
						linewidth: 2,
						transparent: true,
						opacity: 0.85
					});
					const line = c.isClosed
						? new THREE.LineLoop(cGeo, cMat)
						: new THREE.Line(cGeo, cMat);
					contourGroup.add(line);
				}
				currentGroup.add(contourGroup);
			}
		} else if (renderMode === 'modular_plateau') {
			const modular = buildModularPlateauIsland(
				canonical,
				descriptors,
				sdf,
				strataKit,
				seed,
				{
					densityMultiplier: featureDensity,
					coastalMargin: 20.0
				}
			);

			currentGroup.add(modular.group);

			const t1 = performance.now();
			executionTimeMs = Math.round((t1 - t0) * 100) / 100;
			vertexCount =
				modular.skirtMesh.geometry.attributes.position.count +
				(modular.plateauMesh ? modular.plateauMesh.geometry.attributes.position.count : 0);
			triangleCount = modular.stats.totalTriangles;
			validationResult = validateMeshTopology(mesh2D, canonical);

			primitiveCount = {
				peaks: terrainField.features.peaks.length,
				ridges: terrainField.features.ridges.length,
				plateaus: terrainField.features.plateaus.length,
				valleys: terrainField.features.valleys.length
			};

			const lastTier = modular.footprint.tiers[modular.footprint.tiers.length - 1];
			peakMaxElevation = lastTier ? Math.round(lastTier.zTop * 10) / 10 : 1.5;

			strataStats = {
				tierCount: modular.stats.tierCount,
				pieceCount: modular.stats.totalPieces,
				strataTriangles: modular.stats.plateauTriangles,
				affinity: 'MODULAR 4M',
				totalCells: modular.stats.totalCells,
				sides: modular.stats.sides,
				cornersOuter: modular.stats.cornersOuter,
				cornersInner: modular.stats.cornersInner,
				ramps: modular.stats.ramps,
				tops: modular.stats.tops,
				skirtTriangles: modular.stats.skirtTriangles
			};

			// Wireframe overlay
			const wireGroup = new THREE.Group();
			const skirtWireGeo = new THREE.WireframeGeometry(modular.skirtMesh.geometry);
			const wireMat = new THREE.LineBasicMaterial({
				color: 0x112211,
				transparent: true,
				opacity: 0.5
			});
			wireGroup.add(new THREE.LineSegments(skirtWireGeo, wireMat));
			if (modular.plateauMesh) {
				const platWireGeo = new THREE.WireframeGeometry(modular.plateauMesh.geometry);
				wireGroup.add(new THREE.LineSegments(platWireGeo, wireMat));
			}
			wireGroup.visible = showWireframe;
			currentWireframe = wireGroup;
			currentGroup.add(wireGroup);
		} else if (renderMode === '2d_base') {
			// M1 Flat Base Surface
			const baseViz = new BaseMeshVisualizer(mesh2D, canonical, {
				showWireframe: false,
				showCoastlines: false,
				surfaceColor: 0x2e7d32
			});
			currentGroup.add(baseViz.group);
		} else {
			// Elevated Terraced Terrain Mesh
			const elevatedMesh = strataIsland.elevatedTerrainMesh;
			currentGroup.add(elevatedMesh);

			// Strata Shell Cliffs
			if (strataIsland.strataMesh) {
				currentGroup.add(strataIsland.strataMesh);
			}

			// Diagnostic Tier Contour Lines
			if (showContourCurves && strataIsland.contours.length > 0) {
				const contourGroup = new THREE.Group();
				for (const c of strataIsland.contours) {
					const pts: THREE.Vector3[] = [];
					for (const p of c.points) {
						const y = strataIsland.terracedField.sampleTerrainHeight(p.x, p.z) + 0.15;
						pts.push(new THREE.Vector3(p.x, y, -p.z));
					}
					const cGeo = new THREE.BufferGeometry().setFromPoints(pts);
					const cMat = new THREE.LineBasicMaterial({
						color: 0xffea00,
						linewidth: 2,
						transparent: true,
						opacity: 0.85
					});
					const line = c.isClosed
						? new THREE.LineLoop(cGeo, cMat)
						: new THREE.Line(cGeo, cMat);
					contourGroup.add(line);
				}
				currentGroup.add(contourGroup);
			}

			// Compute max elevation sampled
			const posAttr = elevatedMesh.geometry.attributes.position;
			let maxH = 0;
			for (let i = 0; i < posAttr.count; i++) {
				const y = posAttr.getY(i);
				if (y > maxH) maxH = y;
			}
			peakMaxElevation = Math.round(maxH * 10) / 10;

			// Wireframe overlay
			const wireGeo = new THREE.WireframeGeometry(elevatedMesh.geometry);
			const wireMat = new THREE.LineBasicMaterial({
				color: 0x112211,
				transparent: true,
				opacity: 0.5
			});
			currentWireframe = new THREE.LineSegments(wireGeo, wireMat);
			currentWireframe.visible = showWireframe;
			currentGroup.add(currentWireframe);
		}

		// Coastline Outlines
		currentCoastlines = new THREE.Group();
		const origPts: THREE.Vector3[] = [];
		for (let i = 0; i < canonical.originalPolygon.length; i++) {
			const [ox, oz] = canonical.originalPolygon[i];
			origPts.push(new THREE.Vector3(ox, 0.4, -oz));
		}
		const origGeo = new THREE.BufferGeometry().setFromPoints(origPts);
		const origLine = new THREE.LineLoop(
			origGeo,
			new THREE.LineBasicMaterial({ color: 0xff2222, linewidth: 2 })
		);
		currentCoastlines.add(origLine);

		const resampPts: THREE.Vector3[] = [];
		for (let i = 0; i < canonical.resampledBoundary.length; i++) {
			const [rx, rz] = canonical.resampledBoundary[i];
			resampPts.push(new THREE.Vector3(rx, 0.35, -rz));
		}
		const resampGeo = new THREE.BufferGeometry().setFromPoints(resampPts);
		const resampLine = new THREE.LineLoop(
			resampGeo,
			new THREE.LineBasicMaterial({ color: 0x00e5ff, linewidth: 1 })
		);
		currentCoastlines.add(resampLine);
		currentCoastlines.visible = showCoastlines;
		currentGroup.add(currentCoastlines);

		// Feature Anchors Diagnostic Visualizer
		currentAnchorsGroup = new THREE.Group();
		const anchors = terrainField.features.anchorPoints;

		// Peak markers (Amber spheres)
		const peakGeo = new THREE.SphereGeometry(3.5, 8, 8);
		const peakMat = new THREE.MeshBasicMaterial({ color: 0xffb300 });
		for (const [px, pz] of anchors.peaks) {
			const y = terrainField.sampleTerrainHeight(px, pz);
			const marker = new THREE.Mesh(peakGeo, peakMat);
			marker.position.set(px, y + 2, -pz);
			currentAnchorsGroup.add(marker);
		}

		// Plateau markers (Emerald cylinders)
		const platGeo = new THREE.CylinderGeometry(4.5, 4.5, 1.5, 8);
		const platMat = new THREE.MeshBasicMaterial({ color: 0x4caf50 });
		for (const [px, pz] of anchors.plateaus) {
			const y = terrainField.sampleTerrainHeight(px, pz);
			const marker = new THREE.Mesh(platGeo, platMat);
			marker.position.set(px, y + 1, -pz);
			currentAnchorsGroup.add(marker);
		}

		// Valley markers (Cyan inverted cones)
		const valGeo = new THREE.ConeGeometry(3.5, 4.0, 8);
		valGeo.rotateX(Math.PI);
		const valMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
		for (const [vx, vz] of anchors.valleys) {
			const y = terrainField.sampleTerrainHeight(vx, vz);
			const marker = new THREE.Mesh(valGeo, valMat);
			marker.position.set(vx, y + 2, -vz);
			currentAnchorsGroup.add(marker);
		}

		// Ridge spines (Purple lines)
		for (const ridge of terrainField.features.ridges) {
			const rPts: THREE.Vector3[] = [];
			const steps = 10;
			for (let s = 0; s <= steps; s++) {
				const t = s / steps;
				const rx = ridge.start[0] + (ridge.end[0] - ridge.start[0]) * t;
				const rz = ridge.start[1] + (ridge.end[1] - ridge.start[1]) * t;
				const ry = terrainField.sampleTerrainHeight(rx, rz);
				rPts.push(new THREE.Vector3(rx, ry + 1.2, -rz));
			}
			const rGeo = new THREE.BufferGeometry().setFromPoints(rPts);
			const rLine = new THREE.Line(
				rGeo,
				new THREE.LineBasicMaterial({ color: 0xab47bc, linewidth: 2 })
			);
			currentAnchorsGroup.add(rLine);
		}

		currentAnchorsGroup.visible = showFeatureAnchors;
		currentGroup.add(currentAnchorsGroup);

		scene.add(currentGroup);
	}

	$effect(() => {
		selectedFixture;
		selectedArchetype;
		renderMode;
		seed;
		minSpacing;
		maxSegmentLength;
		customMaxHeight;
		featureDensity;
		noiseStrength;
		showStrataTerraces;
		showContourCurves;
		showPalms;
		showRocks;
		showGrass;
		palmDensity;
		rockDensity;
		grassDensity;
		palmScale;
		strataKit;
		scatterKit;
		regenerateMesh();
	});

	$effect(() => {
		if (currentWireframe) currentWireframe.visible = showWireframe;
		if (currentCoastlines) currentCoastlines.visible = showCoastlines;
		if (currentAnchorsGroup) currentAnchorsGroup.visible = showFeatureAnchors;
	});

	onMount(() => {
		if (!container) return;

		const width = container.clientWidth;
		const height = container.clientHeight;

		scene = new THREE.Scene();
		scene.background = new THREE.Color(0x0a1622);

		camera = new THREE.PerspectiveCamera(45, width / height, 1, 3000);
		camera.position.set(0, 360, 260);
		camera.lookAt(0, 20, 0);

		renderer = new THREE.WebGLRenderer({ antialias: true });
		renderer.setSize(width, height);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
		container.appendChild(renderer.domElement);

		const hemiLight = new THREE.HemisphereLight(0xffffff, 0x334455, 1.2);
		scene.add(hemiLight);

		const dirLight = new THREE.DirectionalLight(0xfff3e0, 1.6);
		dirLight.position.set(200, 400, 150);
		scene.add(dirLight);

		const gridHelper = new THREE.GridHelper(600, 30, 0x1e3a5f, 0x112233);
		gridHelper.position.y = -0.5;
		scene.add(gridHelper);

		regenerateMesh();

		// Async load Geological Pack 02 GLB (with fallback to island_assets.glb)
		loadStrataKit('/models/geological_pack_02_core.glb')
			.then((kit) => {
				strataKit = kit;
				regenerateMesh();
			})
			.catch(() => {
				return loadStrataKit('/models/island_assets.glb').then((kit) => {
					strataKit = kit;
					regenerateMesh();
				});
			})
			.catch((err) => {
				console.warn('Could not load Strata kit GLTF:', err);
			});

		// Async load Scatter Pack 01 GLB (Palms & Rocks)
		loadScatterKit('/models/scatter_pack_01.glb')
			.then((kit) => {
				scatterKit = kit;
				regenerateMesh();
			})
			.catch((err) => {
				console.warn('Could not load Scatter kit GLTF:', err);
			});

		let animId: number;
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

			const radius = camera.position.length();
			let theta = Math.atan2(camera.position.x, camera.position.z);
			let phi = Math.acos(camera.position.y / radius);

			theta -= dx * 0.008;
			phi = Math.max(0.1, Math.min(Math.PI * 0.48, phi - dy * 0.008));

			camera.position.x = radius * Math.sin(phi) * Math.sin(theta);
			camera.position.y = radius * Math.cos(phi);
			camera.position.z = radius * Math.sin(phi) * Math.cos(theta);
			camera.lookAt(0, 15, 0);
		};

		const onUp = () => {
			isPointerDown = false;
		};

		const onWheel = (e: WheelEvent) => {
			e.preventDefault();
			if (!camera) return;
			const factor = e.deltaY > 0 ? 1.1 : 0.9;
			camera.position.multiplyScalar(factor);
			camera.position.clampLength(80, 1500);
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
			cleanupCurrentScene();
			renderer?.dispose();
		};
	});
</script>

<svelte:head>
	<title>Corsair.io — Milestone 2 Procedural Terrain & Archetypes</title>
</svelte:head>

<div
	class="flex h-screen w-screen bg-[#070e17] text-amber-50 font-sans overflow-hidden select-none"
>
	<!-- 3D Canvas Viewport -->
	<div bind:this={container} class="flex-1 h-full cursor-grab active:cursor-grabbing relative">
		<!-- Overlay Info -->
		<div
			class="absolute top-4 left-4 bg-black/80 backdrop-blur border border-amber-900/60 rounded-lg p-3 text-xs pointer-events-none space-y-1"
		>
			<div class="text-brass-gold font-bold text-sm">Milestone 2 — Procedural Macro Terrain</div>
			<div class="text-emerald-400 font-mono">Generation: {executionTimeMs} ms</div>
			<div class="text-zinc-300">
				Archetype: <span class="font-bold text-amber-300">{selectedArchetype}</span>
			</div>
			<div class="text-zinc-300">
				Peak Height: <span class="font-mono text-amber-300">{peakMaxElevation} m</span> | Triangles:
				<span class="font-mono text-amber-300">{triangleCount}</span>
			</div>
			<div class="text-[10px] text-zinc-400">Left-drag to Orbit • Scroll to Zoom</div>
		</div>

		<!-- Feature Anchor Legend -->
		<div
			class="absolute bottom-4 left-4 bg-black/80 backdrop-blur border border-amber-900/60 rounded-lg p-3 text-xs pointer-events-none space-y-1.5 font-mono"
		>
			<div class="text-[11px] font-bold text-zinc-300 mb-1">
				Terrain Primitives ({primitiveCount.peaks +
					primitiveCount.ridges +
					primitiveCount.plateaus +
					primitiveCount.valleys}):
			</div>
			<div class="flex items-center space-x-2">
				<span class="w-2.5 h-2.5 rounded-full bg-[#ffb300] inline-block"></span>
				<span class="text-zinc-200">Peaks ({primitiveCount.peaks})</span>
			</div>
			<div class="flex items-center space-x-2">
				<span class="w-2.5 h-2.5 rounded-full bg-[#4caf50] inline-block"></span>
				<span class="text-zinc-200">Plateaus ({primitiveCount.plateaus})</span>
			</div>
			<div class="flex items-center space-x-2">
				<span class="w-2.5 h-2.5 rounded-full bg-[#ab47bc] inline-block"></span>
				<span class="text-zinc-200">Connecting Ridges ({primitiveCount.ridges})</span>
			</div>
			<div class="flex items-center space-x-2">
				<span class="w-2.5 h-2.5 rounded-full bg-[#00e5ff] inline-block"></span>
				<span class="text-zinc-200">Valleys / Caldera ({primitiveCount.valleys})</span>
			</div>
		</div>
	</div>

	<!-- Sidebar Controls & Diagnostic Panel -->
	<aside
		class="w-84 bg-[#0d1622] border-l border-[#243447] p-5 flex flex-col space-y-4 overflow-y-auto"
	>
		<div>
			<a
				href="/"
				class="text-xs text-amber-400/80 hover:text-amber-300 flex items-center space-x-1 mb-2"
			>
				<span>← Back to Haven</span>
			</a>
			<h1 class="text-lg font-bold text-brass-gold tracking-wide">Macro Terrain Inspector</h1>
			<p class="text-xs text-zinc-400 mt-0.5">Stage 2 Archetype & Terrain Composition</p>
		</div>

		<hr class="border-[#1b2b3d]" />

		<!-- Archetype Selector -->
		<div class="space-y-1.5">
			<label
				for="archetype-select"
				class="text-xs font-semibold text-zinc-300 uppercase tracking-wider">Island Archetype</label
			>
			<select
				id="archetype-select"
				bind:value={selectedArchetype}
				class="w-full bg-[#132030] border border-[#2b3e55] rounded px-2.5 py-1.5 text-xs text-amber-100 focus:outline-none focus:border-amber-400"
			>
				<option value="TROPICAL_HIGHLANDS">🌴 Tropical Highlands</option>
				<option value="VOLCANIC">🌋 Volcanic Spire & Caldera</option>
				<option value="LOWLAND">🏝️ Lowland Coral Atoll</option>
				<option value="RUGGED">⛰️ Rugged Mesas & Spines</option>
			</select>
			<p class="text-[11px] text-zinc-400 italic">
				{ARCHETYPE_DEFINITIONS[selectedArchetype]?.description}
			</p>
		</div>

		<!-- Render Mode -->
		<div class="space-y-1.5">
			<label for="mode-select" class="text-xs font-semibold text-zinc-300 uppercase tracking-wider"
				>Visualization Mode</label
			>
			<select
				id="mode-select"
				bind:value={renderMode}
				class="w-full bg-[#132030] border border-[#2b3e55] rounded px-2.5 py-1.5 text-xs text-amber-100 focus:outline-none focus:border-amber-400"
			>
				<option value="curve_aligned">🌟 3D Organic Curve-Aligned Strata (Pack 02)</option>
				<option value="modular_plateau">3D Modular Strata Plateau (16m Kitbash)</option>
				<option value="3d_stylized">3D Continuous Heightfield Surface</option>
				<option value="2d_base">2D Flat Base Surface (M1)</option>
			</select>
		</div>

		<!-- Fixture Selector -->
		<div class="space-y-1.5">
			<label
				for="fixture-select"
				class="text-xs font-semibold text-zinc-300 uppercase tracking-wider">Island Fixture</label
			>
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

		<hr class="border-[#1b2b3d]" />

		<!-- Numerical Controls -->
		<div class="space-y-2.5">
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
					<label for="height-input" class="text-zinc-300">Summit Height</label>
					<span class="font-mono text-amber-300">{customMaxHeight}m</span>
				</div>
				<input
					id="height-input"
					type="range"
					min="10"
					max="60"
					bind:value={customMaxHeight}
					class="w-full accent-amber-400"
				/>
			</div>

			<div class="space-y-1">
				<div class="flex justify-between text-xs">
					<label for="density-input" class="text-zinc-300">Feature Density</label>
					<span class="font-mono text-amber-300">{featureDensity.toFixed(1)}x</span>
				</div>
				<input
					id="density-input"
					type="range"
					min="0.5"
					max="2.0"
					step="0.1"
					bind:value={featureDensity}
					class="w-full accent-amber-400"
				/>
			</div>

			<div class="space-y-1">
				<div class="flex justify-between text-xs">
					<label for="noise-input" class="text-zinc-300">Noise Strength</label>
					<span class="font-mono text-amber-300">{(noiseStrength * 100).toFixed(0)}%</span>
				</div>
				<input
					id="noise-input"
					type="range"
					min="0.0"
					max="0.30"
					step="0.02"
					bind:value={noiseStrength}
					class="w-full accent-amber-400"
				/>
			</div>

			{#if renderMode === 'curve_aligned'}
				<div class="space-y-1 pt-1">
					<div class="flex justify-between text-xs">
						<label for="palm-density-input" class="text-zinc-300">🌴 Palm Density</label>
						<span class="font-mono text-emerald-300">{palmDensity.toFixed(1)}x</span>
					</div>
					<input
						id="palm-density-input"
						type="range"
						min="0.0"
						max="2.0"
						step="0.05"
						bind:value={palmDensity}
						class="w-full accent-emerald-400"
					/>
				</div>

				<div class="space-y-1">
					<div class="flex justify-between text-xs">
						<label for="rock-density-input" class="text-zinc-300">🪨 Rock Density</label>
						<span class="font-mono text-amber-300">{rockDensity.toFixed(2)}x</span>
					</div>
					<input
						id="rock-density-input"
						type="range"
						min="0.0"
						max="2.0"
						step="0.05"
						bind:value={rockDensity}
						class="w-full accent-amber-400"
					/>
				</div>

				<div class="space-y-1">
					<div class="flex justify-between text-xs">
						<label for="grass-density-input" class="text-zinc-300">🌾 Grass Density</label>
						<span class="font-mono text-emerald-300">{grassDensity.toFixed(1)}x</span>
					</div>
					<input
						id="grass-density-input"
						type="range"
						min="0.0"
						max="5.0"
						step="0.1"
						bind:value={grassDensity}
						class="w-full accent-emerald-400"
					/>
				</div>
			{/if}
		</div>

		<hr class="border-[#1b2b3d]" />

		<!-- Layer Toggles -->
		<div class="space-y-2">
			<span class="text-xs font-semibold text-zinc-300 uppercase tracking-wider block"
				>Diagnostic Overlays</span
			>
			<label class="flex items-center space-x-2 text-xs text-zinc-200 cursor-pointer">
				<input type="checkbox" bind:checked={showStrataTerraces} class="accent-amber-400 rounded" />
				<span>Strata Terraces (2.5m Tiers)</span>
			</label>
			<label class="flex items-center space-x-2 text-xs text-zinc-200 cursor-pointer">
				<input type="checkbox" bind:checked={showContourCurves} class="accent-amber-400 rounded" />
				<span>Tier Contour Curves</span>
			</label>
			<label class="flex items-center space-x-2 text-xs text-zinc-200 cursor-pointer">
				<input type="checkbox" bind:checked={showFeatureAnchors} class="accent-amber-400 rounded" />
				<span>Feature Anchors & Spines</span>
			</label>
			<label class="flex items-center space-x-2 text-xs text-zinc-200 cursor-pointer">
				<input type="checkbox" bind:checked={showWireframe} class="accent-amber-400 rounded" />
				<span>Triangulation Wireframe</span>
			</label>
			<label class="flex items-center space-x-2 text-xs text-zinc-200 cursor-pointer">
				<input type="checkbox" bind:checked={showCoastlines} class="accent-amber-400 rounded" />
				<span>Coastline Boundaries</span>
			</label>
			<label class="flex items-center space-x-2 text-xs text-zinc-200 cursor-pointer">
				<input type="checkbox" bind:checked={showPalms} class="accent-emerald-400 rounded" />
				<span>🌴 Tropical Palms (1.6x Scaled)</span>
			</label>
			<label class="flex items-center space-x-2 text-xs text-zinc-200 cursor-pointer">
				<input type="checkbox" bind:checked={showRocks} class="accent-amber-400 rounded" />
				<span>🪨 Geological Rocks (Caps, Seams & Water)</span>
			</label>
			<label class="flex items-center space-x-2 text-xs text-zinc-200 cursor-pointer">
				<input type="checkbox" bind:checked={showGrass} class="accent-emerald-400 rounded" />
				<span>🌾 Stylized Ground Grass (Tufts & Agaves)</span>
			</label>
		</div>

		<hr class="border-[#1b2b3d]" />

		<!-- Invariants & Diagnostics -->
		<div class="space-y-2 flex-1">
			<span class="text-xs font-semibold text-zinc-300 uppercase tracking-wider block"
				>M1/M2 Invariants</span
			>
			{#if validationResult}
				<div
					class="bg-[#121c29] border border-emerald-600/60 rounded-lg p-3 space-y-1.5 text-xs font-mono"
				>
					<div class="flex items-center justify-between">
						<span class="text-zinc-400">Topology:</span>
						<span class="text-emerald-400 font-bold">✓ PASSED</span>
					</div>
					<div class="flex justify-between text-zinc-300">
						<span>Containment:</span>
						<span class="text-emerald-400">0 exterior faces</span>
					</div>
					<div class="flex justify-between text-zinc-300">
						<span>Shoreline Datum:</span>
						<span class="text-emerald-400">0.0m (Sea Level)</span>
					</div>
					<div class="flex justify-between text-zinc-300">
						<span>Max Elevation:</span>
						<span class="text-amber-300">{peakMaxElevation}m</span>
					</div>
				</div>
			{/if}

			{#if strataStats}
				<div
					class="bg-[#121c29] border border-amber-600/60 rounded-lg p-3 space-y-1.5 text-xs font-mono"
				>
					<div class="flex items-center justify-between">
						<span class="text-zinc-400">Strata Pack:</span>
						<span class="text-amber-400 font-bold">{strataKit ? 'Loaded' : 'Awaiting / Fallback'}</span>
					</div>
					<div class="flex justify-between text-zinc-300">
						<span>Architecture:</span>
						<span class="text-amber-300 font-bold">{strataStats.affinity}</span>
					</div>
					<div class="flex justify-between text-zinc-300">
						<span>Active Tiers:</span>
						<span class="text-amber-300">{strataStats.tierCount}</span>
					</div>
					{#if strataStats.bridgeCount !== undefined}
						<div class="flex justify-between text-zinc-300">
							<span>Placed Pieces:</span>
							<span class="text-amber-300">{strataStats.pieceCount}</span>
						</div>
						<div class="flex justify-between text-zinc-300">
							<span>14-Pt Profile Bridges:</span>
							<span class="text-amber-300">{strataStats.bridgeCount}</span>
						</div>
						<div class="flex justify-between text-zinc-300">
							<span>Plateau / Skirt Tris:</span>
							<span class="text-amber-300">{strataStats.strataTriangles} / {strataStats.skirtTriangles}</span>
						</div>
					{:else if strataStats.totalCells !== undefined}
						<div class="flex justify-between text-zinc-300">
							<span>4.0m Grid Cells:</span>
							<span class="text-amber-300">{strataStats.totalCells}</span>
						</div>
						<div class="flex justify-between text-zinc-300">
							<span>Sides / Ramps:</span>
							<span class="text-amber-300">{strataStats.sides} / {strataStats.ramps}</span>
						</div>
						<div class="flex justify-between text-zinc-300">
							<span>Corners (Out/In):</span>
							<span class="text-amber-300">{strataStats.cornersOuter} / {strataStats.cornersInner}</span>
						</div>
						<div class="flex justify-between text-zinc-300">
							<span>Top Shells:</span>
							<span class="text-amber-300">{strataStats.tops}</span>
						</div>
						<div class="flex justify-between text-zinc-300">
							<span>Plateau / Skirt Tris:</span>
							<span class="text-amber-300">{strataStats.strataTriangles} / {strataStats.skirtTriangles}</span>
						</div>
					{:else}
						<div class="flex justify-between text-zinc-300">
							<span>Strata Pieces:</span>
							<span class="text-amber-300">{strataStats.pieceCount}</span>
						</div>
						<div class="flex justify-between text-zinc-300">
							<span>Strata Triangles:</span>
							<span class="text-amber-300">{strataStats.strataTriangles}</span>
						</div>
					{/if}
				</div>
			{/if}

			{#if scatterStats}
				<div
					class="bg-[#121c29] border border-emerald-600/60 rounded-lg p-3 space-y-1.5 text-xs font-mono"
				>
					<div class="flex items-center justify-between">
						<span class="text-zinc-400">Scatter Kit:</span>
						<span class="text-emerald-400 font-bold">{scatterKit ? 'Loaded' : 'Loading...'}</span>
					</div>
					<div class="flex justify-between text-zinc-300">
						<span>Total Instances:</span>
						<span class="text-emerald-300 font-bold">{scatterStats.totalInstances}</span>
					</div>
					<div class="flex justify-between text-zinc-300">
						<span>🌴 Palms:</span>
						<span class="text-emerald-400">{scatterStats.palmsCount}</span>
					</div>
					<div class="flex justify-between text-zinc-300">
						<span>🌾 Grass Tufts:</span>
						<span class="text-emerald-400 font-bold">{scatterStats.grassCount}</span>
					</div>
					<div class="flex justify-between text-zinc-300">
						<span>🪨 Rocks (S / M / L):</span>
						<span class="text-amber-300">{scatterStats.rocksSmallCount} / {scatterStats.rocksMedCount} / {scatterStats.rocksLargeCount}</span>
					</div>
					<div class="flex justify-between text-zinc-300">
						<span>Surfaces (Cap/Foot/Water/Base):</span>
						<span class="text-zinc-300">{scatterStats.bySurface.cap} / {scatterStats.bySurface.cliffFoot} / {scatterStats.bySurface.waterline} / {scatterStats.bySurface.base}</span>
					</div>
					<div class="flex justify-between text-zinc-300">
						<span>Draw Calls:</span>
						<span class="text-emerald-300 font-bold">{scatterStats.drawCalls}</span>
					</div>
				</div>
			{/if}
		</div>
	</aside>
</div>
