<script lang="ts">
	import type { IslandData } from '$lib/network/decoders';

	interface Props {
		island: IslandData | null;
		isDocked: boolean;
		inCombat: boolean;
		onToggleDock: () => void;
	}

	let { island = null, isDocked = false, inCombat = false, onToggleDock }: Props = $props();
</script>

{#if isDocked}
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
		{#if inCombat}
			<!-- Combat Lockout Pill -->
			<div
				class="bg-[#1f0d0d] border-2 border-red-600/80 rounded-xl px-5 py-2.5 shadow-2xl flex items-center space-x-3 text-red-200"
			>
				<span class="text-xl">⚔️</span>
				<div class="flex flex-col">
					<span class="font-nautical font-bold text-red-400 text-sm tracking-wide">
						Safe Harbor Locked
					</span>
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
