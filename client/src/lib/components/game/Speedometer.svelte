<script lang="ts">
	interface Props {
		speed?: number;
		throttle?: number;
		rudder?: number;
	}

	let { speed = 0, throttle = 0, rudder = 0 }: Props = $props();
</script>

<div
	class="bg-slate-900/85 backdrop-blur-md border border-slate-700/60 rounded-xl p-3 shadow-xl flex flex-col items-center min-w-[120px] select-none text-white pointer-events-auto"
>
	<span class="text-[10px] tracking-wider uppercase text-slate-400 font-semibold">Speed</span>
	<div class="flex items-baseline space-x-1 my-0.5">
		<span class="text-2xl font-black text-amber-400 tabular-nums">{speed.toFixed(1)}</span>
		<span class="text-xs font-medium text-slate-400">knots</span>
	</div>

	<div
		class="w-full flex justify-between items-center text-[10px] text-slate-400 mt-1 border-t border-slate-800 pt-1"
	>
		<span>Throttle:</span>
		<span
			class="font-bold tabular-nums"
			class:text-emerald-400={throttle > 0}
			class:text-rose-400={throttle < 0}
		>
			{throttle > 0 ? '+1' : throttle < 0 ? '-1 (Rev)' : '0 (Neutral)'}
		</span>
	</div>

	<div class="w-full flex justify-between items-center text-[10px] text-slate-400 mt-0.5">
		<span>Rudder:</span>
		<span class="font-bold" class:text-cyan-400={rudder !== 0}>
			{rudder < 0 ? 'Port ◄' : rudder > 0 ? '► Starboard' : 'Centered'}
		</span>
	</div>
</div>
