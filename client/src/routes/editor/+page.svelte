<script lang="ts">
	import MapCanvas from '$lib/components/editor/MapCanvas.svelte';
	import EditorToolbar from '$lib/components/editor/EditorToolbar.svelte';
	import EditorInspector from '$lib/components/editor/EditorInspector.svelte';
	import { EditorSession } from '$lib/editor/EditorSession.svelte';

	const editor = new EditorSession();
</script>

<svelte:head>
	<title>Corsair.io — Session Config Editor</title>
</svelte:head>

<div class="min-h-screen bg-slate-900 text-slate-100 flex flex-col font-sans">
	<!-- Editor Top Action Bar -->
	<EditorToolbar {editor} />

	<!-- Main Body: Map on Top, Panels Below -->
	<main class="flex-1 p-6 space-y-6 max-w-7xl mx-auto w-full">
		<!-- Overlap Warnings -->
		{#if editor.localOverlaps.length > 0}
			<div
				class="bg-rose-950/60 border border-rose-800 text-rose-300 px-4 py-3 rounded-lg text-sm flex items-center space-x-3"
			>
				<span class="text-lg">⚠️</span>
				<div>
					<strong>Island Overlap Detected:</strong>
					{#each editor.localOverlaps as overlap, i (i)}
						<span>
							"{overlap.islandA.name}" and "{overlap.islandB.name}" are {Math.round(
								overlap.distance
							)} units apart (need at least {overlap.requiredDistance}).
						</span>
					{/each}
				</div>
			</div>
		{/if}

		{#if editor.serverValidation}
			<div
				class={`px-4 py-3 rounded-lg text-sm border ${editor.serverValidation.valid ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300' : 'bg-rose-950/60 border-rose-800 text-rose-300'}`}
			>
				<strong>
					{editor.serverValidation.valid
						? '✓ Server Validation Passed'
						: '✕ Server Validation Errors'}:
				</strong>
				{#if editor.serverValidation.errors.length > 0}
					<ul class="list-disc list-inside mt-1 text-xs space-y-0.5">
						{#each editor.serverValidation.errors as err, i (i)}
							<li>{err}</li>
						{/each}
					</ul>
				{/if}
			</div>
		{/if}

		<!-- Interactive 2D Map Canvas -->
		<section class="space-y-2">
			<div class="flex items-center justify-between">
				<h2 class="text-sm font-semibold tracking-wide text-slate-300 uppercase">
					Interactive World Map
				</h2>
				<span class="text-xs text-slate-400">
					Click or drag any island or sandbar directly on the canvas
				</span>
			</div>
			<MapCanvas
				bind:session={editor.session}
				selectedId={editor.selectedId}
				selectedType={editor.selectedType}
				onSelect={(type, id) => editor.selectEntity(type, id)}
			/>
		</section>

		<!-- Editor Panels Grid -->
		<div class="grid grid-cols-1 md:grid-cols-3 gap-6">
			<!-- Column 1: World & Commodities -->
			<div class="space-y-6">
				<!-- World Settings -->
				<div class="bg-slate-950/50 border border-slate-800 rounded-lg p-4 space-y-3">
					<h3 class="text-xs font-bold uppercase tracking-wider text-slate-400">World & Banking</h3>
					<div class="grid grid-cols-2 gap-3 text-xs">
						<div>
							<label class="block text-slate-400 mb-1" for="world-size">World Size</label>
							<input
								id="world-size"
								type="number"
								class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
								bind:value={editor.session.worldSize}
							/>
						</div>
						<div>
							<label class="block text-slate-400 mb-1" for="bank-cap">Bank Cap (Gold)</label>
							<input
								id="bank-cap"
								type="number"
								class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
								bind:value={editor.session.bankCap}
							/>
						</div>
					</div>
				</div>

				<!-- Floor Prices Preview -->
				<div class="bg-slate-950/50 border border-slate-800 rounded-lg p-4 space-y-3">
					<div class="flex items-center justify-between">
						<h3 class="text-xs font-bold uppercase tracking-wider text-slate-400">
							Commodity Floor Prices
						</h3>
						<span class="text-[10px] text-amber-400 font-semibold">
							(80% Sinking Conversion Baseline)
						</span>
					</div>
					<div class="divide-y divide-slate-800 text-xs">
						{#each editor.session.commodities as commodity (commodity.id)}
							<div class="py-2 flex items-center justify-between">
								<span class="font-medium text-slate-200">{commodity.name}</span>
								<div class="space-x-3 text-right">
									<span class="text-slate-400">
										Floor: <strong class="text-amber-400"
											>{editor.floorPrices[commodity.id] ?? 'N/A'}g</strong
										>
									</span>
									<span class="text-slate-500">
										80% drop: <strong class="text-emerald-400">
											{editor.floorPrices[commodity.id]
												? Math.floor(editor.floorPrices[commodity.id] * 0.8)
												: 'N/A'}g
										</strong>
									</span>
								</div>
							</div>
						{/each}
					</div>
				</div>
			</div>

			<!-- Column 2: Islands & Sandbars List -->
			<div class="space-y-4 bg-slate-950/50 border border-slate-800 rounded-lg p-4">
				<div class="flex items-center justify-between">
					<h3 class="text-xs font-bold uppercase tracking-wider text-slate-400">
						Islands ({editor.session.islands.length})
					</h3>
					<div class="space-x-2">
						<button
							type="button"
							class="px-2 py-1 text-xs bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded text-slate-200 cursor-pointer"
							onclick={() => editor.addIsland()}
						>
							+ Island
						</button>
						<button
							type="button"
							class="px-2 py-1 text-xs bg-teal-900/60 hover:bg-teal-800 border border-teal-700 rounded text-teal-200 cursor-pointer"
							onclick={() => editor.addSandbar()}
						>
							+ Sandbar
						</button>
					</div>
				</div>

				<div class="space-y-2 max-h-[360px] overflow-y-auto pr-1">
					{#each editor.session.islands as island (island.id)}
						<!-- svelte-ignore a11y_click_events_have_key_events -->
						<!-- svelte-ignore a11y_no_static_element_interactions -->
						<div
							class={`p-3 rounded border text-xs cursor-pointer flex items-center justify-between transition-colors ${editor.selectedType === 'island' && editor.selectedId === island.id ? 'bg-amber-950/40 border-amber-500 text-white' : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'}`}
							onclick={() => editor.selectEntity('island', island.id)}
						>
							<div>
								<div class="font-bold text-amber-400">{island.name}</div>
								<div class="text-[10px] text-slate-400">
									Pos: ({island.x}, {island.z}) | R: {island.radius} | Dock: {island.dockRadius}
								</div>
							</div>
							{#if editor.session.islands.length > 2}
								<button
									type="button"
									class="text-rose-400 hover:text-rose-300 px-2 py-1 cursor-pointer"
									onclick={(e) => {
										e.stopPropagation();
										editor.removeIsland(island.id);
									}}
								>
									✕
								</button>
							{/if}
						</div>
					{/each}
				</div>
			</div>

			<!-- Column 3: Selected Entity Inspector -->
			<EditorInspector {editor} />
		</div>
	</main>
</div>
