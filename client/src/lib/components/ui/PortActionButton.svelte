<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		variant?: 'gold' | 'wood' | 'emerald' | 'danger';
		disabled?: boolean;
		class?: string;
		onclick?: () => void;
		children?: Snippet;
	}

	let {
		variant = 'wood',
		disabled = false,
		class: className = '',
		onclick,
		children
	}: Props = $props();

	const variants = {
		gold: 'bg-amber-600 hover:bg-amber-500 text-slate-950 border-amber-400 font-bold shadow-md active:scale-95',
		wood: 'bg-amber-900 hover:bg-amber-800 text-amber-100 border-amber-700/60 shadow-sm active:scale-95',
		emerald:
			'bg-emerald-800 hover:bg-emerald-700 text-emerald-100 border-emerald-600/60 shadow-sm active:scale-95',
		danger:
			'bg-rose-900 hover:bg-rose-800 text-rose-100 border-rose-700/60 shadow-sm active:scale-95'
	};
</script>

<button
	type="button"
	{disabled}
	{onclick}
	class="px-3 py-1.5 rounded-lg border text-xs font-nautical transition-all disabled:opacity-40 disabled:cursor-not-allowed disabled:scale-100 cursor-pointer {variants[
		variant
	]} {className}"
>
	{@render children?.()}
</button>
