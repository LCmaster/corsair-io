<script lang="ts">
	import type { EditorSession } from '$lib/editor/EditorSession.svelte';

	interface Props {
		editor: EditorSession;
	}

	let { editor }: Props = $props();
</script>

<header
	class="border-b border-slate-800 bg-slate-950/80 px-6 py-4 flex items-center justify-between"
>
	<div class="flex items-center space-x-4">
		<a href="/" class="text-xl font-bold tracking-wider text-amber-400 hover:text-amber-300">
			CORSAIR.IO
		</a>
		<span class="text-slate-600">/</span>
		<span class="text-sm font-medium text-slate-300">Session Config Editor (M0)</span>
	</div>

	<div class="flex items-center space-x-3">
		<button
			type="button"
			class="px-3 py-1.5 text-xs font-semibold rounded bg-indigo-600 hover:bg-indigo-500 text-white shadow"
			onclick={() => editor.validateWithServer()}
			disabled={editor.isValidating}
		>
			{editor.isValidating ? 'Validating...' : 'Validate with Server'}
		</button>

		<button
			type="button"
			class="px-3 py-1.5 text-xs font-semibold rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
			onclick={() => editor.exportJson()}
		>
			Export session.json
		</button>

		<label
			class="px-3 py-1.5 text-xs font-semibold rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
		>
			Import JSON
			<input type="file" accept=".json" class="hidden" onchange={(e) => editor.importJson(e)} />
		</label>

		<button
			type="button"
			class="px-3 py-1.5 text-xs font-semibold rounded bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold"
			onclick={() => editor.copyLaunchCommand()}
		>
			{editor.copyStatus ? 'Copied!' : 'Copy Launch Command'}
		</button>
	</div>
</header>
