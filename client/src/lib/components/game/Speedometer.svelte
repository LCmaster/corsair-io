<script lang="ts">
	interface Props {
		speed?: number;
		throttle?: number;
		rudder?: number;
	}

	let { speed = 0, throttle = 0, rudder = 0 }: Props = $props();

	let sailLabel = $derived.by(() => {
		switch (throttle) {
			case 2:
				return { name: 'Full Sails', color: 'text-amber-400' };
			case 1:
				return { name: 'Battle Sails', color: 'text-emerald-400' };
			case -1:
				return { name: 'Backing (Rev)', color: 'text-rose-400' };
			default:
				return { name: 'Furled (Coast)', color: 'text-slate-400' };
		}
	});
</script>

<div
	class="bg-slate-900/85 backdrop-blur-md border border-slate-700/60 rounded-xl p-3 shadow-xl flex flex-col items-center min-w-[130px] select-none text-white pointer-events-auto"
>
	<span class="text-[10px] tracking-wider uppercase text-slate-400 font-semibold">Speed</span>
	<div class="flex items-baseline space-x-1 my-0.5">
		<span class="text-2xl font-black text-amber-400 tabular-nums">{Math.abs(speed).toFixed(1)}</span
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
			{rudder < 0 ? 'Port ◄' : rudder > 0 ? '► Starboard' : 'Centered'}
		</span>
	</div>
</div>
