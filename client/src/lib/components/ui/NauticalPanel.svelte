<script lang="ts">
	import type { Snippet } from 'svelte';
	import BrassRivets from './BrassRivets.svelte';

	interface Props {
		variant?: 'wood' | 'gunpowder' | 'modal' | 'dark';
		rivetOffset?: 'xs' | 'sm' | 'md' | 'lg';
		rivets?: boolean;
		class?: string;
		children?: Snippet;
	}

	let {
		variant = 'wood',
		rivetOffset = 'sm',
		rivets = true,
		class: className = '',
		children
	}: Props = $props();

	const variantStyles = {
		wood: 'bg-wood-panel border-[#5c351b] text-amber-50',
		gunpowder: 'bg-gunpowder border-[#545564] text-stone-100',
		modal: 'bg-wood-panel border-[#5c351b] border-4 rounded-2xl',
		dark: 'bg-[#2d1810]/90 border-[#8d6e63] text-[#ffe0b2]'
	};
</script>

<div
	class="relative rounded-xl border-2 shadow-2xl flex flex-col {variantStyles[variant]} {className}"
>
	{#if rivets}
		<BrassRivets offset={rivetOffset} opacity={variant === 'gunpowder' ? 'opacity-80' : ''} />
	{/if}

	{@render children?.()}
</div>
