<script lang="ts">
	interface Props {
		title: string;
		icon: string;
		actionLabel: string;
		sourceBalance: number;
		maxLimit?: number;
		variant?: 'emerald' | 'amber';
		onConfirm: (amount: number) => void;
	}

	let {
		title,
		icon,
		actionLabel,
		sourceBalance,
		maxLimit = undefined,
		variant = 'emerald',
		onConfirm
	}: Props = $props();

	let amount = $state<number>(0);

	let effectiveMax = $derived(
		maxLimit !== undefined
			? Math.max(0, Math.min(sourceBalance, maxLimit))
			: Math.max(0, sourceBalance)
	);

	function setPercent(pct: number) {
		const target = Math.floor(sourceBalance * pct);
		amount = Math.min(target, effectiveMax);
	}

	function handleSubmit() {
		if (amount > 0 && amount <= effectiveMax) {
			onConfirm(amount);
			amount = 0;
		}
	}
</script>

<div class="bg-amber-100/70 border-2 border-amber-900/40 rounded-xl p-4 shadow-inner space-y-3">
	<div class="flex items-center space-x-2 border-b border-amber-900/20 pb-2">
		<span class="text-lg">{icon}</span>
		<h4 class="font-nautical font-black text-amber-950 text-sm uppercase tracking-wide">
			{title}
		</h4>
	</div>

	<!-- Quick Percentage Buttons -->
	<div class="flex space-x-2">
		<button
			type="button"
			onclick={() => setPercent(0.25)}
			class="flex-1 py-1 bg-amber-200 hover:bg-amber-300 text-amber-950 border border-amber-900/30 rounded text-xs font-mono font-bold transition-colors"
		>
			25%
		</button>
		<button
			type="button"
			onclick={() => setPercent(0.5)}
			class="flex-1 py-1 bg-amber-200 hover:bg-amber-300 text-amber-950 border border-amber-900/30 rounded text-xs font-mono font-bold transition-colors"
		>
			50%
		</button>
		<button
			type="button"
			onclick={() => setPercent(1.0)}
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
			max={effectiveMax}
			bind:value={amount}
			class="w-full px-3 py-1.5 bg-amber-50 border border-amber-900/40 rounded text-sm font-mono font-bold text-amber-950 focus:outline-none focus:ring-2 focus:ring-amber-500"
		/>
		<span class="text-xs font-mono font-bold text-stone-600">Gold</span>
	</div>

	<button
		type="button"
		disabled={amount <= 0 || amount > effectiveMax}
		onclick={handleSubmit}
		class="w-full py-2 bg-gradient-to-b disabled:opacity-40 disabled:cursor-not-allowed font-nautical font-bold text-xs rounded-lg shadow transition-all {variant ===
		'emerald'
			? 'from-emerald-700 to-emerald-900 hover:from-emerald-600 hover:to-emerald-800 text-emerald-100 border border-emerald-600'
			: 'from-amber-700 to-amber-900 hover:from-amber-600 hover:to-amber-800 text-amber-100 border border-amber-600'}"
	>
		{actionLabel}
		{amount.toLocaleString()} Gold
	</button>
</div>
