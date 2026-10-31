<script lang="ts">
	import type { MsgPortMarket } from '$lib/network/decoders';
	import { PortActionType } from '$lib/network/messages';
	import BankTransferCard from './BankTransferCard.svelte';

	interface Props {
		market: MsgPortMarket;
		gold: number;
		onAction: (actionType: number, itemId: number, qty: number) => void;
	}

	let { market, gold, onAction }: Props = $props();

	let availableBankCap = $derived(Math.max(0, market.bankCap - market.bankGold));
</script>

<div class="space-y-6 text-stone-900">
	<!-- Risk Alert Comparison Cards -->
	<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
		<!-- Card 1: Onboard Ship (Vulnerable) -->
		<div
			class="bg-rose-50/90 border-2 border-rose-300 rounded-xl p-4 shadow-sm flex flex-col justify-between"
		>
			<div>
				<div class="flex items-center space-x-2 mb-2">
					<span class="text-2xl">🪙</span>
					<div>
						<h3 class="font-nautical font-black text-rose-950 text-base">Onboard Ship Gold</h3>
						<span class="text-[11px] font-bold text-rose-700 uppercase tracking-wide">
							⚠️ Vulnerable to Sinking
						</span>
					</div>
				</div>
				<p class="text-xs text-rose-950/80 font-serif leading-relaxed mt-1">
					Coins carried aboard your vessel are dropped into floating salvage crates if your ship is
					struck and sunk by rivals or storms.
				</p>
			</div>

			<div class="mt-4 pt-3 border-t border-rose-200 flex justify-between items-baseline font-mono">
				<span class="text-xs font-serif text-rose-900">Active Ship Hold:</span>
				<span class="text-xl font-black text-rose-950">{gold.toLocaleString()} Gold</span>
			</div>
		</div>

		<!-- Card 2: Iron Vault (Insured) -->
		<div
			class="bg-emerald-50/90 border-2 border-emerald-400 rounded-xl p-4 shadow-sm flex flex-col justify-between"
		>
			<div>
				<div class="flex items-center space-x-2 mb-2">
					<span class="text-2xl">🏦</span>
					<div>
						<h3 class="font-nautical font-black text-emerald-950 text-base">Port Iron Vault</h3>
						<span class="text-[11px] font-bold text-emerald-700 uppercase tracking-wide">
							🛡️ 100% Insured & Protected
						</span>
					</div>
				</div>
				<p class="text-xs text-emerald-950/80 font-serif leading-relaxed mt-1">
					Gold securely stored in island vaults cannot be looted, sunk, or lost under any
					circumstance. Accessible at any safe harbor.
				</p>
			</div>

			<div
				class="mt-4 pt-3 border-t border-emerald-200 flex justify-between items-baseline font-mono"
			>
				<span class="text-xs font-serif text-emerald-900">Vault Balance:</span>
				<span class="text-xl font-black text-emerald-950"
					>{market.bankGold.toLocaleString()} Gold</span
				>
			</div>
		</div>
	</div>

	<!-- Bank Capacity Meter -->
	<div class="bg-amber-100/70 border-2 border-amber-900/40 rounded-xl p-4 shadow-inner">
		<div class="flex items-center justify-between mb-2">
			<span class="text-xs font-nautical font-bold uppercase text-amber-950">
				Vault Capacity Utilization
			</span>
			<span class="text-xs font-mono font-bold text-amber-950">
				{market.bankGold.toLocaleString()} / {market.bankCap.toLocaleString()} Gold ({(
					(market.bankGold / market.bankCap) *
					100
				).toFixed(0)}%)
			</span>
		</div>
		<div class="w-full bg-stone-300 h-3.5 rounded-full overflow-hidden border border-amber-900/30">
			<div
				class="h-full bg-emerald-600 transition-all duration-300"
				style="width: {Math.min(100, (market.bankGold / market.bankCap) * 100)}%"
			></div>
		</div>
	</div>

	<!-- Transaction Station: Deposit & Withdraw -->
	<div class="grid grid-cols-1 md:grid-cols-2 gap-6">
		<BankTransferCard
			title="Deposit Gold to Vault"
			icon="📥"
			actionLabel="Deposit"
			sourceBalance={gold}
			maxLimit={availableBankCap}
			variant="emerald"
			onConfirm={(amount) => onAction(PortActionType.DepositGold, 0, amount)}
		/>

		<BankTransferCard
			title="Withdraw Gold to Ship"
			icon="📤"
			actionLabel="Withdraw"
			sourceBalance={market.bankGold}
			variant="amber"
			onConfirm={(amount) => onAction(PortActionType.WithdrawGold, 0, amount)}
		/>
	</div>
</div>
