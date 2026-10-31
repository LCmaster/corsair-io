<script lang="ts">
	import type { ShipVariantMeta } from '$lib/game/port_constants';

	interface Props {
		variant: ShipVariantMeta;
		isCurrentShip: boolean;
		gold: number;
		tradeInCredit: number;
		cargoSlotsUsed: number;
		onBuy: (variantId: number) => void;
	}

	let { variant, isCurrentShip, gold, tradeInCredit, cargoSlotsUsed, onBuy }: Props = $props();

	// Distinct icon per vessel tier
	let shipIcon = $derived.by(() => {
		if (variant.tier.includes('Galleon')) return '🚢';
		if (variant.tier.includes('Brigantine')) return '⛵';
		return '🚤';
	});

	let netCost = $derived(Math.max(0, variant.baseCost - tradeInCredit));
	let cargoOverCapacity = $derived(cargoSlotsUsed > variant.cargoHold);
	let canAfford = $derived(gold >= netCost);
</script>

<div
	class="w-full p-3.5 rounded-xl border flex items-center justify-between gap-4 transition-all {isCurrentShip
		? 'bg-amber-100/90 border-emerald-700/40 shadow-sm ring-1 ring-emerald-600/30'
		: 'bg-amber-50/70 border-amber-900/20 hover:bg-amber-100/60 hover:border-amber-900/30'}"
>
	<!-- Left: Vessel Visual / Thumbnail -->
	<div
		class="w-14 h-14 rounded-lg bg-gradient-to-b from-amber-100 to-amber-200/80 border border-amber-900/30 shadow-inner flex items-center justify-center shrink-0"
	>
		<span class="text-3xl filter drop-shadow">{shipIcon}</span>
	</div>

	<!-- Center: Name, Tier, Specs, and Flavor Description -->
	<div class="flex-1 min-w-0 text-left">
		<div class="flex items-center space-x-2">
			<h4 class="font-nautical font-black text-amber-950 text-base truncate">
				{variant.name}
			</h4>
			<span class="text-xs font-serif italic text-amber-800">
				({variant.tier})
			</span>
			{#if isCurrentShip}
				<span
					class="px-1.5 py-0.5 rounded text-[10px] font-sans font-bold bg-emerald-700 text-emerald-100 shadow-sm"
				>
					Commanded
				</span>
			{/if}
		</div>

		<!-- Specs bar -->
		<div class="flex flex-wrap items-center gap-x-2.5 text-[11px] text-stone-700 font-mono mt-0.5">
			<span>🛡️ {variant.baseHP} HP</span>
			<span class="text-stone-400">•</span>
			<span>⚡ {variant.maxSpeed.toFixed(1)} kts</span>
			<span class="text-stone-400">•</span>
			<span>📦 {variant.cargoHold} Hold</span>
			<span class="text-stone-400">•</span>
			<span>💣 {variant.cannons} Guns</span>
		</div>

		<!-- Flavor description -->
		<div class="text-xs font-serif text-stone-600 mt-1 line-clamp-1">
			{variant.description}
		</div>
	</div>

	<!-- Right: Price and Action Button -->
	<div class="flex items-center space-x-4 shrink-0">
		<div class="text-right">
			<div class="flex items-center space-x-1 justify-end">
				<span class="text-xs">🪙</span>
				<span class="font-mono font-black text-amber-950 text-sm">
					{variant.baseCost === 0 ? 'Free' : `${variant.baseCost}g`}
				</span>
			</div>
			{#if tradeInCredit > 0 && !isCurrentShip && netCost !== variant.baseCost}
				<div class="text-[10px] font-mono text-emerald-700 font-bold">
					Net: {netCost}g
				</div>
			{/if}
		</div>

		{#if isCurrentShip}
			<span
				class="px-3 py-1.5 rounded-lg text-xs font-nautical font-bold bg-emerald-800/15 text-emerald-900 border border-emerald-700/30"
			>
				Active Flagship
			</span>
		{:else if cargoOverCapacity}
			<button
				type="button"
				disabled
				title="Current cargo ({cargoSlotsUsed} slots) exceeds this vessel's hold ({variant.cargoHold} slots)"
				class="px-3 py-1.5 bg-rose-900/30 text-rose-800 border border-rose-500/40 rounded-lg text-xs font-nautical font-bold opacity-70 cursor-not-allowed"
			>
				Hold Full
			</button>
		{:else if !canAfford}
			<button
				type="button"
				disabled
				class="px-3 py-1.5 bg-amber-900/30 text-amber-900 border border-amber-800/40 rounded-lg text-xs font-nautical font-bold opacity-60 cursor-not-allowed"
			>
				Need {netCost - gold}g
			</button>
		{:else}
			<button
				type="button"
				onclick={() => onBuy(variant.id)}
				class="px-4 py-1.5 bg-gradient-to-b from-amber-600 to-amber-800 hover:from-amber-500 hover:to-amber-700 active:scale-95 text-amber-100 rounded-lg border border-amber-400/80 shadow text-xs font-nautical font-black transition-all cursor-pointer"
			>
				Commission
			</button>
		{/if}
	</div>
</div>
