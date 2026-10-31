<script lang="ts">
	import { getCommodityMeta } from '$lib/game/port_constants';
	import type { MsgPortMarket } from '$lib/network/decoders';
	import { PortActionType } from '$lib/network/messages';

	interface Props {
		market: MsgPortMarket;
		gold: number;
		wood: number;
		onAction: (actionType: number, itemId: number, qty: number) => void;
	}

	let { market, gold, wood, onAction }: Props = $props();

	// Calculate free slots in hold
	let freeSlots = $derived(Math.max(0, market.maxCargoSlots - market.cargoSlotsUsed));

	// Cargo inventory map by commodityId for fast lookup
	let cargoMap = $derived.by(() => {
		const map = new Map<number, number>();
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

	function buyWood(qty: number) {
		// Buying wood via WoodPlankBuyPrice
		if (gold >= qty * market.woodBuyPrice) {
			// Note: PortActionRepairWood or dedicated wood purchase
			// Handled via BuyCommodity with id 255 or action
			onAction(PortActionType.BuyCommodity, 255, qty);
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
						<tr class="border-b border-amber-900/30 font-nautical text-amber-950 text-[11px] uppercase tracking-wider">
							<th class="py-2 px-2">Good</th>
							<th class="py-2 px-3 text-right">Price</th>
							<th class="py-2 px-2 text-center">In Hold</th>
							<th class="py-2 px-2 text-right">Actions</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-amber-900/15 font-serif">
						{#each market.catalog as item}
							{@const meta = getCommodityMeta(item.commodityId)}
							{@const owned = cargoMap.get(item.commodityId) ?? 0}
							{@const maxCanBuy = Math.min(freeSlots, Math.floor(gold / item.buyPrice))}

							<tr class="hover:bg-amber-200/40 transition-colors">
								<!-- Good Name & Icon -->
								<td class="py-2 px-2 font-sans font-bold flex items-center space-x-2 text-stone-900">
									<span class="text-base">{meta.icon}</span>
									<span>{meta.name}</span>
								</td>

								<!-- Single Price Column (for both buying and selling) -->
								<td class="py-2 px-3 text-right font-mono font-bold text-amber-950">
									{item.buyPrice}g
								</td>

								<!-- In Hold -->
								<td class="py-2 px-2 text-center font-mono">
									<span class="px-2 py-0.5 rounded font-bold {owned > 0 ? 'bg-amber-300/80 text-amber-950' : 'text-stone-400'}">
										{owned}
									</span>
								</td>

								<!-- Actions -->
								<td class="py-2 px-2 text-right space-x-1">
									<!-- Buy 1 -->
									<button
										type="button"
										disabled={freeSlots <= 0 || gold < item.buyPrice}
										onclick={() => buyCommodity(item.commodityId, 1)}
										class="px-2 py-1 bg-amber-800 hover:bg-amber-700 disabled:opacity-30 disabled:cursor-not-allowed text-amber-100 rounded text-[11px] font-sans font-bold transition-all shadow-sm"
									>
										Buy 1
									</button>

									<!-- Buy Max -->
									<button
										type="button"
										disabled={maxCanBuy <= 0}
										onclick={() => buyCommodity(item.commodityId, maxCanBuy)}
										class="px-2 py-1 bg-amber-900 hover:bg-amber-800 disabled:opacity-30 disabled:cursor-not-allowed text-amber-200 rounded text-[11px] font-mono font-bold transition-all shadow-sm"
									>
										Buy Max ({maxCanBuy})
									</button>

									<!-- Sell 1 -->
									<button
										type="button"
										disabled={owned <= 0}
										onclick={() => sellCommodity(item.commodityId, 1)}
										class="px-2 py-1 bg-emerald-800 hover:bg-emerald-700 disabled:opacity-30 disabled:cursor-not-allowed text-emerald-100 rounded text-[11px] font-sans font-bold transition-all shadow-sm"
									>
										Sell 1
									</button>

									<!-- Sell All -->
									<button
										type="button"
										disabled={owned <= 0}
										onclick={() => sellCommodity(item.commodityId, owned)}
										class="px-2 py-1 bg-emerald-900 hover:bg-emerald-800 disabled:opacity-30 disabled:cursor-not-allowed text-emerald-200 rounded text-[11px] font-mono font-bold transition-all shadow-sm"
									>
										Sell All
									</button>
								</td>
							</tr>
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

			<!-- Meter -->
			<div class="space-y-1.5 mb-4">
				<div class="flex justify-between text-xs font-bold text-amber-950 font-mono">
					<span>Capacity Utilization</span>
					<span>{market.cargoSlotsUsed} / {market.maxCargoSlots} Slots</span>
				</div>
				<div class="w-full bg-stone-300 h-3 rounded-full overflow-hidden border border-amber-900/30">
					<div
						class="h-full bg-amber-700 transition-all duration-300"
						style="width: {(market.cargoSlotsUsed / market.maxCargoSlots) * 100}%"
					></div>
				</div>
			</div>

			<!-- Market Value of Hold -->
			<div class="p-3 bg-amber-50/90 rounded-lg border border-amber-900/20 mb-4 flex items-center justify-between">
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
						{#each market.cargo as item}
							{@const meta = getCommodityMeta(item.commodityId)}
							{@const catalogItem = market.catalog.find((c) => c.commodityId === item.commodityId)}
							{@const sellPrice = catalogItem ? catalogItem.sellPrice : meta.basePrice}
							{@const isUnlisted = !catalogItem}

							<div class="flex items-center justify-between p-2 rounded {isUnlisted ? 'bg-stone-200/70 border-stone-400/40' : 'bg-amber-200/50 border-amber-900/20'} border text-xs">
								<div class="flex items-center space-x-2">
									<span class="text-base">{meta.icon}</span>
									<div>
										<span class="font-sans font-bold text-amber-950 block">{meta.name}</span>
										{#if isUnlisted}
											<span class="text-[9px] font-mono text-stone-500 uppercase tracking-tight block">Unlisted (Base Price)</span>
										{/if}
									</div>
								</div>
								<div class="flex items-center space-x-2">
									<span class="font-mono font-bold text-stone-800">{item.quantity} crates</span>
									{#if isUnlisted}
										<button
											type="button"
											onclick={() => sellCommodity(item.commodityId, item.quantity)}
											class="px-2 py-0.5 bg-stone-700 hover:bg-stone-600 text-stone-100 rounded text-[10px] font-sans font-bold shadow-sm"
										>
											Dump for {item.quantity * sellPrice}g
										</button>
									{:else}
										<button
											type="button"
											onclick={() => sellCommodity(item.commodityId, item.quantity)}
											class="px-2 py-0.5 bg-emerald-800 hover:bg-emerald-700 text-emerald-100 rounded text-[10px] font-sans font-bold shadow-sm"
										>
											Sell ({item.quantity * sellPrice}g)
										</button>
									{/if}
								</div>
							</div>
						{/each}
					</div>
				{/if}
			</div>
		</div>
	</div>
</div>

