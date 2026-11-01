<script lang="ts">
	import NauticalPanel from '$lib/components/ui/NauticalPanel.svelte';

	interface Props {
		cannonReloadMs?: number;
		hookCooldownMs?: number;
		repairCooldownMs?: number;
		woodCount?: number;
		hp?: number;
		maxHp?: number;
		activeTool?: 'cannon' | 'hook';
		isDocked?: boolean;
		onSelectTool?: (tool: 'cannon' | 'hook') => void;
		onRepair?: () => void;
	}

	let {
		cannonReloadMs = 0,
		hookCooldownMs = 0,
		repairCooldownMs = 0,
		woodCount = 0,
		hp = 100,
		maxHp = 100,
		activeTool = 'cannon',
		isDocked = false,
		onSelectTool,
		onRepair
	}: Props = $props();

	// Standard calibrated cooldown totals (2000ms base each, 1000ms repair)
	let cannonPct = $derived(Math.max(0, Math.min(100, (1 - cannonReloadMs / 2000) * 100)));
	let hookPct = $derived(Math.max(0, Math.min(100, (1 - hookCooldownMs / 2000) * 100)));
	let repairPct = $derived(Math.max(0, Math.min(100, (1 - repairCooldownMs / 1000) * 100)));
</script>

<NauticalPanel
	variant="gunpowder"
	class="p-3 space-y-2.5 min-w-[210px] select-none text-stone-100 pointer-events-auto"
>
	{#if isDocked}
		<div
			class="px-2 py-1 rounded bg-amber-950/90 border border-amber-500/70 text-center text-[10px] font-nautical font-bold text-amber-300 shadow"
		>
			🔒 Weapons Secured (Moored)
		</div>
	{/if}

	<!-- Cannon Broadsides Battery -->
	<button
		type="button"
		class="text-left w-full p-1.5 rounded-lg transition-all duration-150 border {activeTool ===
		'cannon'
			? 'border-amber-400 bg-amber-950/40 ring-1 ring-amber-400/50'
			: 'border-transparent hover:bg-stone-800/40'} {isDocked
			? 'opacity-50 pointer-events-none'
			: ''}"
		onclick={() => onSelectTool?.('cannon')}
	>
		<div class="flex justify-between items-center text-[10px] font-nautical font-bold mb-1 px-0.5">
			<span class="flex items-center gap-1.5 text-amber-200">
				<span class="text-xs">💣</span> Cannons
				<span class="text-[9px] text-amber-400/70 font-mono">[1]</span>
			</span>
			<span
				class="text-[9px] font-pirate tracking-wider px-1.5 py-0.2 rounded border"
				class:text-emerald-300={cannonReloadMs <= 0}
				class:border-emerald-600={cannonReloadMs <= 0}
				class:bg-emerald-950={cannonReloadMs <= 0}
				class:text-amber-400={cannonReloadMs > 0}
				class:border-amber-600={cannonReloadMs > 0}
				class:bg-amber-950={cannonReloadMs > 0}
			>
				{cannonReloadMs <= 0
					? activeTool === 'cannon'
						? 'ACTIVE 💥'
						: 'READY'
					: `${(cannonReloadMs / 1000).toFixed(1)}s`}
			</span>
		</div>

		<!-- Gunpowder Fuse Cooldown Trench -->
		<div
			class="w-full bg-[#121318] h-2.5 rounded-full overflow-hidden p-0.5 border border-[#3f404d] shadow-inner"
		>
			<div
				class="h-full rounded-full transition-all duration-75 relative"
				class:bg-gradient-to-r={true}
				class:from-amber-600={cannonReloadMs > 0}
				class:via-orange-500={cannonReloadMs > 0}
				class:to-yellow-300={cannonReloadMs > 0}
				class:from-emerald-500={cannonReloadMs <= 0}
				class:to-teal-300={cannonReloadMs <= 0}
				style="width: {cannonPct}%; box-shadow: {cannonReloadMs > 0
					? '0 0 8px rgba(245, 158, 11, 0.6)'
					: '0 0 8px rgba(52, 211, 153, 0.6)'};"
			></div>
		</div>
	</button>

	<!-- Harpoon Grapple Hook Station -->
	<button
		type="button"
		class="text-left w-full p-1.5 rounded-lg transition-all duration-150 border {activeTool ===
		'hook'
			? 'border-cyan-400 bg-cyan-950/40 ring-1 ring-cyan-400/50'
			: 'border-transparent hover:bg-stone-800/40'} {isDocked
			? 'opacity-50 pointer-events-none'
			: ''}"
		onclick={() => onSelectTool?.('hook')}
	>
		<div class="flex justify-between items-center text-[10px] font-nautical font-bold mb-1 px-0.5">
			<span class="flex items-center gap-1.5 text-stone-200">
				<span class="text-xs">🪝</span> Salvage Hook
				<span class="text-[9px] text-cyan-400/70 font-mono">[2]</span>
			</span>
			<span
				class="text-[9px] font-pirate tracking-wider px-1.5 py-0.2 rounded border"
				class:text-cyan-300={hookCooldownMs <= 0}
				class:border-cyan-600={hookCooldownMs <= 0}
				class:bg-cyan-950={hookCooldownMs <= 0}
				class:text-stone-300={hookCooldownMs > 0}
				class:border-stone-600={hookCooldownMs > 0}
				class:bg-stone-900={hookCooldownMs > 0}
			>
				{hookCooldownMs <= 0
					? activeTool === 'hook'
						? 'ACTIVE ⚓'
						: 'PRIMED'
					: `${(hookCooldownMs / 1000).toFixed(1)}s`}
			</span>
		</div>

		<!-- Hemp Rope / Chain Tension Meter -->
		<div
			class="w-full bg-[#121318] h-2.5 rounded-full overflow-hidden p-0.5 border border-[#3f404d] shadow-inner"
		>
			<div
				class="h-full rounded-full transition-all duration-75"
				class:bg-gradient-to-r={true}
				class:from-stone-500={hookCooldownMs > 0}
				class:to-amber-700={hookCooldownMs > 0}
				class:from-cyan-500={hookCooldownMs <= 0}
				class:to-sky-300={hookCooldownMs <= 0}
				style="width: {hookPct}%; box-shadow: {hookCooldownMs <= 0
					? '0 0 8px rgba(56, 189, 248, 0.6)'
					: 'none'};"
			></div>
		</div>
	</button>

	<!-- Field Hull Repair Station -->
	<button
		type="button"
		class="text-left w-full p-1.5 rounded-lg transition-all duration-150 border {repairCooldownMs > 0
			? 'border-emerald-900 bg-emerald-950/20'
			: hp < maxHp && woodCount > 0
				? 'border-emerald-500/80 bg-emerald-950/40 ring-1 ring-emerald-400/40 hover:bg-emerald-900/50 cursor-pointer'
				: 'border-transparent opacity-60 hover:bg-stone-800/40'}"
		onclick={() => onRepair?.()}
		title="Repair Hull (R): Consumes 1 Wood to restore 10 HP"
	>
		<div class="flex justify-between items-center text-[10px] font-nautical font-bold mb-1 px-0.5">
			<span class="flex items-center gap-1.5 text-stone-200">
				<span class="text-xs">🔨</span> Field Repair
				<span class="text-[9px] text-emerald-400/80 font-mono">[R]</span>
			</span>
			<span
				class="text-[9px] font-pirate tracking-wider px-1.5 py-0.2 rounded border"
				class:text-emerald-300={repairCooldownMs <= 0 && hp < maxHp && woodCount > 0}
				class:border-emerald-600={repairCooldownMs <= 0 && hp < maxHp && woodCount > 0}
				class:bg-emerald-950={repairCooldownMs <= 0 && hp < maxHp && woodCount > 0}
				class:text-stone-400={hp >= maxHp || woodCount <= 0 || repairCooldownMs > 0}
				class:border-stone-700={hp >= maxHp || woodCount <= 0 || repairCooldownMs > 0}
				class:bg-stone-900={hp >= maxHp || woodCount <= 0 || repairCooldownMs > 0}
			>
				{#if repairCooldownMs > 0}
					{(repairCooldownMs / 1000).toFixed(1)}s
				{:else if hp >= maxHp}
					FULL
				{:else if woodCount <= 0}
					NO WOOD
				{:else}
					REPAIR (+10)
				{/if}
			</span>
		</div>

		<!-- Repair Progress / Cooldown Trench -->
		<div
			class="w-full bg-[#121318] h-2.5 rounded-full overflow-hidden p-0.5 border border-[#3f404d] shadow-inner"
		>
			<div
				class="h-full rounded-full transition-all duration-75"
				class:bg-gradient-to-r={true}
				class:from-stone-600={repairCooldownMs > 0}
				class:to-stone-400={repairCooldownMs > 0}
				class:from-emerald-500={repairCooldownMs <= 0}
				class:to-teal-300={repairCooldownMs <= 0}
				style="width: {repairPct}%; box-shadow: {repairCooldownMs <= 0 && hp < maxHp && woodCount > 0
					? '0 0 8px rgba(52, 211, 153, 0.6)'
					: 'none'};"
			></div>
		</div>
	</button>
</NauticalPanel>
