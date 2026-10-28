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
	class="bg-wood-panel relative rounded-xl p-3 shadow-2xl flex flex-col items-center min-w-[120px] select-none text-amber-50 pointer-events-auto border-2 border-[#5c351b]"
>
	<!-- Decorative Brass Corner Rivets -->
	<div class="brass-rivet absolute top-1.5 left-1.5"></div>
	<div class="brass-rivet absolute top-1.5 right-1.5"></div>
	<div class="brass-rivet absolute bottom-1.5 left-1.5"></div>
	<div class="brass-rivet absolute bottom-1.5 right-1.5"></div>

	<span class="text-[9px] tracking-wider uppercase font-nautical text-amber-300/80 font-bold">
		Mariner's Compass
	</span>

	<!-- Heading & Cardinal Badge -->
	<div class="flex items-baseline space-x-1.5 my-1">
		<span class="text-xl font-nautical font-black text-brass-gold tabular-nums">
			{Math.round(headingDeg)}°
		</span>
		<span
			class="badge-brass text-[10px] font-pirate font-black px-1.5 py-0.2 rounded border border-[#8a5712]"
		>
			{cardinal}
		</span>
	</div>

	<!-- Mariner's Brass Gimbal Compass Graphic -->
	<div class="relative w-16 h-16 mt-0.5 flex items-center justify-center">
		<!-- Outer Brass Gimbal Bezel -->
		<svg viewBox="-32 -32 64 64" width="64" height="64" class="w-16 h-16 drop-shadow-md">
			<defs>
				<!-- Brass Metallic Gradient -->
				<linearGradient id="brass-rim" x1="0%" y1="0%" x2="100%" y2="100%">
					<stop offset="0%" stop-color="#ffe699" />
					<stop offset="40%" stop-color="#d49b29" />
					<stop offset="70%" stop-color="#7a4e0c" />
					<stop offset="100%" stop-color="#d49b29" />
				</linearGradient>

				<!-- Parchment Dial Background -->
				<radialGradient id="compass-parchment" cx="50%" cy="50%" r="50%">
					<stop offset="0%" stop-color="#fff9ea" />
					<stop offset="70%" stop-color="#faedd2" />
					<stop offset="100%" stop-color="#e8cf9e" />
				</radialGradient>
			</defs>

			<!-- Outer Heavy Brass Bezel -->
			<circle cx="0" cy="0" r="30" fill="url(#brass-rim)" stroke="#4a2c07" stroke-width="1.5" />
			<!-- Inset Shadow Groove -->
			<circle cx="0" cy="0" r="26.5" fill="#2b1505" />
			<!-- Parchment Face -->
			<circle
				cx="0"
				cy="0"
				r="25"
				fill="url(#compass-parchment)"
				stroke="#ab8347"
				stroke-width="1"
			/>

			<!-- Engraved Dial Degree Ticks -->
			{#each [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330] as angle (angle)}
				<line
					x1="0"
					y1="-24"
					x2="0"
					y2={angle % 90 === 0 ? '-19' : '-21'}
					stroke={angle % 90 === 0 ? '#613915' : '#a88556'}
					stroke-width={angle % 90 === 0 ? '1.5' : '1'}
					transform="rotate({angle})"
				/>
			{/each}

			<!-- Cardinal Letters on Dial -->
			<text
				x="0"
				y="-14"
				text-anchor="middle"
				font-size="6"
				font-family="'Cinzel', Georgia, serif"
				font-weight="900"
				fill="#8a180b">N</text
			>
			<text
				x="14"
				y="2"
				text-anchor="middle"
				font-size="5"
				font-family="'Cinzel', Georgia, serif"
				font-weight="800"
				fill="#42250d">E</text
			>
			<text
				x="0"
				y="17"
				text-anchor="middle"
				font-size="5"
				font-family="'Cinzel', Georgia, serif"
				font-weight="800"
				fill="#42250d">S</text
			>
			<text
				x="-14"
				y="2"
				text-anchor="middle"
				font-size="5"
				font-family="'Cinzel', Georgia, serif"
				font-weight="800"
				fill="#42250d">W</text
			>

			<!-- Rotating Needle pointing North relative to vessel heading -->
			<g style="transform: rotate({headingDeg}deg);">
				<!-- North Needle (Crimson Enameled Spearhead) -->
				<polygon
					points="0,-22 4,-5 0,-1"
					fill="#dc2626"
					stroke="#7f1d1d"
					stroke-width="0.5"
					filter="drop-shadow(0 1px 1px rgba(0,0,0,0.4))"
				/>
				<polygon points="0,-22 -4,-5 0,-1" fill="#ef4444" />

				<!-- South Needle (Burnished Brass Spearhead) -->
				<polygon
					points="0,22 4,5 0,1"
					fill="#926217"
					stroke="#4a2c07"
					stroke-width="0.5"
					filter="drop-shadow(0 1px 1px rgba(0,0,0,0.4))"
				/>
				<polygon points="0,22 -4,5 0,1" fill="#c4902c" />

				<!-- Central Brass Pivot Pin -->
				<circle cx="0" cy="0" r="4" fill="url(#brass-rim)" stroke="#3d2005" stroke-width="0.7" />
				<circle cx="0" cy="0" r="1.5" fill="#fff" opacity="0.6" />
			</g>
		</svg>
	</div>
</div>
