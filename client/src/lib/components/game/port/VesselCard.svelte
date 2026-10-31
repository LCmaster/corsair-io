<script lang="ts">
	import type { ShipVariantMeta } from '$lib/game/port_constants';

	interface Props {
		variant: ShipVariantMeta;
		isSelected: boolean;
		isCurrentShip: boolean;
		netCost?: number;
		onSelect: () => void;
	}

	let { variant, isSelected, isCurrentShip, netCost, onSelect }: Props = $props();

	// Distinct icon/badge representation per vessel tier
	let shipIcon = $derived.by(() => {
		if (variant.tier.includes('Galleon')) return '🚢';
		if (variant.tier.includes('Brigantine')) return '⛵';
		return '🚤';
	});
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	onclick={onSelect}
	class="w-full p-3 rounded-xl border flex items-center justify-between gap-3 transition-all cursor-pointer select-none {isSelected
		? 'bg-amber-200/90 border-amber-800 shadow-md ring-2 ring-amber-600/40 scale-[1.01]'
		: 'bg-amber-50/70 border-amber-900/20 hover:bg-amber-100/70 hover:border-amber-900/30'}"
>
	<!-- Left: Vessel Visual / Thumbnail -->
	<div
		class="w-12 h-12 rounded-lg bg-gradient-to-b from-amber-100 to-amber-200/80 border border-amber-900/30 shadow-inner flex items-center justify-center shrink-0"
	>
		<span class="text-2xl filter drop-shadow">{shipIcon}</span>
	</div>

	<!-- Center: Name and Status -->
	<div class="flex-1 min-w-0 text-left">
		<div class="flex items-center space-x-2">
			<h4 class="font-nautical font-black text-amber-950 text-sm truncate">
				{variant.name}
			</h4>
			{#if isCurrentShip}
				<span
					class="px-1.5 py-0.5 rounded text-[10px] font-sans font-bold bg-emerald-700 text-emerald-100 shadow-sm"
				>
					Commanded
				</span>
			{/if}
		</div>

		<!-- Status / Sub-details below name -->
		<div class="text-[11px] text-stone-600 font-serif truncate mt-0.5">
			{#if isCurrentShip}
				<span class="text-emerald-800 font-bold">Active Flagship</span>
				<span class="text-stone-400 mx-1">•</span>
				<span>{variant.tier}</span>
			{:else}
				<span>{variant.tier}</span>
				<span class="text-stone-400 mx-1">•</span>
				<span>{variant.baseHP} HP</span>
				<span class="text-stone-400 mx-1">•</span>
				<span>{variant.cannons} Guns</span>
				<span class="text-stone-400 mx-1">•</span>
				<span>{variant.cargoHold} Hold</span>
			{/if}
		</div>
	</div>

	<!-- Right: Price -->
	<div class="text-right shrink-0">
		{#if isCurrentShip}
			<span class="font-mono text-xs font-black text-emerald-800 uppercase tracking-wider">
				Owned
			</span>
		{:else}
			<div class="flex items-center space-x-1 justify-end">
				<span class="text-xs">🪙</span>
				<span class="font-mono font-black text-amber-950 text-sm">
					{variant.baseCost === 0 ? 'Free' : `${variant.baseCost}g`}
				</span>
			</div>
			{#if netCost !== undefined && netCost !== variant.baseCost}
				<div class="text-[10px] font-mono text-emerald-700">
					Net: {netCost}g
				</div>
			{/if}
		{/if}
	</div>
</div>
