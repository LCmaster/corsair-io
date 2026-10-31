<script lang="ts">
	import { SvelteMap } from 'svelte/reactivity';
	import { getCommodityMeta } from '$lib/game/port_constants';
	import type { MsgPortMarket } from '$lib/network/decoders';
	import { PortActionType } from '$lib/network/messages';
	import PortStatRow from '$lib/components/ui/PortStatRow.svelte';
	import MarketCatalogRow from './MarketCatalogRow.svelte';
	import HoldCargoRow from './HoldCargoRow.svelte';

	interface Props {
		market: MsgPortMarket;
		gold: number;
		onAction: (actionType: number, itemId: number, qty: number) => void;
	}

	let { market, gold, onAction }: Props = $props();

	// Calculate free slots in hold
	let freeSlots = $derived(Math.max(0, market.maxCargoSlots - market.cargoSlotsUsed));

	// Cargo inventory map by commodityId for fast lookup
	let cargoMap = $derived.by(() => {
		const map = new SvelteMap<number, number>();
		for (const item of market.cargo) {
			map.set(item.commodityId, item.quantity);
		}
		return map;
	});

	// Total market value of all onboard cargo evaluated at current island sell prices (or base dumping price)
	let totalCargoValue = $derived.by(() => {
		let total = 0;
		for (const item of market.cargo) {
			const catalogItem = market.catalog.find((c) => c.commodityId === item.commodityId);
			const meta = getCommodityMeta(item.commodityId);
			const price = catalogItem ? catalogItem.sellPrice : meta.basePrice;
			total += item.quantity * price;
		}
		return total;
	});

	function buyCommodity(id: number, qty: number) {
		if (qty > 0) {
			onAction(PortActionType.BuyCommodity, id, qty);
		}
	}

	function sellCommodity(id: number, qty: number) {
		if (qty > 0) {
			onAction(PortActionType.SellCommodity, id, qty);
		}
	}
</script>

<div class="grid grid-cols-1 lg:grid-cols-3 gap-6 text-stone-900">
	<!-- Left 2 Cols: Island Trading Ledger -->
	<div class="lg:col-span-2 space-y-4">
		<div class="bg-amber-100/70 border-2 border-amber-900/40 rounded-xl p-4 shadow-inner">
			<div class="flex items-center justify-between mb-3 border-b border-amber-900/20 pb-2">
				<div class="flex items-center space-x-2">
					<span class="text-xl">⚖️</span>
					<div>
						<h3 class="font-nautical font-black text-amber-950 text-base tracking-wide uppercase">
							Island Merchant Catalog
						</h3>
						<span class="text-[10px] text-emerald-800 font-serif italic block">
							0% Transaction Penalty • Full 100% refund if sold back at same port
						</span>
					</div>
				</div>
				<div class="text-xs font-mono font-bold text-amber-900">
					Hold Free: <span class="text-emerald-800">{freeSlots}</span> / {market.maxCargoSlots} Slots
				</div>
			</div>

			<!-- Catalog Table -->
			<div class="overflow-x-auto">
				<table class="w-full text-left border-collapse text-xs">
					<thead>
						<tr
							class="border-b border-amber-900/30 font-nautical text-amber-950 text-[11px] uppercase tracking-wider"
						>
							<th class="py-2 px-2">Good</th>
							<th class="py-2 px-3 text-right">Price</th>
							<th class="py-2 px-2 text-center">In Hold</th>
							<th class="py-2 px-2 text-right">Actions</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-amber-900/15 font-serif">
						{#each market.catalog as item (item.commodityId)}
							<MarketCatalogRow
								{item}
								owned={cargoMap.get(item.commodityId) ?? 0}
								{freeSlots}
								{gold}
								onBuy={buyCommodity}
								onSell={sellCommodity}
							/>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	</div>

	<!-- Right Col: Cargo Hold Visual Side Panel -->
	<div class="space-y-4">
		<div class="bg-amber-100/70 border-2 border-amber-900/40 rounded-xl p-4 shadow-inner">
			<div class="flex items-center space-x-2 mb-3 border-b border-amber-900/20 pb-2">
				<span class="text-xl">📦</span>
				<h3 class="font-nautical font-black text-amber-950 text-base tracking-wide uppercase">
					Vessel Cargo Hold
				</h3>
			</div>

			<!-- Capacity Utilization Meter -->
			<div class="mb-4">
				<PortStatRow
					label="Capacity Utilization"
					value="{market.cargoSlotsUsed} / {market.maxCargoSlots} Slots"
					progress={market.cargoSlotsUsed / market.maxCargoSlots}
				/>
			</div>

			<!-- Market Value of Hold -->
			<div
				class="p-3 bg-amber-50/90 rounded-lg border border-amber-900/20 mb-4 flex items-center justify-between"
			>
				<span class="text-xs font-serif text-stone-700">Hold Liquidation Value:</span>
				<span class="font-mono font-black text-amber-950 text-sm">{totalCargoValue} Gold</span>
			</div>

			<!-- Cargo Grid breakdown -->
			<div class="space-y-2">
				<h4 class="text-xs font-nautical font-bold uppercase text-amber-900">Manifest Contents:</h4>
				{#if market.cargo.length === 0}
					<div class="text-center py-6 text-stone-500 font-serif italic text-xs">
						Your cargo hold is currently empty.
					</div>
				{:else}
					<div class="space-y-1.5 max-h-60 overflow-y-auto pr-1">
						{#each market.cargo as item (item.commodityId)}
							<HoldCargoRow
								{item}
								catalogItem={market.catalog.find((c) => c.commodityId === item.commodityId)}
								onSell={sellCommodity}
							/>
						{/each}
					</div>
				{/if}
			</div>
		</div>
	</div>
</div>
