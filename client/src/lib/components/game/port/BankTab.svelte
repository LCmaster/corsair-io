<script lang="ts">
	import type { MsgPortMarket } from '$lib/network/decoders';
	import { PortActionType } from '$lib/network/messages';

	interface Props {
		market: MsgPortMarket;
		gold: number;
		onAction: (actionType: number, itemId: number, qty: number) => void;
	}

	let { market, gold, onAction }: Props = $props();

	let depositAmount = $state<number>(0);
	let withdrawAmount = $state<number>(0);

	let availableBankCap = $derived(Math.max(0, market.bankCap - market.bankGold));

	function setDepositPercent(pct: number) {
		const target = Math.floor(gold * pct);
		depositAmount = Math.min(target, availableBankCap);
	}

	function setWithdrawPercent(pct: number) {
		withdrawAmount = Math.floor(market.bankGold * pct);
	}

	function handleDeposit() {
		if (depositAmount > 0 && gold >= depositAmount) {
			onAction(PortActionType.DepositGold, 0, depositAmount);
			depositAmount = 0;
		}
	}

	function handleWithdraw() {
		if (withdrawAmount > 0 && market.bankGold >= withdrawAmount) {
			onAction(PortActionType.WithdrawGold, 0, withdrawAmount);
			withdrawAmount = 0;
		}
	}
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
		<!-- Deposit Section -->
		<div class="bg-amber-100/70 border-2 border-amber-900/40 rounded-xl p-4 shadow-inner space-y-3">
			<div class="flex items-center space-x-2 border-b border-amber-900/20 pb-2">
				<span class="text-lg">📥</span>
				<h4 class="font-nautical font-black text-amber-950 text-sm uppercase tracking-wide">
					Deposit Gold to Vault
				</h4>
			</div>

			<!-- Quick Percentage Buttons -->
			<div class="flex space-x-2">
				<button
					type="button"
					onclick={() => setDepositPercent(0.25)}
					class="flex-1 py-1 bg-amber-200 hover:bg-amber-300 text-amber-950 border border-amber-900/30 rounded text-xs font-mono font-bold transition-colors"
				>
					25%
				</button>
				<button
					type="button"
					onclick={() => setDepositPercent(0.5)}
					class="flex-1 py-1 bg-amber-200 hover:bg-amber-300 text-amber-950 border border-amber-900/30 rounded text-xs font-mono font-bold transition-colors"
				>
					50%
				</button>
				<button
					type="button"
					onclick={() => setDepositPercent(1.0)}
					class="flex-1 py-1 bg-amber-900 hover:bg-amber-800 text-amber-100 border border-amber-700 rounded text-xs font-mono font-bold transition-colors"
				>
					Max
				</button>
			</div>

			<!-- Numeric Input -->
			<div class="flex items-center space-x-2">
				<input
					type="number"
					min="0"
					max={Math.min(gold, availableBankCap)}
					bind:value={depositAmount}
					class="w-full px-3 py-1.5 bg-amber-50 border border-amber-900/40 rounded text-sm font-mono font-bold text-amber-950 focus:outline-none focus:ring-2 focus:ring-amber-500"
				/>
				<span class="text-xs font-mono font-bold text-stone-600">Gold</span>
			</div>

			<button
				type="button"
				disabled={depositAmount <= 0 || depositAmount > gold || depositAmount > availableBankCap}
				onclick={handleDeposit}
				class="w-full py-2 bg-gradient-to-b from-emerald-700 to-emerald-900 hover:from-emerald-600 hover:to-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed text-emerald-100 font-nautical font-bold text-xs rounded-lg border border-emerald-600 shadow transition-all"
			>
				Deposit {depositAmount.toLocaleString()} Gold
			</button>
		</div>

		<!-- Withdraw Section -->
		<div class="bg-amber-100/70 border-2 border-amber-900/40 rounded-xl p-4 shadow-inner space-y-3">
			<div class="flex items-center space-x-2 border-b border-amber-900/20 pb-2">
				<span class="text-lg">📤</span>
				<h4 class="font-nautical font-black text-amber-950 text-sm uppercase tracking-wide">
					Withdraw Gold to Ship
				</h4>
			</div>

			<!-- Quick Percentage Buttons -->
			<div class="flex space-x-2">
				<button
					type="button"
					onclick={() => setWithdrawPercent(0.25)}
					class="flex-1 py-1 bg-amber-200 hover:bg-amber-300 text-amber-950 border border-amber-900/30 rounded text-xs font-mono font-bold transition-colors"
				>
					25%
				</button>
				<button
					type="button"
					onclick={() => setWithdrawPercent(0.5)}
					class="flex-1 py-1 bg-amber-200 hover:bg-amber-300 text-amber-950 border border-amber-900/30 rounded text-xs font-mono font-bold transition-colors"
				>
					50%
				</button>
				<button
					type="button"
					onclick={() => setWithdrawPercent(1.0)}
					class="flex-1 py-1 bg-amber-900 hover:bg-amber-800 text-amber-100 border border-amber-700 rounded text-xs font-mono font-bold transition-colors"
				>
					Max
				</button>
			</div>

			<!-- Numeric Input -->
			<div class="flex items-center space-x-2">
				<input
					type="number"
					min="0"
					max={market.bankGold}
					bind:value={withdrawAmount}
					class="w-full px-3 py-1.5 bg-amber-50 border border-amber-900/40 rounded text-sm font-mono font-bold text-amber-950 focus:outline-none focus:ring-2 focus:ring-amber-500"
				/>
				<span class="text-xs font-mono font-bold text-stone-600">Gold</span>
			</div>

			<button
				type="button"
				disabled={withdrawAmount <= 0 || withdrawAmount > market.bankGold}
				onclick={handleWithdraw}
				class="w-full py-2 bg-gradient-to-b from-amber-700 to-amber-900 hover:from-amber-600 hover:to-amber-800 disabled:opacity-40 disabled:cursor-not-allowed text-amber-100 font-nautical font-bold text-xs rounded-lg border border-amber-600 shadow transition-all"
			>
				Withdraw {withdrawAmount.toLocaleString()} Gold
			</button>
		</div>
	</div>
</div>
