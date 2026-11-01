<script lang="ts">
	import type { GameSession } from '$lib/game/session/GameSession.svelte';
	import Speedometer from '$lib/components/game/Speedometer.svelte';
	import Compass from '$lib/components/game/Compass.svelte';
	import Cooldowns from '$lib/components/game/Cooldowns.svelte';
	import CaptainBadge from '$lib/components/game/CaptainBadge.svelte';
	import Minimap from '$lib/components/game/Minimap.svelte';
	import WorldChart from '$lib/components/game/WorldChart.svelte';
	import DockPrompt from '$lib/components/game/DockPrompt.svelte';

	interface Props {
		session: GameSession;
	}

	let { session }: Props = $props();
</script>

<!-- Camera Mode Pill -->
<div class="absolute top-4 left-1/2 -translate-x-1/2 z-40">
	<button
		type="button"
		class="px-3.5 py-1.5 rounded-lg border-2 border-[#8d6e63] bg-[#2d1810]/85 hover:bg-[#432317] text-[#ffe0b2] hover:text-[#fff3e0] active:scale-95 transition-all text-xs font-nautical font-bold shadow-lg flex items-center space-x-2 cursor-pointer backdrop-blur-sm"
		onclick={() => session.toggleCamera()}
		title="Toggle Camera View between Chase and Tactical (C)"
	>
		<span>🎥</span>
		<span>{session.cameraMode === 'tactical' ? 'Tactical View [C]' : 'Chase View [C]'}</span>
	</button>
</div>

<!-- Server-Wide Golden Treasure Event Banner -->
{#if session.activeGoldenCrate}
	<div
		class="absolute top-14 left-1/2 -translate-x-1/2 z-35 pointer-events-none select-none flex flex-col items-center animate-bounce-subtle"
	>
		<div
			class="bg-gradient-to-r from-[#2a170b] via-[#4a2612] to-[#2a170b] px-4 py-1.5 rounded-xl border-2 border-amber-400 shadow-2xl flex items-center space-x-3 text-amber-100 backdrop-blur-md"
		>
			<span class="text-xl animate-pulse">👑</span>
			<div class="flex flex-col">
				<span class="font-nautical font-black text-amber-300 text-xs tracking-wide uppercase">
					A sunken treasure has surfaced!
				</span>
				<span class="text-amber-200/80 text-[10px] font-serif italic">
					Seek the <strong class="text-red-400 font-bold">Red X</strong> on Radar & Carta Marina [M]
				</span>
			</div>
			<span
				class="text-[11px] font-mono font-bold bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded border border-amber-500/40"
			>
				{session.activeGoldenCrate.value.toLocaleString()} Gold
			</span>
		</div>
	</div>
{/if}

<!-- Top Left: Captain Badge -->
<div class="absolute top-4 left-4 z-40">
	<CaptainBadge
		captainName={session.captainName || 'Captain'}
		gold={session.selfGold}
		wood={session.selfWood}
		hp={session.selfHp}
		maxHp={session.selfMaxHp}
		isDamageFlash={session.isDamageFlash}
	/>
</div>

<!-- Floating Loot & Repair Notifications -->
{#if session.lootNotifications.length > 0}
	<div
		class="fixed top-24 left-4 z-50 pointer-events-none flex flex-col space-y-1.5 animate-fade-in select-none"
	>
		{#each session.lootNotifications as notif (notif.id)}
			<div
				class="px-3.5 py-1.5 rounded-xl border font-nautical font-black text-xs shadow-2xl flex items-center space-x-2 animate-bounce-subtle {notif.isRepair
					? 'bg-gradient-to-r from-[#0d2818] via-[#164223] to-[#081c10] border-emerald-400 text-emerald-100'
					: notif.isWarning
						? 'bg-gradient-to-r from-[#3f0f0f] via-[#521515] to-[#260606] border-rose-500 text-rose-100'
						: 'bg-gradient-to-r from-[#2e190e] via-[#432317] to-[#1a0e07] border-amber-400 text-amber-100'}"
			>
				<span class="text-base">{notif.isRepair ? '🔨' : notif.isWarning ? '⚠️' : '🪙'}</span>
				<span
					class="{notif.isRepair
						? 'text-emerald-300'
						: notif.isWarning
							? 'text-rose-300'
							: 'text-amber-300'} font-mono font-bold text-xs"
				>
					{notif.text}
				</span>
			</div>
		{/each}
	</div>
{/if}

<!-- Top Right: Minimap -->
<div class="absolute top-4 right-4 z-40">
	<Minimap
		entityStore={session.entityStore}
		selfPos={session.selfPos}
		selfHeading={session.selfHeading}
	/>
</div>

<!-- Bottom Left: Speedometer & Compass -->
<div class="absolute bottom-4 left-4 z-40 flex items-end space-x-3">
	<Speedometer
		speed={session.selfSpeed}
		throttle={session.selfThrottle}
		rudder={session.selfRudder}
	/>
	<Compass heading={session.selfHeading} />
</div>

<!-- Bottom Right: Cooldowns & Active Tool Toggle -->
<div class="absolute bottom-4 right-4 z-40">
	<Cooldowns
		cannonReloadMs={session.cannonCooldownMs}
		hookCooldownMs={session.hookCooldownMs}
		repairCooldownMs={session.repairCooldownMs}
		woodCount={session.selfWood}
		hp={session.selfHp}
		maxHp={session.selfMaxHp}
		activeTool={session.activeTool}
		isDocked={session.isDocked}
		onSelectTool={(tool) => session.setTool(tool)}
		onRepair={() => session.triggerRepair()}
	/>
</div>

<!-- Full-World Carta Marina Overlay (Toggled via M) -->
<WorldChart
	entityStore={session.entityStore}
	selfPos={session.selfPos}
	selfHeading={session.selfHeading}
	isOpen={session.chartOpen}
/>

<!-- Safe Harbor Docking Banner / Prompt -->
<DockPrompt
	island={session.nearbyIsland}
	isDocked={session.isDocked}
	inCombat={session.inCombat}
	combatLockoutSec={session.combatLockoutRemaining}
	channelRemaining={session.dockingChannelRemaining}
	onToggleDock={() => session.handleToggleDock()}
/>

<!-- Controls Hint Wooden Placard -->
<div
	class="absolute bottom-4 left-1/2 -translate-x-1/2 z-40 pointer-events-none hidden sm:flex items-center space-x-3 bg-wood-dark px-4 py-1.5 rounded-lg border-2 border-[#5c351b] text-[11px] font-nautical text-amber-100 shadow-xl"
>
	<span class="brass-rivet inline-block"></span>
	<span><strong class="text-amber-300">W/S</strong> Sails</span>
	<span class="text-amber-600">•</span>
	<span><strong class="text-amber-300">A/D</strong> Rudder</span>
	<span class="text-amber-600">•</span>
	<span><strong class="text-amber-300">E</strong> Dock</span>
	<span class="text-amber-600">•</span>
	<span><strong class="text-amber-300">1 / 2</strong> Tool</span>
	<span class="text-amber-600">•</span>
	<span><strong class="text-amber-300">LMB / Space</strong> Action</span>
	<span class="text-amber-600">•</span>
	<span><strong class="text-amber-300">C</strong> Camera</span>
	<span class="text-amber-600">•</span>
	<span><strong class="text-amber-300">M</strong> Carta</span>
	<span class="brass-rivet inline-block"></span>
</div>
