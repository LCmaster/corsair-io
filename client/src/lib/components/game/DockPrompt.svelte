<script lang="ts">
	import type { IslandData } from '$lib/network/decoders';

	interface Props {
		island: IslandData | null;
		isDocked: boolean;
		inCombat: boolean;
		combatLockoutSec?: number;
		channelRemaining?: number;
		onToggleDock: () => void;
	}

	let {
		island = null,
		isDocked = false,
		inCombat = false,
		combatLockoutSec = 0,
		channelRemaining = 0,
		onToggleDock
	}: Props = $props();

	// Channel Progress from 0.0 to 1.0 (over 3.0 seconds)
	let channelProgress = $derived(
		channelRemaining > 0 ? Math.max(0, Math.min(1.0, (3.0 - channelRemaining) / 3.0)) : 0
	);

	// Circular SVG Progress calculation (radius = 32, circumference = 2 * PI * 32 = 201.06)
	const strokeCircumference = 2 * Math.PI * 32;
	let strokeOffset = $derived(strokeCircumference * (1 - channelProgress));
</script>

{#if channelRemaining > 0}
	<!-- Dropping Anchor Channeling Countdown Center HUD -->
	<div
		class="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-40 pointer-events-auto select-none flex flex-col items-center animate-fade-in"
	>
		<div
			class="bg-wood-panel relative rounded-2xl p-6 shadow-2xl flex flex-col items-center space-y-3 border-2 border-amber-400 bg-gradient-to-b from-[#2e190e] via-[#3a200f] to-[#1a0e07] text-amber-50 min-w-[280px]"
		>
			<!-- Decorative Brass Rivets -->
			<div class="brass-rivet absolute top-2 left-2"></div>
			<div class="brass-rivet absolute top-2 right-2"></div>
			<div class="brass-rivet absolute bottom-2 left-2"></div>
			<div class="brass-rivet absolute bottom-2 right-2"></div>

			<!-- Circular Progress Meter with Anchor Center -->
			<div class="relative w-20 h-20 flex items-center justify-center">
				<svg class="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
					<!-- Track Circle -->
					<circle
						cx="40"
						cy="40"
						r="32"
						stroke="rgba(120, 53, 15, 0.4)"
						stroke-width="6"
						fill="transparent"
					/>
					<!-- Animated Progress Arc -->
					<circle
						cx="40"
						cy="40"
						r="32"
						stroke="#f59e0b"
						stroke-width="6"
						stroke-linecap="round"
						stroke-dasharray={strokeCircumference}
						stroke-dashoffset={strokeOffset}
						fill="transparent"
						class="transition-all duration-75"
					/>
				</svg>
				<span class="absolute text-2xl filter drop-shadow">⚓</span>
			</div>

			<!-- Title & Live Seconds -->
			<div class="text-center">
				<h3 class="font-nautical font-black text-amber-300 text-lg tracking-wider uppercase">
					Dropping Anchor...
				</h3>
				<div class="font-mono text-2xl font-black text-amber-400 mt-0.5">
					{channelRemaining.toFixed(1)}s
				</div>
				<p class="text-[11px] text-amber-200/70 font-serif italic mt-1">
					Sails furling • Securing vessel
				</p>
			</div>

			<!-- Cancel Channel Action -->
			<button
				type="button"
				class="mt-1 px-4 py-1.5 bg-black/40 hover:bg-black/60 border border-amber-500/50 hover:border-amber-400 rounded-lg text-xs font-mono text-amber-300 transition-colors cursor-pointer"
				onclick={onToggleDock}
			>
				Press [E] or Click to Cancel
			</button>
		</div>
	</div>
{:else if isDocked}
	<!-- Moored in Safe Harbor Banner -->
	<div
		class="fixed top-16 left-1/2 -translate-x-1/2 z-30 pointer-events-auto select-none flex flex-col items-center animate-fade-in"
	>
		<div
			class="bg-wood-panel relative rounded-2xl px-6 py-3 shadow-2xl flex items-center space-x-4 border-2 border-amber-500/80 bg-gradient-to-r from-[#2a170b] via-[#3a200f] to-[#2a170b]"
		>
			<!-- Decorative Brass Rivets -->
			<div class="brass-rivet absolute top-1.5 left-1.5"></div>
			<div class="brass-rivet absolute top-1.5 right-1.5"></div>
			<div class="brass-rivet absolute bottom-1.5 left-1.5"></div>
			<div class="brass-rivet absolute bottom-1.5 right-1.5"></div>

			<!-- Anchor Icon -->
			<div class="text-3xl filter drop-shadow-md">⚓</div>

			<!-- Info Text -->
			<div class="flex flex-col">
				<div class="flex items-center space-x-2">
					<span class="font-nautical font-black text-amber-300 text-base tracking-wide uppercase">
						Moored at {island?.name ?? 'Port'}
					</span>
					<span
						class="px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/60 text-[10px] text-emerald-300 font-bold tracking-wider"
					>
						🛡️ Safe Harbor Protected
					</span>
				</div>
				<span class="text-stone-300 text-xs font-serif italic mt-0.5">
					Sails furled • Immune to cannon fire • Weapons secured
				</span>
			</div>

			<!-- Cast Off Button -->
			<button
				type="button"
				class="ml-4 px-4 py-2 bg-gradient-to-b from-amber-600 to-amber-800 hover:from-amber-500 hover:to-amber-700 active:scale-95 text-amber-100 font-nautical font-bold rounded-lg border border-amber-400/80 shadow-md transition-all cursor-pointer flex items-center space-x-1.5 text-sm"
				onclick={onToggleDock}
			>
				<span class="bg-black/40 px-1.5 py-0.5 rounded text-[11px] font-mono text-amber-200">E</span>
				<span>Cast Off</span>
			</button>
		</div>
	</div>
{:else if island}
	<!-- Approaching Island Docking Perimeter -->
	<div
		class="fixed bottom-24 left-1/2 -translate-x-1/2 z-30 pointer-events-auto select-none animate-bounce-subtle"
	>
		{#if inCombat || combatLockoutSec > 0}
			<!-- Combat Lockout Pill with Live Countdown -->
			<div
				class="bg-[#1f0d0d] border-2 border-red-600/80 rounded-xl px-5 py-2.5 shadow-2xl flex items-center space-x-3 text-red-200"
			>
				<span class="text-xl animate-pulse">⚔️</span>
				<div class="flex flex-col text-left">
					<div class="flex items-center space-x-2">
						<span class="font-nautical font-bold text-red-400 text-sm tracking-wide">
							Safe Harbor Locked
						</span>
						{#if combatLockoutSec > 0}
							<span
								class="px-1.5 py-0.2 bg-red-950 border border-red-500/60 rounded font-mono text-[11px] font-bold text-red-300"
							>
								{combatLockoutSec.toFixed(1)}s
							</span>
						{/if}
					</div>
					<span class="text-[11px] text-red-300/80">
						Cannot dock while in combat (10s Last-Hit rule)
					</span>
				</div>
			</div>
		{:else}
			<!-- Ready to Dock Button / Pill -->
			<button
				type="button"
				class="bg-wood-panel relative rounded-xl px-5 py-2.5 shadow-2xl flex items-center space-x-3 border-2 border-amber-400 hover:border-amber-300 active:scale-95 text-amber-50 cursor-pointer transition-transform hover:shadow-amber-500/20 hover:shadow-lg"
				onclick={onToggleDock}
			>
				<!-- Brass Rivets -->
				<div class="brass-rivet absolute top-1 left-1"></div>
				<div class="brass-rivet absolute top-1 right-1"></div>
				<div class="brass-rivet absolute bottom-1 left-1"></div>
				<div class="brass-rivet absolute bottom-1 right-1"></div>

				<span class="text-2xl filter drop-shadow">⚓</span>
				<div class="flex flex-col text-left">
					<span class="font-nautical font-black text-amber-300 text-sm tracking-wide uppercase">
						Dock at {island.name}
					</span>
					<span class="text-[11px] text-amber-200/80 font-serif italic">
						Enter safe harbor protection
					</span>
				</div>
				<span
					class="ml-2 px-2.5 py-1 bg-[#1a0e07] border border-amber-500/60 rounded-md font-mono text-xs text-amber-300 font-bold shadow-inner"
				>
					[E]
				</span>
			</button>
		{/if}
	</div>
{/if}

<style>
	@keyframes fadeIn {
		from {
			opacity: 0;
			transform: translate(-50%, -10px);
		}
		to {
			opacity: 1;
			transform: translate(-50%, 0);
		}
	}
	.animate-fade-in {
		animation: fadeIn 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards;
	}

	@keyframes bounceSubtle {
		0%,
		100% {
			transform: translate(-50%, 0);
		}
		50% {
			transform: translate(-50%, -4px);
		}
	}
	.animate-bounce-subtle {
		animation: bounceSubtle 2.5s ease-in-out infinite;
	}
</style>
