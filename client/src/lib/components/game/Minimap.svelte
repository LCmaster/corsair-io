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
	const size = 130;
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

		// Only sample buoys near player to keep radar rendering lightweight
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
		return { rx, rz, inBounds: distSq <= (half - 4) ** 2 };
	}
</script>

<div
	class="bg-slate-900/90 backdrop-blur-md border border-slate-700/60 rounded-full p-1 shadow-2xl overflow-hidden pointer-events-auto select-none"
	style="width: {size}px; height: {size}px;"
>
	<svg viewBox="0 0 {size} {size}" width={size} height={size} class="w-full h-full">
		<defs>
			<clipPath id="radar-clip">
				<circle cx={half} cy={half} r={half - 2} />
			</clipPath>
		</defs>

		<!-- Radar background & rings -->
		<circle cx={half} cy={half} r={half - 2} fill="#0a192f" stroke="#1e293b" stroke-width="2" />
		<circle
			cx={half}
			cy={half}
			r={(half - 2) * 0.66}
			fill="none"
			stroke="#1e293b"
			stroke-width="1"
			stroke-dasharray="2 2"
		/>
		<circle
			cx={half}
			cy={half}
			r={(half - 2) * 0.33}
			fill="none"
			stroke="#1e293b"
			stroke-width="1"
			stroke-dasharray="2 2"
		/>

		<!-- Crosshairs -->
		<line x1={half} y1="4" x2={half} y2={size - 4} stroke="#1e293b" stroke-width="1" />
		<line x1="4" y1={half} x2={size - 4} y2={half} stroke="#1e293b" stroke-width="1" />

		<!-- World Boundary Perimeter Border & Buoy Dots -->
		<g clip-path="url(#radar-clip)">
			<polygon
				points="{c0.rx},{c0.rz} {c1.rx},{c1.rz} {c2.rx},{c2.rz} {c3.rx},{c3.rz}"
				fill="none"
				stroke="#f59e0b"
				stroke-width="1.5"
				stroke-opacity="0.8"
			/>
			{#each borderBuoys as buoy, index (index)}
				<circle cx={buoy.rx} cy={buoy.rz} r="1.5" fill="#ef4444" />
			{/each}
		</g>

		<!-- Crates -->
		{#each crates as crate (crate.id)}
			{@const pos = worldToRadar(crate.x, crate.z)}
			{#if pos.inBounds}
				<circle cx={pos.rx} cy={pos.rz} r="2.5" fill="#f59e0b" />
			{/if}
		{/each}

		<!-- Other Ships -->
		{#each ships as ship (ship.id)}
			{@const pos = worldToRadar(ship.x, ship.z)}
			{#if pos.inBounds}
				<circle cx={pos.rx} cy={pos.rz} r="3.5" fill="#f43f5e" stroke="#881337" stroke-width="1" />
			{/if}
		{/each}

		<!-- Player Ship (Center, pointing straight up) -->
		<polygon
			points="{half},{half - 6} {half + 4},{half + 5} {half},{half + 2} {half - 4},{half + 5}"
			fill="#10b981"
			stroke="#064e3b"
			stroke-width="1"
		/>
	</svg>
</div>
