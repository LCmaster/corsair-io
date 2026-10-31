<script lang="ts">
	import { getCommodityMeta } from '$lib/game/port_constants';
	import type { MsgPortMarket } from '$lib/network/decoders';

	interface Props {
		item: MsgPortMarket['cargo'][number];
		catalogItem?: MsgPortMarket['catalog'][number];
		onSell: (id: number, qty: number) => void;
	}

	let { item, catalogItem, onSell }: Props = $props();

	let meta = $derived(getCommodityMeta(item.commodityId));
	let sellPrice = $derived(catalogItem ? catalogItem.sellPrice : meta.basePrice);
	let isUnlisted = $derived(!catalogItem);
</script>

<div
	class="flex items-center justify-between p-2 rounded {isUnlisted
		? 'bg-stone-200/70 border-stone-400/40'
		: 'bg-amber-200/50 border-amber-900/20'} border text-xs"
>
	<div class="flex items-center space-x-2">
		<span class="text-base">{meta.icon}</span>
		<div>
			<span class="font-sans font-bold text-amber-950 block">{meta.name}</span>
			{#if isUnlisted}
				<span class="text-[9px] font-mono text-stone-500 uppercase tracking-tight block">
					Unlisted (Base Price)
				</span>
			{/if}
		</div>
	</div>
	<div class="flex items-center space-x-2">
		<span class="font-mono font-bold text-stone-800">{item.quantity} crates</span>
		{#if isUnlisted}
			<button
				type="button"
				onclick={() => onSell(item.commodityId, item.quantity)}
				class="px-2 py-0.5 bg-stone-700 hover:bg-stone-600 text-stone-100 rounded text-[10px] font-sans font-bold shadow-sm cursor-pointer"
			>
				Dump for {item.quantity * sellPrice}g
			</button>
		{:else}
			<button
				type="button"
				onclick={() => onSell(item.commodityId, item.quantity)}
				class="px-2 py-0.5 bg-emerald-800 hover:bg-emerald-700 text-emerald-100 rounded text-[10px] font-sans font-bold shadow-sm cursor-pointer"
			>
				Sell ({item.quantity * sellPrice}g)
			</button>
		{/if}
	</div>
</div>
