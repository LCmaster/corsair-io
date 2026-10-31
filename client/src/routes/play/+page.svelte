<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { GameSession } from '$lib/game/session/GameSession.svelte';
	import { soundEngine } from '$lib/game/audio/AudioController';
	import GameCanvas from '$lib/components/game/GameCanvas.svelte';
	import GameHUD from '$lib/components/game/GameHUD.svelte';
	import IslandPortModal from '$lib/components/game/IslandPortModal.svelte';
	import DeathScreenModal from '$lib/components/game/DeathScreenModal.svelte';
	import NauticalPanel from '$lib/components/ui/NauticalPanel.svelte';
	import ParchmentSheet from '$lib/components/ui/ParchmentSheet.svelte';

	const session = new GameSession();

	onMount(() => {
		const savedName = localStorage.getItem('corsair_captain_name');
		if (savedName) {
			session.init(savedName);
		}

		session.registerCallback('onBroadsideFired', (_yaw, _dist, side) => {
			soundEngine.playCannonBlast(side === 'port' ? -0.4 : 0.4);
		});
		session.registerCallback('onCannonHit', () => {
			soundEngine.playWoodImpact();
		});
		session.registerCallback('onSalvageReeled', () => {
			soundEngine.playGoldChime();
		});
		session.registerCallback('onSalvageMissed', () => {
			soundEngine.playWaterSplash();
		});
	});

	onDestroy(() => {
		session.disconnect();
	});
</script>

<svelte:head>
	<title>Play Corsair.io — Authoritative 3D Naval Combat</title>
</svelte:head>

<div
	class="relative w-screen h-screen overflow-hidden bg-slate-950 font-sans select-none"
	style="width: 100vw; height: 100vh; position: relative; overflow: hidden;"
>
	<!-- Three.js Canvas Viewport -->
	<GameCanvas {session} />

	<!-- Embark / Commission Scroll Modal -->
	{#if !session.embarked}
		<div
			class="absolute inset-0 bg-[#0d0703]/85 backdrop-blur-md flex items-center justify-center p-4 z-50 select-none"
		>
			<NauticalPanel
				variant="modal"
				rivetOffset="lg"
				class="p-6 sm:p-8 max-w-md w-full items-center text-center"
			>
				<!-- Parchment Commission Scroll -->
				<ParchmentSheet class="w-full rounded-xl p-5 sm:p-6 border-2 flex flex-col items-center">
					<div class="flex items-center justify-center space-x-2 mb-1">
						<span class="text-2xl filter drop-shadow">⚔️</span>
						<span class="text-3xl filter drop-shadow">📜</span>
						<span class="text-2xl filter drop-shadow">⚔️</span>
					</div>

					<h2
						class="font-pirate text-3xl sm:text-4xl text-[#4a230c] tracking-wide drop-shadow-sm leading-tight"
					>
						Captain's Commission
					</h2>
					<p class="font-parchment italic text-xs sm:text-sm text-[#663e1e] mt-1 mb-5 max-w-xs">
						Swear thy name upon the Carta Marina to take command of a Sloop upon the high seas.
					</p>

					{#if session.errorMessage}
						<div
							class="w-full bg-rose-100 border border-rose-400 text-rose-900 text-xs py-2 px-3 rounded-lg mb-4 font-nautical font-semibold"
						>
							{session.errorMessage}
						</div>
					{/if}

					<form
						onsubmit={(e) => {
							e.preventDefault();
							session.embark();
						}}
						class="w-full flex flex-col space-y-4"
					>
						<div class="text-left">
							<label
								for="captain-input"
								class="text-xs font-nautical font-black uppercase text-[#4a230c] tracking-wider block mb-1"
							>
								Captain's Moniker
							</label>
							<input
								id="captain-input"
								type="text"
								bind:value={session.captainName}
								placeholder="e.g. Captain Jack"
								maxlength="16"
								disabled={session.isConnecting}
								class="w-full px-4 py-2.5 rounded-lg bg-[#fffcf2] border-2 border-[#b89562] text-[#2c1708] font-nautical font-bold text-sm focus:outline-none focus:border-[#d49b29] focus:ring-2 focus:ring-[#d49b29]/30 placeholder-[#aa8c64] transition-all"
							/>
						</div>

						<button
							type="submit"
							disabled={session.isConnecting || !session.captainName.trim()}
							class="btn-pirate-gold w-full py-3 rounded-xl font-pirate text-xl sm:text-2xl tracking-wider uppercase disabled:opacity-50 flex items-center justify-center space-x-2"
						>
							{#if session.isConnecting}
								<span>Charting Course...</span>
							{:else}
								<span>Set Sail! 🧭</span>
							{/if}
						</button>
					</form>
				</ParchmentSheet>

				<!-- Navigation Links -->
				<div
					class="mt-4 text-xs font-nautical text-amber-200/80 flex items-center space-x-4 tracking-wider"
				>
					<a href="/" class="hover:text-amber-300 underline transition-colors">Tavern (Main Menu)</a
					>
					<span>•</span>
					<a href="/editor" class="hover:text-amber-300 underline transition-colors"
						>Map Cartographer</a
					>
				</div>
			</NauticalPanel>
		</div>
	{/if}

	<!-- In-Game HUD (Only shown once embarked) -->
	{#if session.embarked}
		<GameHUD {session} />

		<!-- Island Port Ledger Window -->
		{#if session.isDocked}
			<IslandPortModal
				island={session.nearbyIsland}
				market={session.portMarketState}
				gold={session.selfGold}
				wood={session.selfWood}
				hp={session.selfHp}
				maxHp={session.selfMaxHp}
				onCastOff={() => session.handleToggleDock()}
				onAction={(type, id, qty) => session.handlePortAction(type, id, qty)}
			/>
		{/if}

		<!-- Death & Sinking Screen Modal with 10s Live Countdown -->
		{#if session.showDeathModal}
			<DeathScreenModal
				countdownSeconds={10}
				onRespawn={() => session.handleRespawn()}
				onReturnToLobby={() => session.handleReturnToLobby()}
			/>
		{/if}
	{/if}
</div>
