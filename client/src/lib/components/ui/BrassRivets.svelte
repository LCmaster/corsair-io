<script lang="ts">
	interface Props {
		offset?: 'xs' | 'sm' | 'md' | 'lg';
		opacity?: string;
		class?: string;
	}

	let { offset = 'sm', opacity = '', class: className = '' }: Props = $props();

	const offsets = {
		xs: { tl: 'top-1 left-1', tr: 'top-1 right-1', bl: 'bottom-1 left-1', br: 'bottom-1 right-1' },
		sm: {
			tl: 'top-1.5 left-1.5',
			tr: 'top-1.5 right-1.5',
			bl: 'bottom-1.5 left-1.5',
			br: 'bottom-1.5 right-1.5'
		},
		md: { tl: 'top-2 left-2', tr: 'top-2 right-2', bl: 'bottom-2 left-2', br: 'bottom-2 right-2' },
		lg: {
			tl: 'top-2.5 left-2.5',
			tr: 'top-2.5 right-2.5',
			bl: 'bottom-2.5 left-2.5',
			br: 'bottom-2.5 right-2.5'
		}
	};
</script>

<div class="brass-rivet absolute {offsets[offset].tl} {opacity} {className}"></div>
<div class="brass-rivet absolute {offsets[offset].tr} {opacity} {className}"></div>
<div class="brass-rivet absolute {offsets[offset].bl} {opacity} {className}"></div>
<div class="brass-rivet absolute {offsets[offset].br} {opacity} {className}"></div>
