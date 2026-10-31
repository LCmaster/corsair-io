<script lang="ts">
	import type { EditorSession } from '$lib/editor/EditorSession.svelte';

	interface Props {
		editor: EditorSession;
	}

	let { editor }: Props = $props();
</script>

<div class="space-y-4 bg-slate-950/50 border border-slate-800 rounded-lg p-4">
	<h3 class="text-xs font-bold uppercase tracking-wider text-slate-400">
		{editor.selectedIsland
			? `Island Inspector: ${editor.selectedIsland.name}`
			: editor.selectedSandbar
				? `Sandbar #${editor.selectedSandbar.id}`
				: 'Select an Entity'}
	</h3>

	{#if editor.selectedIsland}
		<div class="space-y-3 text-xs">
			<div>
				<label class="block text-slate-400 mb-1" for="island-name">Island Name</label>
				<input
					id="island-name"
					type="text"
					class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
					bind:value={editor.selectedIsland.name}
				/>
			</div>

			<div class="grid grid-cols-2 gap-3">
				<div>
					<label class="block text-slate-400 mb-1" for="island-x">X Coordinate</label>
					<input
						id="island-x"
						type="number"
						class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
						bind:value={editor.selectedIsland.x}
					/>
				</div>
				<div>
					<label class="block text-slate-400 mb-1" for="island-z">Z Coordinate</label>
					<input
						id="island-z"
						type="number"
						class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
						bind:value={editor.selectedIsland.z}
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
						bind:value={editor.selectedIsland.radius}
					/>
				</div>
				<div>
					<label class="block text-slate-400 mb-1" for="island-dock-radius">Dock Radius</label>
					<input
						id="island-dock-radius"
						type="number"
						class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
						bind:value={editor.selectedIsland.dockRadius}
					/>
				</div>
			</div>

			<div class="pt-2 border-t border-slate-800 space-y-2">
				<span class="block font-semibold text-slate-300">Catalog Prices:</span>
				{#each editor.session.commodities as commodity (commodity.id)}
					<div class="flex items-center justify-between">
						<label class="flex items-center space-x-2">
							<input
								type="checkbox"
								checked={editor.selectedIsland.catalog.includes(commodity.id)}
								onchange={(e) => {
									const checked = (e.target as HTMLInputElement).checked;
									if (checked) {
										if (!editor.selectedIsland!.catalog.includes(commodity.id)) {
											editor.selectedIsland!.catalog.push(commodity.id);
											editor.selectedIsland!.prices[commodity.id] = commodity.defaultPrice;
										}
									} else {
										editor.selectedIsland!.catalog = editor.selectedIsland!.catalog.filter(
											(id) => id !== commodity.id
										);
									}
								}}
							/>
							<span>{commodity.name}</span>
						</label>
						{#if editor.selectedIsland.catalog.includes(commodity.id)}
							<div class="flex items-center space-x-1">
								<input
									type="number"
									class="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-right text-amber-400"
									bind:value={editor.selectedIsland.prices[commodity.id]}
								/>
								<span class="text-slate-500">g</span>
							</div>
						{/if}
					</div>
				{/each}
			</div>
		</div>
	{:else if editor.selectedSandbar}
		<div class="space-y-3 text-xs">
			<div class="grid grid-cols-2 gap-3">
				<div>
					<label class="block text-slate-400 mb-1" for="sandbar-x">X Coordinate</label>
					<input
						id="sandbar-x"
						type="number"
						class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
						bind:value={editor.selectedSandbar.x}
					/>
				</div>
				<div>
					<label class="block text-slate-400 mb-1" for="sandbar-z">Z Coordinate</label>
					<input
						id="sandbar-z"
						type="number"
						class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
						bind:value={editor.selectedSandbar.z}
					/>
				</div>
			</div>
			<div>
				<label class="block text-slate-400 mb-1" for="sandbar-radius">Radius</label>
				<input
					id="sandbar-radius"
					type="number"
					class="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
					bind:value={editor.selectedSandbar.radius}
				/>
			</div>
			<button
				type="button"
				class="w-full py-1.5 text-xs text-rose-400 hover:text-rose-300 border border-rose-900 hover:bg-rose-950/40 rounded cursor-pointer"
				onclick={() => editor.removeSandbar(editor.selectedSandbar!.id)}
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
