<script lang="ts">
	import NauticalPanel from '$lib/components/ui/NauticalPanel.svelte';
	import ParchmentSheet from '$lib/components/ui/ParchmentSheet.svelte';

	interface Props {
		speed?: number;
		throttle?: number;
		rudder?: number;
	}

	let { speed = 0, throttle = 0, rudder = 0 }: Props = $props();

	let sailLabel = $derived.by(() => {
		switch (throttle) {
			case 5:
				return { name: 'Full Sails (5/5)', icon: '💨', color: 'text-amber-300' };
			case 4:
				return { name: 'Fast Sails (4/5)', icon: '⛵', color: 'text-amber-200' };
			case 3:
				return { name: 'Battle Sails (3/5)', icon: '⚔️', color: 'text-emerald-300' };
			case 2:
				return { name: 'Cruising (2/5)', icon: '🌊', color: 'text-teal-300' };
			case 1:
				return { name: 'Slow Sails (1/5)', icon: '⛵', color: 'text-amber-100' };
			default:
				return { name: 'Furled (0/5)', icon: '⚓', color: 'text-stone-300' };
		}
	});
</script>

<NauticalPanel class="p-3 items-center min-w-[145px] select-none pointer-events-auto">
	<span class="text-[9px] tracking-wider uppercase font-nautical text-amber-300/80 font-bold">
		Knotmeter
	</span>

	<!-- Speed Display -->
	<div class="flex items-baseline space-x-1.5 my-0.5">
		<span class="text-2xl font-nautical font-black text-brass-gold tabular-nums tracking-tight">
			{Math.max(0, speed).toFixed(1)}
		</span>
		<span class="text-xs font-pirate text-amber-200/90 tracking-wider">knots</span>
	</div>

	<!-- Sails Notch Meter (Parchment Tag) -->
	<ParchmentSheet class="w-full px-2 py-1 mt-1.5 flex justify-between items-center text-[10px]">
		<span class="font-nautical font-bold text-[#5c3619]">Sails:</span>
		<span class="font-nautical font-black text-[#2e190b] flex items-center gap-1">
			<span>{sailLabel.icon}</span>
			<span>{sailLabel.name}</span>
		</span>
	</ParchmentSheet>

	<!-- Rudder Direction (Ship's Wheel / Helm Indicator) -->
	<div
		class="w-full bg-[#201006] rounded-md px-2 py-1 mt-1 flex justify-between items-center text-[10px] border border-[#482813]"
	>
		<span class="font-nautical text-amber-200/70">Helm:</span>
		<span
			class="font-nautical font-black"
			class:text-amber-400={rudder !== 0}
			class:text-stone-400={rudder === 0}
		>
			{rudder < 0 ? '◄ Port' : rudder > 0 ? 'Starboard ►' : 'Centered ⚓'}
		</span>
	</div>
</NauticalPanel>
