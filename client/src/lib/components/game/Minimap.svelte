<script lang="ts">
	import type { EntityStore } from '$lib/game/entity_store';
	import { DETECTION_RADIUS } from '$lib/game/constants';
	import {
		worldToRadar,
		worldBorderPoints,
		worldLengthToRadar,
		circleIntersectsRadar,
		headingToDegrees,
		RADAR_BEZEL
	} from '$lib/game/minimap_math';

	interface Props {
		entityStore: EntityStore;
		selfPos?: { x: number; z: number };
		selfHeading?: number;
	}

	let { entityStore, selfPos = { x: 0, z: 0 }, selfHeading = 0 }: Props = $props();

	// North-up local radar. Range equals the server detection radius, so the visible edge of the
	// radar is exactly the edge of the data the server sends (fog of war).
	const range = DETECTION_RADIUS;
	const size = 136;
	const half = size / 2;
	const clipId = 'radar-clip-local';

	// The entity store is not reactive, so re-read it whenever the player position changes
	// (which happens with every snapshot).
	let ships = $derived.by(() => {
		void selfPos;
		return Array.from(entityStore.getShips().values());
	});
	let crates = $derived.by(() => {
		void selfPos;
		return Array.from(entityStore.getCrates().values());
	});
	let worldSize = $derived(entityStore.getWorldSize());
	let islands = $derived(entityStore.getIslands());
	let sandbars = $derived(entityStore.getSandbars());

	let corners = $derived(worldBorderPoints(worldSize, selfPos, range, size));
	let headingDeg = $derived(headingToDegrees(selfHeading));

	let visibleIslands = $derived(
		islands
			.map((isle) => {
				const p = worldToRadar(isle.x, isle.z, selfPos, range, size);
				return { isle, p, r: worldLengthToRadar(isle.radius, range, size) };
			})
			.filter((v) => circleIntersectsRadar(v.p.rx, v.p.rz, v.r, half))
	);

	let visibleSandbars = $derived(
		sandbars
			.map((sb) => {
				const p = worldToRadar(sb.x, sb.z, selfPos, range, size);
				return { sb, p, r: worldLengthToRadar(sb.radius, range, size) };
			})
			.filter((v) => circleIntersectsRadar(v.p.rx, v.p.rz, v.r, half))
	);

	// Boundary buoy dots along the border within radar range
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
				const pt = worldToRadar(x, 0, selfPos, range, size);
				if (pt.inBounds) buoys.push(pt);
			}
		}
		if (selfPos.z + range >= worldSize) {
			for (let x = minX; x <= maxX; x += step) {
				const pt = worldToRadar(x, worldSize, selfPos, range, size);
				if (pt.inBounds) buoys.push(pt);
			}
		}

		// West (X = 0) & East (X = worldSize)
		if (selfPos.x - range <= 0) {
			for (let z = minZ; z <= maxZ; z += step) {
				const pt = worldToRadar(0, z, selfPos, range, size);
				if (pt.inBounds) buoys.push(pt);
			}
		}
		if (selfPos.x + range >= worldSize) {
			for (let z = minZ; z <= maxZ; z += step) {
				const pt = worldToRadar(worldSize, z, selfPos, range, size);
				if (pt.inBounds) buoys.push(pt);
			}
		}

		return buoys;
	});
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

			<clipPath id={clipId}>
				<circle cx={half} cy={half} r={half - RADAR_BEZEL + 1} />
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

		<g clip-path="url(#{clipId})">
			<!-- Range rings and crosshairs (north-up grid) -->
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
			<line x1={half} y1="6" x2={half} y2={size - 6} stroke="#bfa072" stroke-width="0.8" />
			<line x1="6" y1={half} x2={size - 6} y2={half} stroke="#bfa072" stroke-width="0.8" />

			<!-- Sandbars (Organic Submerged Tidal Shoals) -->
			{#each visibleSandbars as v (v.sb.id)}
				{#if v.sb.polygon && v.sb.polygon.length >= 3}
					{@const polyPoints = v.sb.polygon
						.map(([lx, lz]) => {
							const pt = worldToRadar(v.sb.x + lx, v.sb.z + lz, selfPos, range, size);
							return `${pt.rx.toFixed(1)},${pt.rz.toFixed(1)}`;
						})
						.join(' ')}
					<polygon
						points={polyPoints}
						fill="#80cbc4"
						fill-opacity="0.3"
						stroke="#4db6ac"
						stroke-width="0.8"
						stroke-dasharray="2 2"
					/>
				{:else}
					<circle
						cx={v.p.rx}
						cy={v.p.rz}
						r={v.r}
						fill="#80cbc4"
						fill-opacity="0.3"
						stroke="#4db6ac"
						stroke-width="0.8"
						stroke-dasharray="2 2"
					/>
				{/if}
			{/each}

			<!-- Islands -->
			{#each visibleIslands as v (v.isle.id)}
				{#if v.isle.coastline && v.isle.coastline.length >= 3}
					<polygon
						points={v.isle.coastline
							.map(([cx, cz]) => {
								const pt = worldToRadar(v.isle.x + cx, v.isle.z + cz, selfPos, range, size);
								return `${pt.rx},${pt.rz}`;
							})
							.join(' ')}
						fill="#7f9c52"
						stroke="#3f5a22"
						stroke-width="1.2"
					/>
				{:else}
					<circle
						cx={v.p.rx}
						cy={v.p.rz}
						r={v.r}
						fill="#7f9c52"
						stroke="#3f5a22"
						stroke-width="1.2"
					/>
				{/if}
			{/each}

			<!-- World Boundary Perimeter Border & Buoy Dots -->
			<polygon
				points={corners.map((c) => `${c.rx},${c.rz}`).join(' ')}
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

			<!-- Floating Cargo / Treasure Crates -->
			{#each crates as crate (crate.id)}
				{@const pos = worldToRadar(crate.x, crate.z, selfPos, range, size)}
				{#if crate.isGolden}
					{#if pos.inBounds}
						<!-- Golden Treasure in Range: Red "X" Marks the Spot -->
						<g transform="translate({pos.rx}, {pos.rz})">
							<circle r="7" fill="rgba(239, 68, 68, 0.3)" />
							<line
								x1="-5"
								y1="-5"
								x2="5"
								y2="5"
								stroke="#ef4444"
								stroke-width="2.2"
								stroke-linecap="round"
							/>
							<line
								x1="-5"
								y1="5"
								x2="5"
								y2="-5"
								stroke="#ef4444"
								stroke-width="2.2"
								stroke-linecap="round"
							/>
						</g>
					{:else}
						<!-- Distant Golden Treasure: Perimeter Directional Indicator -->
						{@const dx = crate.x - selfPos.x}
						{@const dz = crate.z - selfPos.z}
						{@const dist = Math.hypot(dx, dz) || 1}
						{@const rimRadius = half - 8}
						{@const rimX = half + (dx / dist) * rimRadius}
						{@const rimY = half - (dz / dist) * rimRadius}
						<g transform="translate({rimX}, {rimY})">
							<circle r="6" fill="#b91c1c" stroke="#fef08a" stroke-width="1.2" />
							<line
								x1="-3"
								y1="-3"
								x2="3"
								y2="3"
								stroke="#ffffff"
								stroke-width="1.8"
								stroke-linecap="round"
							/>
							<line
								x1="-3"
								y1="3"
								x2="3"
								y2="-3"
								stroke="#ffffff"
								stroke-width="1.8"
								stroke-linecap="round"
							/>
						</g>
					{/if}
				{:else if pos.inBounds}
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

			<!-- Hostile Vessels (red) -->
			{#each ships as ship (ship.id)}
				{@const pos = worldToRadar(ship.x, ship.z, selfPos, range, size)}
				{#if pos.inBounds}
					<circle
						cx={pos.rx}
						cy={pos.rz}
						r="3.5"
						fill="#e11d48"
						stroke="#881337"
						stroke-width="1"
					/>
				{/if}
			{/each}

			<!-- Player vessel: fixed at the centre, arrow rotates with heading (north-up map) -->
			<g transform="translate({half} {half}) rotate({headingDeg})">
				<polygon points="0,-7 4.5,5 0,2 -4.5,5" fill="#15803d" stroke="#052e16" stroke-width="1" />
			</g>
		</g>

		<!-- Fixed north marker (the map never rotates) -->
		<text
			x={half}
			y="17"
			text-anchor="middle"
			font-size="9"
			font-family="'Cinzel', Georgia, serif"
			font-weight="900"
			fill="#8a180b">N</text
		>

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
