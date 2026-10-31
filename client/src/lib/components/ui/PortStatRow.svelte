<script lang="ts">
	interface Props {
		label: string;
		value: string | number;
		subvalue?: string;
		icon?: string;
		progress?: number; // 0.0 to 1.0
		progressColor?: string;
		class?: string;
	}

	let {
		label,
		value,
		subvalue,
		icon,
		progress,
		progressColor = 'bg-amber-600',
		class: className = ''
	}: Props = $props();
</script>

<div class="space-y-1 text-xs {className}">
	<div class="flex items-center justify-between">
		<span class="flex items-center space-x-1.5 font-serif text-stone-700">
			{#if icon}
				<span>{icon}</span>
			{/if}
			<span>{label}:</span>
		</span>
		<div class="space-x-1.5 font-mono font-bold text-amber-950">
			<span>{value}</span>
			{#if subvalue}
				<span class="text-[10px] text-stone-500 font-normal">({subvalue})</span>
			{/if}
		</div>
	</div>

	{#if progress !== undefined}
		<div class="w-full bg-stone-300 h-2 rounded-full overflow-hidden border border-amber-900/20">
			<div
				class="h-full transition-all duration-300 {progressColor}"
				style="width: {Math.max(0, Math.min(100, progress * 100))}%"
			></div>
		</div>
	{/if}
</div>
