<script lang="ts">
	interface Props {
		cannonReloadMs?: number;
		hookCooldownMs?: number;
	}

	let { cannonReloadMs = 0, hookCooldownMs = 0 }: Props = $props();

	// Standard cooldown totals (3000ms each)
	let cannonPct = $derived(Math.max(0, Math.min(100, (1 - cannonReloadMs / 3000) * 100)));
	let hookPct = $derived(Math.max(0, Math.min(100, (1 - hookCooldownMs / 3000) * 100)));
</script>

<div
	class="bg-slate-900/85 backdrop-blur-md border border-slate-700/60 rounded-xl p-3 shadow-xl flex flex-col space-y-2.5 min-w-[170px] select-none text-white pointer-events-auto"
>
	<!-- Cannon Reload Meter -->
	<div>
		<div
			class="flex justify-between items-center text-[10px] uppercase font-bold text-slate-400 mb-1"
		>
			<span>Broadsides [LMB / Space]</span>
			<span class:text-amber-400={cannonReloadMs <= 0} class:text-rose-400={cannonReloadMs > 0}>
				{cannonReloadMs <= 0 ? 'READY' : `${(cannonReloadMs / 1000).toFixed(1)}s`}
			</span>
		</div>
		<div class="w-full bg-slate-800 h-2 rounded-full overflow-hidden border border-slate-700">
			<div
				class="h-full transition-all duration-75"
				class:bg-amber-400={cannonReloadMs <= 0}
				class:bg-rose-500={cannonReloadMs > 0}
				style="width: {cannonPct}%;"
			></div>
		</div>
	</div>

	<!-- Hook Cooldown Meter -->
	<div>
		<div
			class="flex justify-between items-center text-[10px] uppercase font-bold text-slate-400 mb-1"
		>
			<span>Hook [Q / RMB]</span>
			<span class:text-cyan-400={hookCooldownMs <= 0} class:text-rose-400={hookCooldownMs > 0}>
				{hookCooldownMs <= 0 ? 'READY' : `${(hookCooldownMs / 1000).toFixed(1)}s`}
			</span>
		</div>
		<div class="w-full bg-slate-800 h-2 rounded-full overflow-hidden border border-slate-700">
			<div
				class="h-full transition-all duration-75"
				class:bg-cyan-400={hookCooldownMs <= 0}
				class:bg-indigo-500={hookCooldownMs > 0}
				style="width: {hookPct}%;"
			></div>
		</div>
	</div>
</div>
