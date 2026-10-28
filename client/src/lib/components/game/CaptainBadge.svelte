<script lang="ts">
	interface Props {
		captainName?: string;
		gold?: number;
		wood?: number;
		hp?: number;
		maxHp?: number;
	}

	let { captainName = 'Captain', gold = 0, wood = 0, hp = 200, maxHp = 200 }: Props = $props();

	let hpPct = $derived(Math.max(0, Math.min(100, (hp / maxHp) * 100)));
</script>

<div
	class="bg-slate-900/85 backdrop-blur-md border border-slate-700/60 rounded-xl p-3 shadow-xl flex flex-col min-w-[200px] select-none text-white pointer-events-auto"
>
	<div class="flex items-center justify-between">
		<div class="flex items-center space-x-2">
			<span class="text-lg">🏴‍☠️</span>
			<span class="font-extrabold text-sm text-amber-400 tracking-wide truncate max-w-[130px]">
				{captainName}
			</span>
		</div>
		<span
			class="text-[10px] uppercase font-bold text-slate-400 bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700"
		>
			Sloop
		</span>
	</div>

	<!-- Hull HP Bar -->
	<div class="mt-2">
		<div class="flex justify-between items-center text-[10px] text-slate-400 mb-0.5 font-bold">
			<span>Hull Integrity</span>
			<span class="tabular-nums text-slate-300">{hp} / {maxHp}</span>
		</div>
		<div class="w-full bg-slate-800 h-2 rounded-full overflow-hidden border border-slate-700">
			<div class="h-full bg-emerald-500 transition-all duration-150" style="width: {hpPct}%;"></div>
		</div>
	</div>

	<!-- Resources -->
	<div
		class="mt-2 pt-1.5 border-t border-slate-800 flex items-center justify-around text-xs font-bold"
	>
		<div class="flex items-center space-x-1 text-amber-400">
			<span>🪙</span>
			<span class="tabular-nums">{gold}</span>
		</div>
		<div class="flex items-center space-x-1 text-amber-200">
			<span>🪵</span>
			<span class="tabular-nums">{wood}</span>
		</div>
	</div>
</div>
