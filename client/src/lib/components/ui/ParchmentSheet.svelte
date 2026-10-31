<script lang="ts">
	import type { Snippet } from 'svelte';
	import BrassRivets from './BrassRivets.svelte';

	interface Props {
		class?: string;
		rivets?: boolean;
		rivetOffset?: 'xs' | 'sm' | 'md' | 'lg';
		children?: Snippet;
	}

	let {
		class: className = '',
		rivets = false,
		rivetOffset = 'sm',
		children
	}: Props = $props();
</script>

<div class="bg-parchment-sheet rounded-lg p-2 shadow-inner border border-[#c4a06d] relative {className}">
	{#if rivets}
		<BrassRivets offset={rivetOffset} />
	{/if}
	{@render children?.()}
</div>
