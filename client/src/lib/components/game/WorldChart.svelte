<script lang="ts">
	import type { EntityStore } from '$lib/game/entity_store';
	import { worldToChart, headingToDegrees } from '$lib/game/minimap_math';
	import BrassRivets from '$lib/components/ui/BrassRivets.svelte';

	interface Props {
		entityStore: EntityStore;
		selfPos?: { x: number; z: number };
		selfHeading?: number;
		isOpen?: boolean;
	}

	let { entityStore, selfPos = { x: 0, z: 0 }, selfHeading = 0, isOpen = false }: Props = $props();

	const chartSize = 480;

	let worldSize = $derived(entityStore.getWorldSize());
	let islands = $derived(entityStore.getIslands());
	let sandbars = $derived(entityStore.getSandbars());

	// Reactive access to live ships & crates from store
	let ships = $derived.by(() => {
		void selfPos;
		return Array.from(entityStore.getShips().values());
	});
	let crates = $derived.by(() => {
		void selfPos;
		return Array.from(entityStore.getCrates().values());
	});

	let selfChartPos = $derived(worldToChart(selfPos.x, selfPos.z, worldSize, chartSize));
	let headingDeg = $derived(headingToDegrees(selfHeading));

	function scaleLength(len: number): number {
		return (len / worldSize) * chartSize;
	}
</script>

{#if isOpen}
	<div
		class="fixed inset-0 z-30 pointer-events-none flex items-center justify-center select-none p-4"
	>
		<!-- Aged Parchment Chart Container with Burnished Brass Rim -->
		<div
			class="relative rounded-2xl p-4 sm:p-5 shadow-2xl border-4 border-[#5a3416] bg-[#faedd2]/90 backdrop-blur-sm text-[#382110]"
			style="width: {chartSize + 48}px;"
		>
			<!-- Corner Brass Rivets -->
			<BrassRivets offset="md" />

			<!-- Chart Header -->
			<div class="flex items-center justify-between pb-2 mb-2 border-b-2 border-[#c2a270]">
				<div class="flex items-center space-x-2">
					<span class="text-xl">🗺️</span>
					<span class="font-pirate text-2xl text-[#4a230c] tracking-wider">
						Carta Marina • Archipelago Chart
					</span>
				</div>
				<span
					class="badge-brass text-[10px] font-nautical font-black uppercase px-2 py-0.5 rounded border border-[#8a5712]"
				>
					[M] Close Chart
				</span>
			</div>

			<!-- Sea Chart SVG Canvas -->
			<div
				class="relative w-[{chartSize}px] h-[{chartSize}px] border-2 border-[#b89562] rounded-lg overflow-hidden shadow-inner bg-[#fff9ea]/85"
				style="width: {chartSize}px; height: {chartSize}px;"
			>
				<svg
					viewBox="0 0 {chartSize} {chartSize}"
					width={chartSize}
					height={chartSize}
					class="w-full h-full"
				>
					<defs>
						<!-- Sea Chart Water Gradient -->
						<radialGradient id="world-chart-sea" cx="50%" cy="50%" r="50%">
							<stop offset="0%" stop-color="#fffdf5" />
							<stop offset="70%" stop-color="#faedd2" />
							<stop offset="100%" stop-color="#edd9b4" />
						</radialGradient>
					</defs>

					<!-- Chart Sea Base -->
					<rect x="0" y="0" width={chartSize} height={chartSize} fill="url(#world-chart-sea)" />

					<!-- Rhumb Navigation Lines & Grid -->
					{#each [0.25, 0.5, 0.75] as factor (factor)}
						<line
							x1={chartSize * factor}
							y1="0"
							x2={chartSize * factor}
							y2={chartSize}
							stroke="#caa56f"
							stroke-width="0.8"
							stroke-dasharray="4 4"
						/>
						<line
							x1="0"
							y1={chartSize * factor}
							x2={chartSize}
							y2={chartSize * factor}
							stroke="#caa56f"
							stroke-width="0.8"
							stroke-dasharray="4 4"
						/>
					{/each}

					<!-- World Boundary Perimeter Border -->
					<rect
						x="2"
						y="2"
						width={chartSize - 4}
						height={chartSize - 4}
						fill="none"
						stroke="#b91c1c"
						stroke-width="2"
						stroke-dasharray="6 3"
					/>

					<!-- Sandbars (Organic Submerged Tidal Shoals - Anonymous Navigational Hazard) -->
					{#each sandbars as sb (sb.id)}
						{@const pos = worldToChart(sb.x, sb.z, worldSize, chartSize)}
						{@const r = scaleLength(sb.radius)}
						<g>
							{#if sb.polygon && sb.polygon.length >= 3}
								{@const polyPoints = sb.polygon
									.map(([lx, lz]) => {
										const pt = worldToChart(sb.x + lx, sb.z + lz, worldSize, chartSize);
										return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
									})
									.join(' ')}
								<polygon
									points={polyPoints}
									fill="#80cbc4"
									fill-opacity="0.28"
									stroke="#4db6ac"
									stroke-width="1.2"
									stroke-dasharray="4,3"
								/>
							{:else}
								<circle
									cx={pos.x}
									cy={pos.y}
									{r}
									fill="#80cbc4"
									fill-opacity="0.28"
									stroke="#4db6ac"
									stroke-width="1.2"
									stroke-dasharray="4,3"
								/>
							{/if}
						</g>
					{/each}

					<!-- Islands & Port Docks -->
					{#each islands as isle (isle.id)}
						{@const pos = worldToChart(isle.x, isle.z, worldSize, chartSize)}
						{@const r = scaleLength(isle.radius)}
						{@const dockR = scaleLength(isle.dockRadius)}
						<g>
							<!-- Safe Harbor Docking Boundary -->
							{#if isle.boundary && isle.boundary.length >= 3}
								<polygon
									points={isle.boundary
										.map(([bx, bz]) => {
											const p = worldToChart(isle.x + bx, isle.z + bz, worldSize, chartSize);
											return `${p.x},${p.y}`;
										})
										.join(' ')}
									fill="#0284c7"
									fill-opacity="0.08"
									stroke="#0284c7"
									stroke-width="1.2"
									stroke-dasharray="4 3"
								/>
							{:else}
								<circle
									cx={pos.x}
									cy={pos.y}
									r={dockR}
									fill="#0284c7"
									fill-opacity="0.08"
									stroke="#0284c7"
									stroke-width="1.2"
									stroke-dasharray="4 3"
								/>
							{/if}

							<!-- Island Landmass -->
							{#if isle.coastline && isle.coastline.length >= 3}
								<polygon
									points={isle.coastline
										.map(([cx, cz]) => {
											const p = worldToChart(isle.x + cx, isle.z + cz, worldSize, chartSize);
											return `${p.x},${p.y}`;
										})
										.join(' ')}
									fill="#7f9c52"
									stroke="#3f5a22"
									stroke-width="1.5"
								/>
							{:else}
								<circle
									cx={pos.x}
									cy={pos.y}
									{r}
									fill="#7f9c52"
									stroke="#3f5a22"
									stroke-width="1.5"
								/>
							{/if}

							<!-- Island Name Tag -->
							<text
								x={pos.x}
								y={pos.y + 3}
								text-anchor="middle"
								font-family="'Cinzel', Georgia, serif"
								font-weight="900"
								font-size="10"
								fill="#2d1708"
								filter="drop-shadow(0 1px 1px rgba(255,255,255,0.7))"
							>
								{isle.name}
							</text>
						</g>
					{/each}

					<!-- Floating Cargo / Treasure Crates -->
					{#each crates as crate (crate.id)}
						{@const pos = worldToChart(crate.x, crate.z, worldSize, chartSize)}
						{#if crate.isGolden}
							<!-- Golden Royal Treasure: Red "X" Marks the Spot -->
							<g transform="translate({pos.x}, {pos.y})">
								<circle r="10" fill="rgba(220, 38, 38, 0.25)" />
								<line
									x1="-7"
									y1="-7"
									x2="7"
									y2="7"
									stroke="#b91c1c"
									stroke-width="2.5"
									stroke-linecap="round"
								/>
								<line
									x1="-7"
									y1="7"
									x2="7"
									y2="-7"
									stroke="#b91c1c"
									stroke-width="2.5"
									stroke-linecap="round"
								/>
								<text
									y="-10"
									text-anchor="middle"
									font-size="9"
									fill="#7f1d1d"
									font-family="serif"
									font-weight="bold"
								>
									👑 Royal Treasure
								</text>
							</g>
						{:else}
							<rect
								x={pos.x - 3}
								y={pos.y - 3}
								width="6"
								height="6"
								fill="#d97706"
								stroke="#78350f"
								stroke-width="1"
								rx="1"
							/>
						{/if}
					{/each}

					<!-- Enemy Ships (within detection radius) -->
					{#each ships as ship (ship.id)}
						{@const pos = worldToChart(ship.x, ship.z, worldSize, chartSize)}
						<circle
							cx={pos.x}
							cy={pos.y}
							r="4"
							fill="#e11d48"
							stroke="#881337"
							stroke-width="1.2"
						/>
					{/each}

					<!-- Player Ship (Own vessel with heading rotation) -->
					<g transform="translate({selfChartPos.x} {selfChartPos.y}) rotate({headingDeg})">
						<polygon
							points="0,-9 6,7 0,3 -6,7"
							fill="#15803d"
							stroke="#052e16"
							stroke-width="1.5"
							filter="drop-shadow(0 2px 3px rgba(0,0,0,0.4))"
						/>
					</g>
				</svg>

				<!-- North Compass Rose in Corner -->
				<div
					class="absolute top-2 right-2 pointer-events-none opacity-80 flex flex-col items-center"
				>
					<span class="font-nautical font-black text-xs text-[#8a180b]">N</span>
					<span class="text-xs">🧭</span>
				</div>
			</div>

			<!-- Chart Footer Note -->
			<div class="mt-2 flex items-center justify-between text-[10px] font-nautical text-[#69431e]">
				<span>Archipelago: {worldSize} × {worldSize} Leagues</span>
				<span>Ships & Crates revealed via Mariner's Sight (500u)</span>
			</div>
		</div>
	</div>
{/if}
