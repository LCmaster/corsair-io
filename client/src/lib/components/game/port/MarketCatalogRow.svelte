<script lang="ts">
	import { getCommodityMeta } from '$lib/game/port_constants';
	import type { MsgPortMarket } from '$lib/network/decoders';

	interface Props {
		item: MsgPortMarket['catalog'][number];
		owned: number;
		freeSlots: number;
		gold: number;
		onBuy: (id: number, qty: number) => void;
		onSell: (id: number, qty: number) => void;
	}

	let { item, owned, freeSlots, gold, onBuy, onSell }: Props = $props();

	let meta = $derived(getCommodityMeta(item.commodityId));
	let maxCanBuy = $derived(Math.min(freeSlots, Math.floor(gold / item.buyPrice)));
</script>

<tr class="hover:bg-amber-200/40 transition-colors">
	<!-- Good Name & Icon -->
	<td class="py-2 px-2 font-sans font-bold flex items-center space-x-2 text-stone-900">
		<span class="text-base">{meta.icon}</span>
		<span>{meta.name}</span>
	</td>

	<!-- Single Price Column -->
	<td class="py-2 px-3 text-right font-mono font-bold text-amber-950">
		{item.buyPrice}g
	</td>

	<!-- In Hold -->
	<td class="py-2 px-2 text-center font-mono">
		<span
			class="px-2 py-0.5 rounded font-bold {owned > 0
				? 'bg-amber-300/80 text-amber-950'
				: 'text-stone-400'}"
		>
			{owned}
		</span>
	</td>

	<!-- Actions -->
	<td class="py-2 px-2 text-right space-x-1">
		<!-- Buy 1 -->
		<button
			type="button"
			disabled={freeSlots <= 0 || gold < item.buyPrice}
			onclick={() => onBuy(item.commodityId, 1)}
			class="px-2 py-1 bg-amber-800 hover:bg-amber-700 disabled:opacity-30 disabled:cursor-not-allowed text-amber-100 rounded text-[11px] font-sans font-bold transition-all shadow-sm cursor-pointer"
		>
			Buy 1
		</button>

		<!-- Buy Max -->
		<button
			type="button"
			disabled={maxCanBuy <= 0}
			onclick={() => onBuy(item.commodityId, maxCanBuy)}
			class="px-2 py-1 bg-amber-900 hover:bg-amber-800 disabled:opacity-30 disabled:cursor-not-allowed text-amber-200 rounded text-[11px] font-mono font-bold transition-all shadow-sm cursor-pointer"
		>
			Buy Max ({maxCanBuy})
		</button>

		<!-- Sell 1 -->
		<button
			type="button"
			disabled={owned <= 0}
			onclick={() => onSell(item.commodityId, 1)}
			class="px-2 py-1 bg-emerald-800 hover:bg-emerald-700 disabled:opacity-30 disabled:cursor-not-allowed text-emerald-100 rounded text-[11px] font-sans font-bold transition-all shadow-sm cursor-pointer"
		>
			Sell 1
		</button>

		<!-- Sell All -->
		<button
			type="button"
			disabled={owned <= 0}
			onclick={() => onSell(item.commodityId, owned)}
			class="px-2 py-1 bg-emerald-900 hover:bg-emerald-800 disabled:opacity-30 disabled:cursor-not-allowed text-emerald-200 rounded text-[11px] font-mono font-bold transition-all shadow-sm cursor-pointer"
		>
			Sell All
		</button>
	</td>
</tr>
