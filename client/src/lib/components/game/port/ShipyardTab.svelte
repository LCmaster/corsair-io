<script lang="ts">
	import { SHIP_VARIANTS, UPGRADE_TRACKS } from '$lib/game/port_constants';
	import type { MsgPortMarket } from '$lib/network/decoders';
	import { PortActionType } from '$lib/network/messages';
	import PortStatRow from '$lib/components/ui/PortStatRow.svelte';
	import VesselCard from './VesselCard.svelte';

	interface Props {
		market: MsgPortMarket;
		gold: number;
		wood: number;
		hp: number;
		maxHp: number;
		onAction: (actionType: number, itemId: number, qty: number) => void;
	}

	let { market, gold, wood, hp, maxHp, onAction }: Props = $props();

	// Selected vessel in showroom
	let selectedVariantId = $state<number | null>(null);
	let currentVariantId = $derived(selectedVariantId ?? market.variantId);

	// Missing HP calculations
	let missingHp = $derived(Math.max(0, maxHp - hp));
	let neededWood = $derived(Math.ceil(missingHp / 10));
	let woodCanRepairUnits = $derived(Math.min(neededWood, wood));
	let neededGoldUnits = $derived(Math.ceil(missingHp / 10));
	let goldCostForFullRepair = $derived(neededGoldUnits * 5);
	let goldCanAffordUnits = $derived(Math.min(neededGoldUnits, Math.floor(gold / 5)));

	// Upgrades total cost calculation for trade-in rebate
	let currentVariant = $derived(
		SHIP_VARIANTS.find((v) => v.id === market.variantId) ?? SHIP_VARIANTS[0]
	);

	let currentUpgradesValue = $derived.by(() => {
		let total = 0;
		const tiers = [market.hullTier, market.riggingTier, market.cannonTier];
		for (let track = 0; track < 3; track++) {
			const t = tiers[track];
			const trackMeta = UPGRADE_TRACKS[track];
			for (let i = 1; i <= t; i++) {
				const tierMeta = trackMeta.tiers.find((tm) => tm.tier === i);
				if (tierMeta) total += tierMeta.cost;
			}
		}
		return total;
	});

	let tradeInCredit = $derived(Math.floor((currentVariant.baseCost + currentUpgradesValue) * 0.6));

	let selectedVariant = $derived(
		SHIP_VARIANTS.find((v) => v.id === currentVariantId) ?? currentVariant
	);

	let netShipCost = $derived(Math.max(0, selectedVariant.baseCost - tradeInCredit));
	let cargoOverCapacity = $derived(market.cargoSlotsUsed > selectedVariant.cargoHold);

	function repairWithWood() {
		if (woodCanRepairUnits > 0) {
			onAction(PortActionType.RepairWood, 0, woodCanRepairUnits);
		}
	}

	function repairWithGold() {
		if (goldCanAffordUnits > 0) {
			onAction(PortActionType.RepairGold, 0, goldCanAffordUnits * 5);
		}
	}

	function upgradeTrack(track: number) {
		onAction(PortActionType.UpgradeShip, track, 0);
	}

	function buySelectedShip() {
		if (!cargoOverCapacity && gold >= netShipCost && currentVariantId !== market.variantId) {
			onAction(PortActionType.BuyShip, currentVariantId, 0);
		}
	}
</script>

<div class="space-y-6 text-stone-900">
	<!-- 1. Drydock Repair Station -->
	<div class="bg-amber-100/70 border-2 border-amber-900/40 rounded-xl p-4 shadow-inner">
		<div class="flex items-center justify-between mb-3 border-b border-amber-900/20 pb-2">
			<div class="flex items-center space-x-2">
				<span class="text-xl">🛠️</span>
				<h3 class="font-nautical font-black text-amber-950 text-base tracking-wide uppercase">
					Drydock Hull Repair
				</h3>
			</div>
			<div class="text-xs font-serif italic text-amber-900/80">
				{missingHp === 0 ? 'Hull is at pristine seaworthiness' : `${missingHp} HP battle damage`}
			</div>
		</div>

		<div class="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
			<!-- HP Gauge -->
			<div>
				<PortStatRow
					label="Hull Integrity"
					value="{hp} / {maxHp} HP"
					progress={hp / maxHp}
					progressColor={hp / maxHp > 0.6
						? 'bg-emerald-600'
						: hp / maxHp > 0.3
							? 'bg-amber-600'
							: 'bg-rose-600'}
				/>
			</div>

			<!-- Wood Repair -->
			<div class="flex flex-col space-y-1">
				<button
					type="button"
					disabled={missingHp === 0 || wood === 0}
					onclick={repairWithWood}
					class="px-3 py-2 bg-gradient-to-b from-amber-700 to-amber-900 hover:from-amber-600 hover:to-amber-800 disabled:opacity-40 disabled:cursor-not-allowed text-amber-100 rounded-lg border border-amber-600 shadow text-xs font-bold font-nautical flex items-center justify-between transition-all"
				>
					<span>🪵 Wood Planks (10 HP / ea)</span>
					<span class="font-mono bg-black/40 px-1.5 py-0.5 rounded text-[11px] text-amber-300">
						Cost: {neededWood} (Own: {wood})
					</span>
				</button>
			</div>

			<!-- Gold Repair -->
			<div class="flex flex-col space-y-1">
				<button
					type="button"
					disabled={missingHp === 0 || gold < 5}
					onclick={repairWithGold}
					class="px-3 py-2 bg-gradient-to-b from-yellow-600 to-amber-800 hover:from-yellow-500 hover:to-amber-700 disabled:opacity-40 disabled:cursor-not-allowed text-yellow-100 rounded-lg border border-yellow-500 shadow text-xs font-bold font-nautical flex items-center justify-between transition-all"
				>
					<span>🪙 Shipwright Gold (10 HP / 5g)</span>
					<span class="font-mono bg-black/40 px-1.5 py-0.5 rounded text-[11px] text-yellow-300">
						Cost: {goldCostForFullRepair}g
					</span>
				</button>
			</div>
		</div>
	</div>

	<!-- 2. Ship Showroom (Carousel / Selector) -->
	<div class="bg-amber-100/70 border-2 border-amber-900/40 rounded-xl p-4 shadow-inner">
		<div class="flex items-center justify-between mb-3 border-b border-amber-900/20 pb-2">
			<div class="flex items-center space-x-2">
				<span class="text-xl">⛵</span>
				<h3 class="font-nautical font-black text-amber-950 text-base tracking-wide uppercase">
					Vessel Showroom & 60% Trade-In
				</h3>
			</div>
			<div
				class="text-xs font-mono font-bold text-emerald-800 bg-emerald-100/80 px-2.5 py-0.5 rounded-full border border-emerald-600/40"
			>
				Trade-In Value: {tradeInCredit} Gold (60% of hull + upgrades)
			</div>
		</div>

		<!-- Vessel Showroom Grid: Vertical Cards on Left, Inspector on Right -->
		<div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
			<!-- Left: Vertical Vessel List Cards -->
			<div class="lg:col-span-5 space-y-2 max-h-[460px] overflow-y-auto pr-1">
				{#each SHIP_VARIANTS as variant (variant.id)}
					<VesselCard
						{variant}
						isSelected={currentVariantId === variant.id}
						isCurrentShip={variant.id === market.variantId}
						netCost={Math.max(0, variant.baseCost - tradeInCredit)}
						onSelect={() => (selectedVariantId = variant.id)}
					/>
				{/each}
			</div>

			<!-- Right: Selected Vessel Specs & Commissioning Station -->
			<div
				class="lg:col-span-7 bg-amber-50/90 rounded-xl p-5 border border-amber-900/30 flex flex-col justify-between space-y-4"
			>
				<div>
					<div class="flex items-baseline justify-between border-b border-amber-900/20 pb-2">
						<div>
							<h4 class="font-nautical font-black text-amber-950 text-xl">
								{selectedVariant.name}
							</h4>
							<span class="text-xs font-serif italic text-amber-800">{selectedVariant.tier}</span>
						</div>
						<div class="text-right">
							<span class="text-[10px] text-stone-500 uppercase tracking-wider block"
								>Base Cost</span
							>
							<span class="font-mono font-black text-amber-950 text-base"
								>{selectedVariant.baseCost} Gold</span
							>
						</div>
					</div>

					<p class="text-xs text-stone-700 font-serif mt-2.5 leading-relaxed">
						{selectedVariant.description}
					</p>

					<!-- Stat Bars -->
					<div class="grid grid-cols-2 gap-2.5 mt-4 font-mono text-xs">
						<div class="bg-amber-100/80 p-2.5 rounded-lg border border-amber-900/20">
							<span class="text-stone-600 block text-[10px] uppercase font-bold">Max Health</span>
							<span class="font-black text-amber-950 text-sm">{selectedVariant.baseHP} HP</span>
						</div>
						<div class="bg-amber-100/80 p-2.5 rounded-lg border border-amber-900/20">
							<span class="text-stone-600 block text-[10px] uppercase font-bold">Top Speed</span>
							<span class="font-black text-amber-950 text-sm"
								>{selectedVariant.maxSpeed.toFixed(1)} knots</span
							>
						</div>
						<div class="bg-amber-100/80 p-2.5 rounded-lg border border-amber-900/20">
							<span class="text-stone-600 block text-[10px] uppercase font-bold">Cargo Hold</span>
							<span class="font-black text-amber-950 text-sm"
								>{selectedVariant.cargoHold} Slots</span
							>
						</div>
						<div class="bg-amber-100/80 p-2.5 rounded-lg border border-amber-900/20">
							<span class="text-stone-600 block text-[10px] uppercase font-bold">Broadside</span>
							<span class="font-black text-amber-950 text-sm"
								>{selectedVariant.cannons} Cannons</span
							>
						</div>
					</div>
				</div>

				<!-- Price & Commission Action -->
				<div class="bg-amber-200/50 p-4 rounded-lg border border-amber-900/20 space-y-2">
					<div class="space-y-1.5 text-xs font-mono">
						<div class="flex justify-between">
							<span class="text-stone-600">Base Commission:</span>
							<span class="font-bold">{selectedVariant.baseCost} Gold</span>
						</div>
						<div class="flex justify-between text-emerald-800">
							<span>Less 60% Trade-In:</span>
							<span class="font-bold">-{tradeInCredit} Gold</span>
						</div>
						<div
							class="border-t border-amber-900/20 pt-1 flex justify-between text-sm font-black text-amber-950"
						>
							<span>Net Due:</span>
							<span>{netShipCost} Gold</span>
						</div>
					</div>

					{#if cargoOverCapacity}
						<div
							class="p-2 bg-rose-100 border border-rose-400 rounded text-rose-800 text-[11px] font-serif leading-tight"
						>
							⚠️ Your current cargo ({market.cargoSlotsUsed} slots) exceeds this vessel's hold ({selectedVariant.cargoHold}
							slots). Jettison or sell goods first.
						</div>
					{/if}

					<button
						type="button"
						disabled={currentVariantId === market.variantId ||
							cargoOverCapacity ||
							gold < netShipCost}
						onclick={buySelectedShip}
						class="w-full py-2.5 bg-gradient-to-b from-amber-600 to-amber-800 hover:from-amber-500 hover:to-amber-700 disabled:opacity-40 disabled:cursor-not-allowed text-amber-100 font-nautical font-black text-sm rounded-lg border border-amber-400/80 shadow-md transition-all active:scale-95 cursor-pointer"
					>
						{currentVariantId === market.variantId
							? 'Currently Commanded Flagship'
							: gold < netShipCost
								? `Insufficient Gold (${netShipCost - gold}g needed)`
								: `Commission Vessel for ${netShipCost} Gold`}
					</button>
				</div>
			</div>
		</div>
	</div>

	<!-- 3. Vessel Upgrades Station -->
	<div class="bg-amber-100/70 border-2 border-amber-900/40 rounded-xl p-4 shadow-inner">
		<div class="flex items-center space-x-2 mb-3 border-b border-amber-900/20 pb-2">
			<span class="text-xl">⚙️</span>
			<h3 class="font-nautical font-black text-amber-950 text-base tracking-wide uppercase">
				Master Shipwright Upgrades
			</h3>
		</div>

		<div class="grid grid-cols-1 md:grid-cols-3 gap-4">
			{#each UPGRADE_TRACKS as track (track.track)}
				{@const currentTier =
					track.track === 0
						? market.hullTier
						: track.track === 1
							? market.riggingTier
							: market.cannonTier}
				{@const nextTierMeta = track.tiers.find((tm) => tm.tier === currentTier + 1)}

				<div
					class="bg-amber-50/90 rounded-lg p-3 border border-amber-900/30 flex flex-col justify-between"
				>
					<div>
						<div class="flex items-center space-x-2">
							<span class="text-lg">{track.icon}</span>
							<h4 class="font-nautical font-bold text-amber-950 text-sm">{track.name}</h4>
						</div>

						<div class="mt-2 flex space-x-1">
							{#each [1, 2, 3] as t (t)}
								<div
									class="flex-1 h-2 rounded-full border border-amber-900/40 {t <= currentTier
										? 'bg-amber-600'
										: 'bg-stone-300'}"
								></div>
							{/each}
						</div>

						<div class="mt-3 text-xs">
							{#if nextTierMeta}
								<div class="font-bold text-amber-900">{nextTierMeta.name}</div>
								<div class="text-emerald-700 font-mono text-[11px] font-semibold">
									Bonus: {nextTierMeta.bonus}
								</div>
								<div class="text-stone-600 font-mono text-[11px] mt-1">
									Cost: {nextTierMeta.cost} Gold
								</div>
							{:else}
								<div class="font-bold text-amber-900">Master Crafted</div>
								<div class="text-emerald-700 font-mono text-[11px]">Maximum tier attained</div>
							{/if}
						</div>
					</div>

					<button
						type="button"
						disabled={!nextTierMeta || gold < (nextTierMeta?.cost ?? 999999)}
						onclick={() => upgradeTrack(track.track)}
						class="mt-3 w-full py-1.5 bg-gradient-to-b from-amber-700 to-amber-900 hover:from-amber-600 hover:to-amber-800 disabled:opacity-40 disabled:cursor-not-allowed text-amber-100 font-nautical font-bold text-xs rounded border border-amber-600 shadow transition-all"
					>
						{nextTierMeta ? `Install (${nextTierMeta.cost}g)` : 'Max Tier'}
					</button>
				</div>
			{/each}
		</div>
	</div>
</div>
