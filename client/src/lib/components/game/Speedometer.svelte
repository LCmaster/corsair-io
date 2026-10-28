<script lang="ts">
	interface Props {
		speed?: number;
		throttle?: number;
		rudder?: number;
	}

	let { speed = 0, throttle = 0, rudder = 0 }: Props = $props();

	let sailLabel = $derived.by(() => {
		switch (throttle) {
			case 5:
				return { name: 'Full Sails (5/5)', color: 'text-amber-400' };
			case 4:
				return { name: 'Fast Sails (4/5)', color: 'text-sky-400' };
			case 3:
				return { name: 'Battle Sails (3/5)', color: 'text-emerald-400' };
			case 2:
				return { name: 'Cruising (2/5)', color: 'text-teal-400' };
			case 1:
				return { name: 'Slow Sails (1/5)', color: 'text-indigo-400' };
			default:
				return { name: 'Furled (0/5)', color: 'text-slate-400' };
		}
	});
</script>

<div
	class="bg-slate-900/85 backdrop-blur-md border border-slate-700/60 rounded-xl p-3 shadow-xl flex flex-col items-center min-w-[130px] select-none text-white pointer-events-auto"
>
	<span class="text-[10px] tracking-wider uppercase text-slate-400 font-semibold">Speed</span>
	<div class="flex items-baseline space-x-1 my-0.5">
		<span class="text-2xl font-black text-amber-400 tabular-nums"
			>{Math.max(0, speed).toFixed(1)}</span
		>
		<span class="text-xs font-medium text-slate-400">knots</span>
	</div>

	<div
		class="w-full flex justify-between items-center text-[10px] text-slate-400 mt-1 border-t border-slate-800 pt-1"
	>
		<span>Sails:</span>
		<span class="font-bold {sailLabel.color}">
			{sailLabel.name}
		</span>
	</div>

	<div class="w-full flex justify-between items-center text-[10px] text-slate-400 mt-0.5">
		<span>Rudder:</span>
		<span class="font-bold" class:text-cyan-400={rudder !== 0}>
			{rudder > 0 ? 'Port ◄' : rudder < 0 ? '► Starboard' : 'Centered'}
		</span>
	</div>
</div>
