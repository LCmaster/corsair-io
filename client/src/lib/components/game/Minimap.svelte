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
