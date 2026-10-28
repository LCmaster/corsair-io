<script lang="ts">
	import MapCanvas from '$lib/components/editor/MapCanvas.svelte';
	import {
		DEFAULT_SESSION,
		type SessionConfig,
		type IslandConfig,
		type SandbarConfig
	} from '$lib/editor/types.js';
	import { calculateLocalFloorPrices, checkIslandOverlap } from '$lib/editor/session.js';

	let session: SessionConfig = $state(JSON.parse(JSON.stringify(DEFAULT_SESSION)));
	let selectedId: number | null = $state(1);
	let selectedType = $state<'island' | 'sandbar' | null>('island');
	let copyStatus = $state(false);

	let serverValidation: { valid: boolean; errors: string[] } | null = $state(null);
	let isValidating = $state(false);

	// Derived calculations
	const floorPrices = $derived(calculateLocalFloorPrices(session));
	const localOverlaps = $derived(checkIslandOverlap(session));

	const selectedIsland = $derived(
		selectedType === 'island' ? session.islands.find((i) => i.id === selectedId) : null
	);

	const selectedSandbar = $derived(
		selectedType === 'sandbar' ? session.sandbars.find((s) => s.id === selectedId) : null
	);

	function selectEntity(type: 'island' | 'sandbar', id: number) {
		selectedType = type;
		selectedId = id;
	}

	function addIsland() {
		const nextId = Math.max(0, ...session.islands.map((i) => i.id)) + 1;
		const newIsland: IslandConfig = {
			id: nextId,
			name: `Isle #${nextId}`,
			x: Math.round(session.worldSize / 2 + (Math.random() - 0.5) * 4000),
			z: Math.round(session.worldSize / 2 + (Math.random() - 0.5) * 4000),
			radius: 200,
			dockRadius: 400,
			catalog: [0, 1, 2],
			prices: { 0: 50, 1: 100, 2: 75 }
		};
		session.islands.push(newIsland);
		selectEntity('island', nextId);
	}

	function removeIsland(id: number) {
		session.islands = session.islands.filter((i) => i.id !== id);
		if (selectedType === 'island' && selectedId === id) {
			selectedId = session.islands[0]?.id ?? null;
		}
	}

	function addSandbar() {
		const nextId = Math.max(0, ...session.sandbars.map((s) => s.id)) + 1;
		const newSandbar: SandbarConfig = {
			id: nextId,
			x: Math.round(session.worldSize / 2 + (Math.random() - 0.5) * 3000),
			z: Math.round(session.worldSize / 2 + (Math.random() - 0.5) * 3000),
			radius: 180
		};
		session.sandbars.push(newSandbar);
		selectEntity('sandbar', nextId);
	}

	function removeSandbar(id: number) {
		session.sandbars = session.sandbars.filter((s) => s.id !== id);
		if (selectedType === 'sandbar' && selectedId === id) {
			selectedId = session.sandbars[0]?.id ?? null;
		}
	}

	async function validateWithServer() {
		isValidating = true;
		try {
			const res = await fetch('/api/config/validate', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(session)
			});
			if (res.ok) {
				const data = (await res.json()) as {
					valid: boolean;
					errors?: Array<{ path?: string; message?: string }>;
				};
				serverValidation = {
					valid: data.valid,
					errors: data.errors?.map((e) => `${e.path ?? ''}: ${e.message ?? ''}`) ?? []
				};
			} else {
				serverValidation = {
					valid: false,
					errors: [`Server returned HTTP ${res.status}`]
				};
			}
		} catch (err: unknown) {
			serverValidation = {
				valid: false,
				errors: [
					`Server offline or unreachable: ${err instanceof Error ? err.message : String(err)}`
				]
			};
		} finally {
			isValidating = false;
		}
	}

	function exportJson() {
		const blob = new Blob([JSON.stringify(session, null, 2)], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = 'session.json';
		a.click();
		URL.revokeObjectURL(url);
	}

	function importJson(e: Event) {
		const input = e.target as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;

		const reader = new FileReader();
		reader.onload = (event) => {
			try {
				const parsed = JSON.parse(event.target?.result as string);
				session = parsed;
				selectedId = session.islands[0]?.id ?? null;
				selectedType = 'island';
			} catch {
				alert('Invalid JSON file format');
			}
		};
		reader.readAsText(file);
	}

	function copyLaunchCommand() {
		navigator.clipboard.writeText('.\\dev.ps1 run -config session.json');
		copyStatus = true;
		setTimeout(() => (copyStatus = false), 2000);
	}
</script>

<svelte:head>
	<title>Corsair.io — Session Config Editor</title>
</svelte:head>

<div class="min-h-screen bg-slate-900 text-slate-100 flex flex-col font-sans">
	<!-- Header -->
	<header
		class="border-b border-slate-800 bg-slate-950/80 px-6 py-4 flex items-center justify-between"
	>
		<div class="flex items-center space-x-4">
			<a href="/" class="text-xl font-bold tracking-wider text-amber-400 hover:text-amber-300">
				CORSAIR.IO
			</a>
			<span class="text-slate-600">/</span>
			<span class="text-sm font-medium text-slate-300">Session Config Editor (M0)</span>
		</div>

		<div class="flex items-center space-x-3">
			<button
				type="button"
				class="px-3 py-1.5 text-xs font-semibold rounded bg-indigo-600 hover:bg-indigo-500 text-white shadow"
				onclick={validateWithServer}
				disabled={isValidating}
			>
				{isValidating ? 'Validating...' : 'Validate with Server'}
			</button>

			<button
				type="button"
				class="px-3 py-1.5 text-xs font-semibold rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
				onclick={exportJson}
			>
				Export session.json
			</button>

			<label
				class="px-3 py-1.5 text-xs font-semibold rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
			>
				Import JSON
				<input type="file" accept=".json" class="hidden" onchange={importJson} />
			</label>

			<button
				type="button"
				class="px-3 py-1.5 text-xs font-semibold rounded bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold"
				onclick={copyLaunchCommand}
			>
				{copyStatus ? 'Copied!' : 'Copy Launch Command'}
			</button>
		</div>
	</header>

	<!-- Main Body: Map on Top, Panels Below -->
	<main class="flex-1 p-6 space-y-6 max-w-7xl mx-auto w-full">
		<!-- Overlap Warnings -->
		{#if localOverlaps.length > 0}
			<div
				class="bg-rose-950/60 border border-rose-800 text-rose-300 px-4 py-3 rounded-lg text-sm flex items-center space-x-3"
			>
				<span class="text-lg">⚠️</span>
				<div>
					<strong>Island Overlap Detected:</strong>
					{#each localOverlaps as overlap, i (i)}
						<span>
							"{overlap.islandA.name}" and "{overlap.islandB.name}" are {Math.round(
								overlap.distance
							)} units apart (need at least {overlap.requiredDistance}).
						</span>
					{/each}
				</div>
			</div>
		{/if}

		{#if serverValidation}
			<div
				class={`px-4 py-3 rounded-lg text-sm border ${serverValidation.valid ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300' : 'bg-rose-950/60 border-rose-800 text-rose-300'}`}
			>
				<strong
					>{serverValidation.valid
						? '✓ Server Validation Passed'
						: '✕ Server Validation Errors'}:</strong
				>
				{#if serverValidation.errors.length > 0}
					<ul class="list-disc list-inside mt-1 text-xs space-y-0.5">
						{#each serverValidation.errors as err, i (i)}
							<li>{err}</li>
						{/each}
					</ul>
				{/if}
			</div>
		{/if}

		<!-- Interactive 2D Map -->
		<section class="space-y-2">
			<div class="flex items-center justify-between">
				<h2 class="text-sm font-semibold tracking-wide text-slate-300 uppercase">
					Interactive World Map
				</h2>
				<span class="text-xs text-slate-400"
					>Click or drag any island or sandbar directly on the canvas</span
				>
			</div>
			<MapCanvas bind:session {selectedId} {selectedType} onSelect={selectEntity} />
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
								bind:value={session.worldSize}
							/>
						</div>
						<div>
							<label class="block text-slate-400 mb-1" for="bank-cap">Bank Cap (Gold)</label>
							<input
								id="bank-cap"
								type="number"
								class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
								bind:value={session.bankCap}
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
						<span class="text-[10px] text-amber-400 font-semibold"
							>(80% Sinking Conversion Baseline)</span
						>
					</div>
					<div class="divide-y divide-slate-800 text-xs">
						{#each session.commodities as commodity (commodity.id)}
							<div class="py-2 flex items-center justify-between">
								<span class="font-medium text-slate-200">{commodity.name}</span>
								<div class="space-x-3 text-right">
									<span class="text-slate-400"
										>Floor: <strong class="text-amber-400"
											>{floorPrices[commodity.id] ?? 'N/A'}g</strong
										></span
									>
									<span class="text-slate-500"
										>80% drop: <strong class="text-emerald-400"
											>{floorPrices[commodity.id]
												? Math.floor(floorPrices[commodity.id] * 0.8)
												: 'N/A'}g</strong
										></span
									>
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
						Islands ({session.islands.length})
					</h3>
					<div class="space-x-2">
						<button
							type="button"
							class="px-2 py-1 text-xs bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded text-slate-200"
							onclick={addIsland}
						>
							+ Island
						</button>
						<button
							type="button"
							class="px-2 py-1 text-xs bg-teal-900/60 hover:bg-teal-800 border border-teal-700 rounded text-teal-200"
							onclick={addSandbar}
						>
							+ Sandbar
						</button>
					</div>
				</div>

				<div class="space-y-2 max-h-[360px] overflow-y-auto pr-1">
					{#each session.islands as island (island.id)}
						<!-- svelte-ignore a11y_click_events_have_key_events -->
						<!-- svelte-ignore a11y_no_static_element_interactions -->
						<div
							class={`p-3 rounded border text-xs cursor-pointer flex items-center justify-between transition-colors ${selectedType === 'island' && selectedId === island.id ? 'bg-amber-950/40 border-amber-500 text-white' : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'}`}
							onclick={() => selectEntity('island', island.id)}
						>
							<div>
								<div class="font-bold text-amber-400">{island.name}</div>
								<div class="text-[10px] text-slate-400">
									Pos: ({island.x}, {island.z}) | R: {island.radius} | Dock: {island.dockRadius}
								</div>
							</div>
							{#if session.islands.length > 2}
								<button
									type="button"
									class="text-rose-400 hover:text-rose-300 px-2 py-1"
									onclick={(e) => {
										e.stopPropagation();
										removeIsland(island.id);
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
			<div class="space-y-4 bg-slate-950/50 border border-slate-800 rounded-lg p-4">
				<h3 class="text-xs font-bold uppercase tracking-wider text-slate-400">
					{selectedIsland
						? `Island Inspector: ${selectedIsland.name}`
						: selectedSandbar
							? `Sandbar #${selectedSandbar.id}`
							: 'Select an Entity'}
				</h3>

				{#if selectedIsland}
					<div class="space-y-3 text-xs">
						<div>
							<label class="block text-slate-400 mb-1" for="island-name">Island Name</label>
							<input
								id="island-name"
								type="text"
								class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
								bind:value={selectedIsland.name}
							/>
						</div>

						<div class="grid grid-cols-2 gap-3">
							<div>
								<label class="block text-slate-400 mb-1" for="island-x">X Coordinate</label>
								<input
									id="island-x"
									type="number"
									class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
									bind:value={selectedIsland.x}
								/>
							</div>
							<div>
								<label class="block text-slate-400 mb-1" for="island-z">Z Coordinate</label>
								<input
									id="island-z"
									type="number"
									class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
									bind:value={selectedIsland.z}
								/>
							</div>
						</div>

						<div class="grid grid-cols-2 gap-3">
							<div>
								<label class="block text-slate-400 mb-1" for="island-radius">Land Radius</label>
								<input
									id="island-radius"
									type="number"
									class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
									bind:value={selectedIsland.radius}
								/>
							</div>
							<div>
								<label class="block text-slate-400 mb-1" for="island-dock-radius">Dock Radius</label
								>
								<input
									id="island-dock-radius"
									type="number"
									class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
									bind:value={selectedIsland.dockRadius}
								/>
							</div>
						</div>

						<div class="pt-2 border-t border-slate-800 space-y-2">
							<span class="block font-semibold text-slate-300">Catalog Prices:</span>
							{#each session.commodities as commodity (commodity.id)}
								<div class="flex items-center justify-between">
									<label class="flex items-center space-x-2">
										<input
											type="checkbox"
											checked={selectedIsland.catalog.includes(commodity.id)}
											onchange={(e) => {
												const checked = (e.target as HTMLInputElement).checked;
												if (checked) {
													if (!selectedIsland!.catalog.includes(commodity.id)) {
														selectedIsland!.catalog.push(commodity.id);
														selectedIsland!.prices[commodity.id] = commodity.defaultPrice;
													}
												} else {
													selectedIsland!.catalog = selectedIsland!.catalog.filter(
														(id) => id !== commodity.id
													);
												}
											}}
										/>
										<span>{commodity.name}</span>
									</label>
									{#if selectedIsland.catalog.includes(commodity.id)}
										<div class="flex items-center space-x-1">
											<input
												type="number"
												class="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-right text-amber-400"
												bind:value={selectedIsland.prices[commodity.id]}
											/>
											<span class="text-slate-500">g</span>
										</div>
									{/if}
								</div>
							{/each}
						</div>
					</div>
				{:else if selectedSandbar}
					<div class="space-y-3 text-xs">
						<div class="grid grid-cols-2 gap-3">
							<div>
								<label class="block text-slate-400 mb-1" for="sandbar-x">X Coordinate</label>
								<input
									id="sandbar-x"
									type="number"
									class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
									bind:value={selectedSandbar.x}
								/>
							</div>
							<div>
								<label class="block text-slate-400 mb-1" for="sandbar-z">Z Coordinate</label>
								<input
									id="sandbar-z"
									type="number"
									class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
									bind:value={selectedSandbar.z}
								/>
							</div>
						</div>
						<div>
							<label class="block text-slate-400 mb-1" for="sandbar-radius">Radius</label>
							<input
								id="sandbar-radius"
								type="number"
								class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
								bind:value={selectedSandbar.radius}
							/>
						</div>
						<button
							type="button"
							class="w-full py-1.5 text-xs text-rose-400 hover:text-rose-300 border border-rose-900 hover:bg-rose-950/40 rounded"
							onclick={() => removeSandbar(selectedSandbar!.id)}
						>
							Delete Sandbar
						</button>
					</div>
				{:else}
					<p class="text-xs text-slate-500">
						Click any island or sandbar to inspect its properties and prices.
					</p>
				{/if}
			</div>
		</div>
	</main>
</div>
