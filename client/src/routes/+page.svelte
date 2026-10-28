<script lang="ts">
	import { connectionStore } from '$lib/stores/connection.js';
</script>

<svelte:head>
	<title>Corsair.io — Pirate Adventure & 3D Naval Combat</title>
</svelte:head>

<div
	class="min-h-screen bg-[#140a05] text-amber-50 flex flex-col font-nautical select-none relative overflow-y-auto"
>
	<!-- Top Bar / Ship Rigging Header -->
	<header
		class="bg-wood-dark border-b-2 border-[#5c351b] px-6 py-4 flex items-center justify-between shadow-xl relative z-10"
	>
		<div class="flex items-center space-x-3">
			<span class="text-2xl filter drop-shadow">🏴‍☠️</span>
			<span class="font-pirate text-3xl sm:text-4xl text-brass-gold tracking-wider">
				CORSAIR.IO
			</span>
			<span
				class="badge-brass text-[10px] font-pirate font-black uppercase px-2 py-0.5 rounded border border-[#8a5712] hidden sm:inline-block"
			>
				Carta Marina • M1
			</span>
		</div>
		<div class="flex items-center space-x-3 sm:space-x-4">
			<a href="/play" class="btn-pirate-gold text-xs sm:text-sm font-pirate px-4 py-2 rounded-lg">
				Set Sail ⚔
			</a>
			<a
				href="/editor"
				class="btn-pirate-wood text-xs sm:text-sm font-nautical font-bold px-3.5 py-2 rounded-lg hidden sm:inline-block"
			>
				Sea Chart Editor 🗺️
			</a>
		</div>
	</header>

	<!-- Main Pirate Haven -->
	<main
		class="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-6 relative z-10 my-auto"
	>
		<!-- Jolly Roger & Swords Crest -->
		<div class="flex items-center justify-center space-x-3">
			<span class="text-3xl sm:text-4xl filter drop-shadow">⚔️</span>
			<span class="text-5xl sm:text-6xl filter drop-shadow">☠️</span>
			<span class="text-3xl sm:text-4xl filter drop-shadow">⚔️</span>
		</div>

		<!-- Hero Title -->
		<div>
			<h1
				class="font-pirate text-5xl sm:text-7xl text-brass-gold tracking-wide drop-shadow-lg leading-tight"
			>
				Sail. Plunder. Trade.
			</h1>
			<p class="font-pirate text-xl sm:text-2xl text-amber-300/90 mt-1 tracking-wider">
				The High Seas Sandbox of the Caribbean
			</p>
		</div>

		<!-- Parchment Scroll Storyboard -->
		<div
			class="bg-parchment-sheet max-w-xl w-full rounded-2xl p-6 sm:p-8 border-4 border-[#c4a06d] shadow-2xl relative"
		>
			<!-- Corner Brass Rivets on Scroll -->
			<div class="brass-rivet absolute top-2.5 left-2.5"></div>
			<div class="brass-rivet absolute top-2.5 right-2.5"></div>
			<div class="brass-rivet absolute bottom-2.5 left-2.5"></div>
			<div class="brass-rivet absolute bottom-2.5 right-2.5"></div>

			<p class="font-parchment text-base sm:text-lg text-[#3f220d] leading-relaxed">
				Step aboard thy Sloop into an authentic authoritative 3D naval archipelago. Maneuver with
				authentic sail notches, broadside cannons primed with black powder, grapple floating cargo,
				and amass a fortune in golden doubloons!
			</p>

			<!-- Adventure Highlights -->
			<div
				class="grid grid-cols-3 gap-2 mt-5 pt-4 border-t border-[#caa56f] text-xs font-nautical font-black text-[#522c10]"
			>
				<div class="flex flex-col items-center">
					<span class="text-xl">🌊</span>
					<span class="mt-1">Infinite Seas</span>
				</div>
				<div class="flex flex-col items-center">
					<span class="text-xl">💣</span>
					<span class="mt-1">Gunpowder Broadsides</span>
				</div>
				<div class="flex flex-col items-center">
					<span class="text-xl">🪙</span>
					<span class="mt-1">Golden Booty</span>
				</div>
			</div>
		</div>

		<!-- Action CTA Buttons -->
		<div class="pt-2 flex flex-col sm:flex-row items-center gap-4">
			<a
				href="/play"
				class="btn-pirate-gold px-8 py-3.5 rounded-xl font-pirate text-2xl sm:text-3xl tracking-wider uppercase shadow-2xl flex items-center space-x-2"
			>
				<span>⚔ Set Sail & Plunder!</span>
			</a>
			<a
				href="/editor"
				class="btn-pirate-wood px-6 py-3 rounded-xl font-nautical font-bold text-sm sm:text-base border-2 border-[#744523]"
			>
				<span>🗺️ Cartographer's Desk</span>
			</a>
			<a
				href="http://localhost:8080/api/health"
				target="_blank"
				class="btn-pirate-wood px-5 py-3 rounded-xl font-nautical font-bold text-xs text-amber-200/80 border-2 border-[#5c351b]"
			>
				<span>⚓ Port Authority (/api/health)</span>
			</a>
		</div>
	</main>

	<!-- Footer -->
	<footer
		class="bg-wood-dark border-t-2 border-[#5c351b] py-3.5 px-6 text-center text-xs font-nautical text-amber-200/70 relative z-10"
	>
		<span>Anchor Status: <strong class="text-amber-300">{$connectionStore.state}</strong></span>
		<span class="mx-2">•</span>
		<span>Crafted with SvelteKit, Three.js, & Authoritative Go Server</span>
	</footer>
</div>
