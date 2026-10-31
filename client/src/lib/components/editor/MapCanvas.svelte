<script lang="ts">
	import type { SessionConfig, IslandConfig, SandbarConfig } from '../../editor/types.js';

	interface Props {
		session: SessionConfig;
		selectedId?: number | null;
		selectedType?: 'island' | 'sandbar' | null;
		onSelect?: (type: 'island' | 'sandbar', id: number) => void;
	}

	let { session = $bindable(), selectedId = null, selectedType = null, onSelect }: Props = $props();

	let svgElement: SVGSVGElement | null = $state(null);
	let panX = $state(0);
	let panY = $state(0);
	let zoom = $state(0.1); // Map zoom scale (8000 world units fitted in ~800px)

	let isPanning = $state(false);
	let startPanX = $state(0);
	let startPanY = $state(0);

	let draggingEntity: { type: 'island' | 'sandbar'; id: number } | null = $state(null);
	let dragStartMouseX = $state(0);
	let dragStartMouseY = $state(0);
	let dragStartEntityX = $state(0);
	let dragStartEntityZ = $state(0);

	const halfWorld = $derived(session.worldSize / 2);

	// World frame is [0, worldSize] with the origin at the south-west corner.
	// The view is centred on the world centre, so shift world units by halfWorld.
	function sx(v: number): number {
		return (v - halfWorld) * zoom;
	}

	function handleWheel(e: WheelEvent) {
		e.preventDefault();
		const zoomFactor = e.deltaY < 0 ? 1.15 : 0.85;
		const newZoom = Math.min(Math.max(zoom * zoomFactor, 0.03), 1.5);

		// Zoom toward mouse pointer
		if (svgElement) {
			const rect = svgElement.getBoundingClientRect();
			const mouseX = e.clientX - rect.left - (svgElement.clientWidth / 2 + panX);
			const mouseY = e.clientY - rect.top - (svgElement.clientHeight / 2 + panY);

			panX -= mouseX * (newZoom / zoom - 1);
			panY -= mouseY * (newZoom / zoom - 1);
		}

		zoom = newZoom;
	}

	function handleMouseDown(e: MouseEvent) {
		if (e.button === 0 && !draggingEntity) {
			isPanning = true;
			startPanX = e.clientX - panX;
			startPanY = e.clientY - panY;
		}
	}

	function handleMouseMove(e: MouseEvent) {
		if (isPanning) {
			panX = e.clientX - startPanX;
			panY = e.clientY - startPanY;
		} else if (draggingEntity && svgElement) {
			const rect = svgElement.getBoundingClientRect();
			const currentMouseX = e.clientX - rect.left;
			const currentMouseY = e.clientY - rect.top;

			const dx = (currentMouseX - dragStartMouseX) / zoom;
			const dz = (currentMouseY - dragStartMouseY) / zoom;

			if (draggingEntity.type === 'island') {
				const island = session.islands.find((i) => i.id === draggingEntity!.id);
				if (island) {
					island.x = Math.round(dragStartEntityX + dx);
					island.z = Math.round(dragStartEntityZ + dz);
				}
			} else {
				const sandbar = session.sandbars.find((s) => s.id === draggingEntity!.id);
				if (sandbar) {
					sandbar.x = Math.round(dragStartEntityX + dx);
					sandbar.z = Math.round(dragStartEntityZ + dz);
				}
			}
		}
	}

	function handleMouseUp() {
		isPanning = false;
		draggingEntity = null;
	}

	function startDrag(
		e: MouseEvent,
		type: 'island' | 'sandbar',
		entity: IslandConfig | SandbarConfig
	) {
		e.stopPropagation();
		onSelect?.(type, entity.id);
		draggingEntity = { type, id: entity.id };

		if (svgElement) {
			const rect = svgElement.getBoundingClientRect();
			dragStartMouseX = e.clientX - rect.left;
			dragStartMouseY = e.clientY - rect.top;
		}
		dragStartEntityX = entity.x;
		dragStartEntityZ = entity.z;
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class="relative w-full h-[520px] bg-slate-950 overflow-hidden select-none border border-slate-800 rounded-lg shadow-inner"
>
	<svg
		bind:this={svgElement}
		class="w-full h-full cursor-grab active:cursor-grabbing"
		onwheel={handleWheel}
		onmousedown={handleMouseDown}
		onmousemove={handleMouseMove}
		onmouseup={handleMouseUp}
	>
		<!-- World Ocean Boundary -->
		<g
			transform={`translate(${(svgElement?.clientWidth ?? 800) / 2 + panX}, ${(svgElement?.clientHeight ?? 600) / 2 + panY})`}
		>
			<!-- Gridlines -->
			<rect
				x={-halfWorld * zoom}
				y={-halfWorld * zoom}
				width={session.worldSize * zoom}
				height={session.worldSize * zoom}
				fill="#0a192f"
				stroke="#1e3a8a"
				stroke-width="2"
				stroke-dasharray="8 8"
			/>

			<!-- World centre axes (world frame origin is the south-west corner) -->
			<line
				x1={-halfWorld * zoom}
				y1="0"
				x2={halfWorld * zoom}
				y2="0"
				stroke="#1e293b"
				stroke-width="1"
			/>
			<line
				x1="0"
				y1={-halfWorld * zoom}
				x2="0"
				y2={halfWorld * zoom}
				stroke="#1e293b"
				stroke-width="1"
			/>

			<!-- Sandbars -->
			{#each session.sandbars as sandbar (sandbar.id)}
				<g class="cursor-pointer" onmousedown={(e) => startDrag(e, 'sandbar', sandbar)}>
					<circle
						cx={sx(sandbar.x)}
						cy={sx(sandbar.z)}
						r={sandbar.radius * zoom}
						fill="#0d9488"
						fill-opacity={selectedType === 'sandbar' && selectedId === sandbar.id ? '0.6' : '0.3'}
						stroke="#2dd4bf"
						stroke-width={selectedType === 'sandbar' && selectedId === sandbar.id ? '3' : '1'}
					/>
					<text
						x={sx(sandbar.x)}
						y={sx(sandbar.z + sandbar.radius + 20)}
						text-anchor="middle"
						fill="#5eead4"
						font-size="11"
						font-weight="bold"
					>
						Shallow #{sandbar.id}
					</text>
				</g>
			{/each}

			<!-- Islands & Docking Perimeters -->
			{#each session.islands as island (island.id)}
				<g class="cursor-pointer" onmousedown={(e) => startDrag(e, 'island', island)}>
					<!-- Docking Perimeter Boundary -->
					{#if island.boundary && island.boundary.length >= 3}
						<polygon
							points={island.boundary
								.map(([bx, bz]) => `${sx(island.x + bx)},${sx(island.z + bz)}`)
								.join(' ')}
							fill="#0284c7"
							fill-opacity="0.12"
							stroke="#38bdf8"
							stroke-width="1.5"
							stroke-dasharray="4 4"
						/>
					{:else}
						<circle
							cx={sx(island.x)}
							cy={sx(island.z)}
							r={island.dockRadius * zoom}
							fill="#0284c7"
							fill-opacity="0.12"
							stroke="#38bdf8"
							stroke-width="1.5"
							stroke-dasharray="4 4"
						/>
					{/if}

					<!-- Island Landmass -->
					{#if island.coastline && island.coastline.length >= 3}
						<polygon
							points={island.coastline
								.map(([cx, cz]) => `${sx(island.x + cx)},${sx(island.z + cz)}`)
								.join(' ')}
							fill="#d97706"
							stroke={selectedType === 'island' && selectedId === island.id ? '#ffffff' : '#b45309'}
							stroke-width={selectedType === 'island' && selectedId === island.id ? '3' : '1.5'}
						/>
					{:else}
						<circle
							cx={sx(island.x)}
							cy={sx(island.z)}
							r={island.radius * zoom}
							fill="#d97706"
							stroke={selectedType === 'island' && selectedId === island.id ? '#ffffff' : '#b45309'}
							stroke-width={selectedType === 'island' && selectedId === island.id ? '3' : '1.5'}
						/>
					{/if}

					<!-- Island Label -->
					<text
						x={sx(island.x)}
						y={sx(island.z) + 4}
						text-anchor="middle"
						fill="#ffffff"
						font-size="12"
						font-weight="bold"
						pointer-events="none"
					>
						{island.name}
					</text>

					<text
						x={sx(island.x)}
						y={sx(island.z + island.radius + 18)}
						text-anchor="middle"
						fill="#cbd5e1"
						font-size="10"
					>
						({island.x}, {island.z})
					</text>
				</g>
			{/each}
		</g>
	</svg>

	<!-- Map overlay controls -->
	<div
		class="absolute bottom-3 right-3 flex items-center space-x-2 bg-slate-900/80 px-3 py-1.5 rounded-md border border-slate-700 text-xs text-slate-300 backdrop-blur-sm"
	>
		<span>Zoom: {Math.round(zoom * 100)}%</span>
		<button
			type="button"
			class="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 rounded text-white border border-slate-600"
			onclick={() => {
				panX = 0;
				panY = 0;
				zoom = 0.1;
			}}
		>
			Reset View
		</button>
	</div>

	<div
		class="absolute top-3 left-3 bg-slate-900/80 px-3 py-1.5 rounded-md border border-slate-700 text-xs text-slate-300 backdrop-blur-sm"
	>
		<span class="text-amber-400 font-semibold">● Island</span> |
		<span class="text-teal-400 font-semibold">● Sandbar</span> |
		<span class="text-sky-400 font-semibold">◌ Dock Ring</span>
		<span class="text-slate-400 ml-2">(Drag to move, scroll to zoom)</span>
	</div>
</div>
