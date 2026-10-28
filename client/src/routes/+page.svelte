<script lang="ts">
	import { connectionStore } from '$lib/stores/connection.js';
</script>

<svelte:head>
	<title>Corsair.io — 3D Multiplayer Naval Combat</title>
</svelte:head>

<div class="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
	<header
		class="border-b border-slate-800 bg-slate-900/60 px-6 py-4 flex items-center justify-between"
	>
		<div class="flex items-center space-x-3">
			<span class="text-xl font-bold tracking-wider text-amber-400">CORSAIR.IO</span>
			<span
				class="text-xs bg-amber-500/10 text-amber-400 border border-amber-500/20 px-2 py-0.5 rounded"
				>Milestone 1</span
			>
		</div>
		<div class="flex items-center space-x-4">
			<a
				href="/play"
				class="text-xs font-semibold px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors"
			>
				Play Game ⚔
			</a>
			<a
				href="/editor"
				class="text-xs font-semibold px-3 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
			>
				Session Config Editor ↗
			</a>
		</div>
	</header>

	<main class="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
		<h1 class="text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
			Sail. Fight. Trade.
		</h1>
		<p class="max-w-xl text-slate-400 text-sm sm:text-base">
			Authoritative 3D multiplayer naval combat sandbox with physical cannon stations, cooperative
			crewing, and high-stakes island commerce.
		</p>
		<div class="pt-4 flex flex-col sm:flex-row items-center gap-3">
			<a
				href="/play"
				class="px-6 py-3 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-base shadow-lg shadow-amber-500/20 transition-all transform hover:-translate-y-0.5"
			>
				⚔ Set Sail & Play
			</a>
			<a
				href="/editor"
				class="px-5 py-2.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium text-sm border border-slate-700 transition-colors"
			>
				Session Config Editor
			</a>
			<a
				href="http://localhost:8080/api/health"
				target="_blank"
				class="px-5 py-2.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium text-sm border border-slate-700 transition-colors"
			>
				Check Server Health (/api/health)
			</a>
		</div>
	</main>

	<footer class="border-t border-slate-900 py-4 px-6 text-center text-xs text-slate-600">
		Connection Status: {$connectionStore.state} | Built with SvelteKit + Three.js + Authoritative Go backend
	</footer>
</div>
