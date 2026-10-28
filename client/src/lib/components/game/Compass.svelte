<script lang="ts">
	interface Props {
		heading?: number; // radians [-PI, PI]
	}

	let { heading = 0 }: Props = $props();

	// Convert radians to degrees [0, 360)
	let headingDeg = $derived.by(() => {
		let deg = (heading * 180) / Math.PI;
		if (deg < 0) deg += 360;
		return deg;
	});

	let cardinal = $derived.by(() => {
		const deg = headingDeg;
		if (deg >= 337.5 || deg < 22.5) return 'N';
		if (deg >= 22.5 && deg < 67.5) return 'NE';
		if (deg >= 67.5 && deg < 112.5) return 'E';
		if (deg >= 112.5 && deg < 157.5) return 'SE';
		if (deg >= 157.5 && deg < 202.5) return 'S';
		if (deg >= 202.5 && deg < 247.5) return 'SW';
		if (deg >= 247.5 && deg < 292.5) return 'W';
		return 'NW';
	});
</script>

<div
	class="bg-slate-900/85 backdrop-blur-md border border-slate-700/60 rounded-xl p-3 shadow-xl flex flex-col items-center min-w-[110px] select-none text-white pointer-events-auto"
>
	<span class="text-[10px] tracking-wider uppercase text-slate-400 font-semibold">Heading</span>
	<div class="flex items-baseline space-x-1 my-0.5">
		<span class="text-2xl font-black text-cyan-400 tabular-nums">{Math.round(headingDeg)}°</span>
		<span class="text-xs font-bold text-amber-400">{cardinal}</span>
	</div>

	<!-- Compass needle graphic -->
	<div class="relative w-12 h-12 mt-1 flex items-center justify-center">
		<svg viewBox="-24 -24 48 48" width="48" height="48" class="w-12 h-12">
			<!-- Outer dial -->
			<circle cx="0" cy="0" r="22" fill="none" stroke="#334155" stroke-width="2" />
			<!-- Needle pointing North -->
			<g style="transform: rotate({headingDeg}deg);">
				<!-- North needle (Red) -->
				<polygon points="0,-18 4,0 -4,0" fill="#ef4444" />
				<!-- South needle (White) -->
				<polygon points="0,18 4,0 -4,0" fill="#94a3b8" />
			</g>
			<circle cx="0" cy="0" r="3" fill="#f8fafc" />
		</svg>
	</div>
</div>
