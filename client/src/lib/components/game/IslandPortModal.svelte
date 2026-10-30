<script lang="ts">
	import type { IslandData, MsgPortMarket } from '$lib/network/decoders';
	import ShipyardTab from './port/ShipyardTab.svelte';
	import MarketTab from './port/MarketTab.svelte';
	import BankTab from './port/BankTab.svelte';

	interface Props {
		island: IslandData | null;
		market: MsgPortMarket | null;
		gold: number;
		wood: number;
		hp: number;
		maxHp: number;
		onCastOff: () => void;
		onAction: (actionType: number, itemId: number, qty: number) => void;
	}

	let {
		island,
		market,
		gold,
		wood,
		hp,
		maxHp,
		onCastOff,
		onAction
	}: Props = $props();

	type TabType = 'shipyard' | 'market' | 'bank';
	let activeTab = $state<TabType>('shipyard');

	function handleKeyDown(e: KeyboardEvent) {
		// If focused on an input element, let the user type without triggering hotkeys
		const target = e.target as HTMLElement | null;
		if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
			return;
		}

		if (e.key === 'e' || e.key === 'E' || e.key === 'Escape') {
			e.preventDefault();
			onCastOff();
		}
	}
</script>

<svelte:window onkeydown={handleKeyDown} />

<!-- Modal Backdrop Blur -->
<div class="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 select-none">
	<!-- Parchment & Brass Ledger Frame -->
	<div
		class="relative w-full max-w-5xl max-h-[92vh] flex flex-col rounded-2xl shadow-2xl border-4 border-[#3a200f] bg-[#f9f3e3] text-stone-900 overflow-hidden"
		style="box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.75), inset 0 0 100px rgba(120, 53, 15, 0.1);"
	>
		<!-- Decorative Brass Corner Rivets -->
		<div class="brass-rivet absolute top-2.5 left-2.5 z-20"></div>
		<div class="brass-rivet absolute top-2.5 right-2.5 z-20"></div>
		<div class="brass-rivet absolute bottom-2.5 left-2.5 z-20"></div>
		<div class="brass-rivet absolute bottom-2.5 right-2.5 z-20"></div>

		<!-- 1. Fixed Header: Island Crest, Safe Harbor Badge, Dual Gold & Cast Off Button -->
		<div
			class="bg-gradient-to-r from-[#2a170b] via-[#3d2211] to-[#2a170b] text-amber-50 px-6 py-4 border-b-2 border-amber-600/60 flex flex-wrap items-center justify-between gap-4 relative z-10"
		>
			<!-- Island Name & Immunity Badge -->
			<div class="flex items-center space-x-3">
				<div class="text-3xl filter drop-shadow">⚓</div>
				<div>
					<div class="flex items-center space-x-2">
						<h2 class="font-nautical font-black text-amber-300 text-xl tracking-wider uppercase">
							{island?.name ?? 'Port Safe Harbor'}
						</h2>
						<span
							class="px-2.5 py-0.5 rounded-full bg-emerald-950/90 border border-emerald-500/80 text-[10px] text-emerald-300 font-bold uppercase tracking-wider"
						>
							🛡️ Safe Harbor Protected
						</span>
					</div>
					<p class="text-stone-300 text-xs font-serif italic mt-0.5">
						Sails furled • Sovereign trading post & drydock
					</p>
				</div>
			</div>

			<!-- Center Gauges: Dual Gold Counters & Hold Capacity -->
			<div class="flex items-center space-x-3 font-mono text-xs">
				<!-- Onboard Gold -->
				<div
					class="px-3 py-1.5 rounded-lg bg-black/40 border border-amber-500/40 flex items-center space-x-1.5"
					title="Onboard ship gold - lost if sunk"
				>
					<span class="text-base">🪙</span>
					<div>
						<span class="text-[10px] block text-amber-300/80 uppercase font-sans font-bold">Onboard</span>
						<span class="font-bold text-amber-200">{gold.toLocaleString()}g</span>
					</div>
				</div>

				<!-- Bank Vault Gold -->
				<div
					class="px-3 py-1.5 rounded-lg bg-emerald-950/60 border border-emerald-500/40 flex items-center space-x-1.5"
					title="Protected in island iron vault"
				>
					<span class="text-base">🏦</span>
					<div>
						<span class="text-[10px] block text-emerald-300/80 uppercase font-sans font-bold">Vault</span>
						<span class="font-bold text-emerald-200">
							{market ? market.bankGold.toLocaleString() : '0'}g
						</span>
					</div>
				</div>

				<!-- Wood Planks -->
				<div class="px-3 py-1.5 rounded-lg bg-black/40 border border-amber-500/40 flex items-center space-x-1.5">
					<span class="text-base">🪵</span>
					<div>
						<span class="text-[10px] block text-amber-300/80 uppercase font-sans font-bold">Wood</span>
						<span class="font-bold text-amber-200">{wood}</span>
					</div>
				</div>
			</div>

			<!-- Cast Off Button -->
			<button
				type="button"
				onclick={onCastOff}
				class="px-5 py-2.5 bg-gradient-to-b from-amber-600 to-amber-800 hover:from-amber-500 hover:to-amber-700 active:scale-95 text-amber-100 font-nautical font-black text-sm rounded-xl border border-amber-400 shadow-lg transition-all flex items-center space-x-2 cursor-pointer"
			>
				<span class="bg-black/50 px-2 py-0.5 rounded text-xs font-mono text-amber-300">E</span>
				<span>Cast Off</span>
			</button>
		</div>

		<!-- 2. Nautical Tab Navigation Strip -->
		<div class="bg-[#ebdcc0] border-b-2 border-amber-900/30 px-6 pt-2 flex space-x-2">
			<button
				type="button"
				onclick={() => (activeTab = 'shipyard')}
				class="px-5 py-2 rounded-t-xl font-nautical font-black text-sm transition-all border-t-2 border-x-2 flex items-center space-x-2 cursor-pointer {activeTab ===
				'shipyard'
					? 'bg-[#f9f3e3] text-amber-950 border-amber-900/40 shadow-sm -mb-0.5 z-10'
					: 'bg-amber-900/10 hover:bg-amber-900/20 text-stone-700 border-transparent'}"
			>
				<span>🔨</span>
				<span>Shipyard & Drydock</span>
			</button>

			<button
				type="button"
				onclick={() => (activeTab = 'market')}
				class="px-5 py-2 rounded-t-xl font-nautical font-black text-sm transition-all border-t-2 border-x-2 flex items-center space-x-2 cursor-pointer {activeTab ===
				'market'
					? 'bg-[#f9f3e3] text-amber-950 border-amber-900/40 shadow-sm -mb-0.5 z-10'
					: 'bg-amber-900/10 hover:bg-amber-900/20 text-stone-700 border-transparent'}"
			>
				<span>⚖️</span>
				<span>Commodity Market</span>
			</button>

			<button
				type="button"
				onclick={() => (activeTab = 'bank')}
				class="px-5 py-2 rounded-t-xl font-nautical font-black text-sm transition-all border-t-2 border-x-2 flex items-center space-x-2 cursor-pointer {activeTab ===
				'bank'
					? 'bg-[#f9f3e3] text-amber-950 border-amber-900/40 shadow-sm -mb-0.5 z-10'
					: 'bg-amber-900/10 hover:bg-amber-900/20 text-stone-700 border-transparent'}"
			>
				<span>🏦</span>
				<span>Pirate Bank Vault</span>
			</button>
		</div>

		<!-- 3. Scrollable Active Tab Content Panel -->
		<div class="flex-1 overflow-y-auto p-6 bg-gradient-to-b from-[#f9f3e3] via-[#f7eed8] to-[#f4e7cd]">
			{#if market}
				{#if activeTab === 'shipyard'}
					<ShipyardTab {market} {gold} {wood} {hp} {maxHp} {onAction} />
				{:else if activeTab === 'market'}
					<MarketTab {market} {gold} {wood} {onAction} />
				{:else if activeTab === 'bank'}
					<BankTab {market} {gold} {onAction} />
				{/if}
			{:else}
				<div class="flex flex-col items-center justify-center py-16 space-y-3">
					<div class="text-4xl animate-spin">⚓</div>
					<p class="font-nautical font-bold text-amber-950 text-base">
						Awaiting Port Ledger Manifest...
					</p>
				</div>
			{/if}
		</div>
	</div>
</div>

