<script lang="ts">
	import type { EntityStore } from '$lib/game/entity_store';

	interface Props {
		entityStore: EntityStore;
		selfPos?: { x: number; z: number };
		selfHeading?: number;
	}

	let { entityStore, selfPos = { x: 0, z: 0 }, selfHeading = 0 }: Props = $props();

	// Radar range (e.g. 500 units radius)
	const range = 500;
	const size = 136;
	const half = size / 2;

	let ships = $derived(Array.from(entityStore.getShips().values()));
	let crates = $derived(Array.from(entityStore.getCrates().values()));
	let worldSize = $derived(entityStore.getWorldSize());

	// Border corner radar points
	let c0 = $derived(worldToRadar(0, 0));
	let c1 = $derived(worldToRadar(worldSize, 0));
	let c2 = $derived(worldToRadar(worldSize, worldSize));
	let c3 = $derived(worldToRadar(0, worldSize));

	// Generate boundary buoy dots along border within radar range
	let borderBuoys = $derived.by(() => {
		const buoys: { rx: number; rz: number }[] = [];
		const step = 80;

		const minX = Math.max(0, Math.floor((selfPos.x - range) / step) * step);
		const maxX = Math.min(worldSize, Math.ceil((selfPos.x + range) / step) * step);
		const minZ = Math.max(0, Math.floor((selfPos.z - range) / step) * step);
		const maxZ = Math.min(worldSize, Math.ceil((selfPos.z + range) / step) * step);

		// South (Z = 0) & North (Z = worldSize)
		if (selfPos.z - range <= 0) {
			for (let x = minX; x <= maxX; x += step) {
				const pt = worldToRadar(x, 0);
				if (pt.inBounds) buoys.push(pt);
			}
		}
		if (selfPos.z + range >= worldSize) {
			for (let x = minX; x <= maxX; x += step) {
				const pt = worldToRadar(x, worldSize);
				if (pt.inBounds) buoys.push(pt);
			}
		}

		// West (X = 0) & East (X = worldSize)
		if (selfPos.x - range <= 0) {
			for (let z = minZ; z <= maxZ; z += step) {
				const pt = worldToRadar(0, z);
				if (pt.inBounds) buoys.push(pt);
			}
		}
		if (selfPos.x + range >= worldSize) {
			for (let z = minZ; z <= maxZ; z += step) {
				const pt = worldToRadar(worldSize, z);
				if (pt.inBounds) buoys.push(pt);
			}
		}

		return buoys;
	});

	function worldToRadar(wx: number, wz: number): { rx: number; rz: number; inBounds: boolean } {
		const dx = wx - selfPos.x;
		const dz = wz - selfPos.z;

		// Rotate relative to player ship heading so 'Up' on radar is always ship forward!
		const cosH = Math.cos(-selfHeading);
		const sinH = Math.sin(-selfHeading);

		const rotX = dx * cosH - dz * sinH;
		const rotZ = dx * sinH + dz * cosH;

		const scale = half / range;
		const rx = half + rotX * scale;
		const rz = half - rotZ * scale; // invert Z for SVG screen coords

		const distSq = (rx - half) ** 2 + (rz - half) ** 2;
		return { rx, rz, inBounds: distSq <= (half - 8) ** 2 };
	}
</script>

<div
	class="relative rounded-full shadow-2xl overflow-hidden pointer-events-auto select-none border-2 border-[#5a3416]"
	style="width: {size}px; height: {size}px;"
>
	<svg viewBox="0 0 {size} {size}" width={size} height={size} class="w-full h-full">
		<defs>
			<!-- Burnished Brass Bezel Gradient -->
			<linearGradient id="bezel-brass" x1="0%" y1="0%" x2="100%" y2="100%">
				<stop offset="0%" stop-color="#ffe699" />
				<stop offset="35%" stop-color="#d49b29" />
				<stop offset="70%" stop-color="#7a4e0c" />
				<stop offset="100%" stop-color="#d49b29" />
			</linearGradient>

			<!-- Antique Parchment Sea Chart Gradient -->
			<radialGradient id="chart-parchment" cx="50%" cy="50%" r="50%">
				<stop offset="0%" stop-color="#fff7e2" />
				<stop offset="65%" stop-color="#f6e8c8" />
				<stop offset="100%" stop-color="#e3cb98" />
			</radialGradient>

			<clipPath id="radar-clip">
				<circle cx={half} cy={half} r={half - 7} />
			</clipPath>
		</defs>

		<!-- Heavy Brass Navigational Bezel -->
		<circle
			cx={half}
			cy={half}
			r={half - 1}
			fill="url(#bezel-brass)"
			stroke="#3e2206"
			stroke-width="2"
		/>
		<!-- Bezel Inset Dark Shadow -->
		<circle cx={half} cy={half} r={half - 5.5} fill="#241306" />

		<!-- Parchment Chart Base Surface -->
		<circle
			cx={half}
			cy={half}
			r={half - 6.5}
			fill="url(#chart-parchment)"
			stroke="#9a7642"
			stroke-width="1"
		/>

		<!-- Navigational Chart Rhumb Lines & Compass Rings -->
		<g clip-path="url(#radar-clip)">
			<circle
				cx={half}
				cy={half}
				r={(half - 7) * 0.66}
				fill="none"
				stroke="#caa56f"
				stroke-width="0.8"
				stroke-dasharray="3 3"
			/>
			<circle
				cx={half}
				cy={half}
				r={(half - 7) * 0.33}
				fill="none"
				stroke="#caa56f"
				stroke-width="0.8"
				stroke-dasharray="3 3"
			/>

			<!-- Sea Chart Grid / Crosshairs -->
			<line x1={half} y1="6" x2={half} y2={size - 6} stroke="#bfa072" stroke-width="0.8" />
			<line x1="6" y1={half} x2={size - 6} y2={half} stroke="#bfa072" stroke-width="0.8" />

			<!-- World Boundary Perimeter Border & Buoy Dots -->
			<polygon
				points="{c0.rx},{c0.rz} {c1.rx},{c1.rz} {c2.rx},{c2.rz} {c3.rx},{c3.rz}"
				fill="none"
				stroke="#b91c1c"
				stroke-width="1.8"
				stroke-dasharray="4 2"
			/>
			{#each borderBuoys as buoy, index (index)}
				<circle
					cx={buoy.rx}
					cy={buoy.rz}
					r="1.8"
					fill="#dc2626"
					stroke="#450a0a"
					stroke-width="0.5"
				/>
			{/each}

			<!-- Floating Cargo / Treasure Crates (Golden Chests) -->
			{#each crates as crate (crate.id)}
				{@const pos = worldToRadar(crate.x, crate.z)}
				{#if pos.inBounds}
					<rect
						x={pos.rx - 2.5}
						y={pos.rz - 2.5}
						width="5"
						height="5"
						fill="#d97706"
						stroke="#78350f"
						stroke-width="0.8"
						rx="1"
					/>
				{/if}
			{/each}

			<!-- Rival Vessels (Red Pirate Ships) -->
			{#each ships as ship (ship.id)}
				{@const pos = worldToRadar(ship.x, ship.z)}
				{#if pos.inBounds}
					<circle
						cx={pos.rx}
						cy={pos.rz}
						r="3.5"
						fill="#e11d48"
						stroke="#881337"
						stroke-width="1"
						filter="drop-shadow(0 1px 2px rgba(0,0,0,0.4))"
					/>
				{/if}
			{/each}

			<!-- Player Vessel (Center Green Sloop pointing up) -->
			<polygon
				points="{half},{half - 7} {half + 4.5},{half + 5} {half},{half + 2} {half - 4.5},{half + 5}"
				fill="#15803d"
				stroke="#052e16"
				stroke-width="1"
				filter="drop-shadow(0 1px 2px rgba(0,0,0,0.5))"
			/>
		</g>

		<!-- Rivets on Brass Outer Bezel Ring (8 Cardinal Points) -->
		{#each [0, 45, 90, 135, 180, 225, 270, 315] as angle (angle)}
			{@const rad = (angle * Math.PI) / 180}
			{@const r = half - 3.5}
			{@const bx = half + Math.sin(rad) * r}
			{@const by = half - Math.cos(rad) * r}
			<circle cx={bx} cy={by} r="1.3" fill="#693c09" stroke="#fff2b0" stroke-width="0.5" />
		{/each}
	</svg>
</div>
