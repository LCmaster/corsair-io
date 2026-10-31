<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		class?: string;
		children?: Snippet;
	}

	let { class: className = '', children }: Props = $props();
</script>

<div class="bg-parchment-sheet rounded-lg p-2 shadow-inner border border-[#c4a06d] {className}">
	{@render children?.()}
</div>
