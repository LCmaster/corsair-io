import {
	DEFAULT_SESSION,
	type SessionConfig,
	type IslandConfig,
	type SandbarConfig
} from './types';
import { calculateLocalFloorPrices, checkIslandOverlap } from './session';

export class EditorSession {
	public session: SessionConfig = $state(JSON.parse(JSON.stringify(DEFAULT_SESSION)));
	public selectedId: number | null = $state(1);
	public selectedType: 'island' | 'sandbar' | null = $state('island');
	public copyStatus = $state(false);
	public serverValidation: { valid: boolean; errors: string[] } | null = $state(null);
	public isValidating = $state(false);

	public floorPrices = $derived(calculateLocalFloorPrices(this.session));
	public localOverlaps = $derived(checkIslandOverlap(this.session));

	public selectedIsland = $derived(
		this.selectedType === 'island'
			? this.session.islands.find((i) => i.id === this.selectedId)
			: null
	);

	public selectedSandbar = $derived(
		this.selectedType === 'sandbar'
			? this.session.sandbars.find((s) => s.id === this.selectedId)
			: null
	);

	public selectEntity(type: 'island' | 'sandbar', id: number): void {
		this.selectedType = type;
		this.selectedId = id;
	}

	public addIsland(): void {
		const nextId = Math.max(0, ...this.session.islands.map((i) => i.id)) + 1;
		const newIsland: IslandConfig = {
			id: nextId,
			name: `Isle #${nextId}`,
			x: Math.round(this.session.worldSize / 2 + (Math.random() - 0.5) * 4000),
			z: Math.round(this.session.worldSize / 2 + (Math.random() - 0.5) * 4000),
			radius: 200,
			dockRadius: 400,
			catalog: [0, 1, 2],
			prices: { 0: 50, 1: 100, 2: 75 }
		};
		this.session.islands.push(newIsland);
		this.selectEntity('island', nextId);
	}

	public removeIsland(id: number): void {
		this.session.islands = this.session.islands.filter((i) => i.id !== id);
		if (this.selectedType === 'island' && this.selectedId === id) {
			this.selectedId = this.session.islands[0]?.id ?? null;
		}
	}

	public addSandbar(): void {
		const nextId = Math.max(0, ...this.session.sandbars.map((s) => s.id)) + 1;
		const newSandbar: SandbarConfig = {
			id: nextId,
			x: Math.round(this.session.worldSize / 2 + (Math.random() - 0.5) * 3000),
			z: Math.round(this.session.worldSize / 2 + (Math.random() - 0.5) * 3000),
			radius: 180
		};
		this.session.sandbars.push(newSandbar);
		this.selectEntity('sandbar', nextId);
	}

	public removeSandbar(id: number): void {
		this.session.sandbars = this.session.sandbars.filter((s) => s.id !== id);
		if (this.selectedType === 'sandbar' && this.selectedId === id) {
			this.selectedId = this.session.sandbars[0]?.id ?? null;
		}
	}

	public async validateWithServer(): Promise<void> {
		this.isValidating = true;
		try {
			const res = await fetch('/api/config/validate', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(this.session)
			});
			if (res.ok) {
				const data = (await res.json()) as {
					valid: boolean;
					errors?: Array<{ path?: string; message?: string }>;
				};
				this.serverValidation = {
					valid: data.valid,
					errors: data.errors?.map((e) => `${e.path ?? ''}: ${e.message ?? ''}`) ?? []
				};
			} else {
				this.serverValidation = {
					valid: false,
					errors: [`Server returned HTTP ${res.status}`]
				};
			}
		} catch (err: unknown) {
			this.serverValidation = {
				valid: false,
				errors: [
					`Server offline or unreachable: ${err instanceof Error ? err.message : String(err)}`
				]
			};
		} finally {
			this.isValidating = false;
		}
	}

	public exportJson(): void {
		const blob = new Blob([JSON.stringify(this.session, null, 2)], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = 'session.json';
		a.click();
		URL.revokeObjectURL(url);
	}

	public importJson(e: Event): void {
		const input = e.target as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;

		const reader = new FileReader();
		reader.onload = (event) => {
			try {
				const parsed = JSON.parse(event.target?.result as string);
				this.session = parsed;
				this.selectedId = this.session.islands[0]?.id ?? null;
				this.selectedType = 'island';
			} catch {
				alert('Invalid JSON file format');
			}
		};
		reader.readAsText(file);
	}

	public copyLaunchCommand(): void {
		if (typeof navigator !== 'undefined' && navigator.clipboard) {
			navigator.clipboard.writeText('make run ARGS="-config session.json"');
			this.copyStatus = true;
			setTimeout(() => (this.copyStatus = false), 2000);
		}
	}
}
