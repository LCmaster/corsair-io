<script lang="ts">
	interface Props {
		captainName?: string;
		gold?: number;
		wood?: number;
		hp?: number;
		maxHp?: number;
	}

	let { captainName = 'Captain', gold = 0, wood = 0, hp = 200, maxHp = 200 }: Props = $props();

	let hpPct = $derived(Math.max(0, Math.min(100, (hp / maxHp) * 100)));
</script>

<div
	class="bg-wood-panel relative rounded-xl p-3 shadow-2xl flex flex-col min-w-[220px] select-none text-amber-50 pointer-events-auto border-2 border-[#5c351b]"
>
	<!-- Decorative Brass Corner Rivets -->
	<div class="brass-rivet absolute top-1.5 left-1.5"></div>
	<div class="brass-rivet absolute top-1.5 right-1.5"></div>
	<div class="brass-rivet absolute bottom-1.5 left-1.5"></div>
	<div class="brass-rivet absolute bottom-1.5 right-1.5"></div>

	<!-- Captain Header -->
	<div class="flex items-center justify-between px-1">
		<div class="flex items-center space-x-2">
			<span class="text-xl filter drop-shadow">🏴‍☠️</span>
			<div class="flex flex-col">
				<span class="text-[9px] uppercase font-nautical tracking-wider text-amber-300/80">
					Captain
				</span>
				<span
					class="font-pirate text-lg leading-tight text-brass-gold tracking-wide truncate max-w-[125px]"
				>
					{captainName}
				</span>
			</div>
		</div>
		<span
			class="badge-brass text-[10px] font-nautical font-black uppercase px-2 py-0.5 rounded-md border border-[#8a5712]"
		>
			Sloop
		</span>
	</div>

	<!-- Hull Integrity Section (Parchment Ribbon) -->
	<div class="mt-2.5 bg-parchment-sheet rounded-lg p-2 shadow-inner border border-[#c4a06d]">
		<div
			class="flex justify-between items-center text-[10px] font-nautical font-bold text-[#422612] mb-1"
		>
			<span class="flex items-center gap-1">
				<span>⛵</span> Hull Integrity
			</span>
			<span class="tabular-nums font-black text-[#631a0e]">{hp} / {maxHp}</span>
		</div>
		<!-- Wood-rimmed HP Trench -->
		<div
			class="w-full bg-[#2a160a] h-2.5 rounded-full overflow-hidden p-0.5 border border-[#5a341a] shadow-inner"
		>
			<div
				class="h-full rounded-full transition-all duration-200"
				class:bg-gradient-to-r={true}
				class:from-emerald-600={hpPct > 40}
				class:to-emerald-400={hpPct > 40}
				class:from-amber-600={hpPct <= 40 && hpPct > 20}
				class:to-amber-400={hpPct <= 40 && hpPct > 20}
				class:from-rose-700={hpPct <= 20}
				class:to-rose-500={hpPct <= 20}
				style="width: {hpPct}%; box-shadow: 0 0 6px rgba(16, 185, 129, 0.4);"
			></div>
		</div>
	</div>

	<!-- Booty & Cargo (Gold Doubloons and Wood) -->
	<div
		class="mt-2 pt-1.5 border-t border-[#4f2c17] flex items-center justify-around text-xs font-nautical font-bold px-1"
	>
		<div
			class="flex items-center space-x-1.5 text-amber-300 drop-shadow-sm hover:scale-105 transition-transform"
		>
			<span class="text-sm">🪙</span>
			<span class="tabular-nums font-black tracking-wide">{gold}</span>
			<span class="text-[9px] uppercase text-amber-400/70">Gold</span>
		</div>
		<div class="w-px h-3.5 bg-[#4f2c17]"></div>
		<div
			class="flex items-center space-x-1.5 text-amber-100/90 drop-shadow-sm hover:scale-105 transition-transform"
		>
			<span class="text-sm">🪵</span>
			<span class="tabular-nums font-black tracking-wide">{wood}</span>
			<span class="text-[9px] uppercase text-amber-200/70">Wood</span>
		</div>
	</div>
</div>
