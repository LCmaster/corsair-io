<script lang="ts">
	import { onMount, onDestroy } from 'svelte';

	interface Props {
		onRespawn: () => void;
		onReturnToLobby: () => void;
		countdownSeconds?: number;
	}

	let { onRespawn, onReturnToLobby, countdownSeconds = 10 }: Props = $props();

	let secondsLeft = $state(10);
	let timer: ReturnType<typeof setInterval> | null = null;

	onMount(() => {
		secondsLeft = countdownSeconds;
		timer = setInterval(() => {
			secondsLeft -= 1;
			if (secondsLeft <= 0) {
				if (timer) {
					clearInterval(timer);
					timer = null;
				}
				onRespawn();
			}
		}, 1000);

		const handleKeyDown = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				onReturnToLobby();
			}
		};

		window.addEventListener('keydown', handleKeyDown);
		return () => {
			window.removeEventListener('keydown', handleKeyDown);
		};
	});

	onDestroy(() => {
		if (timer) {
			clearInterval(timer);
			timer = null;
		}
	});
</script>

<div class="death-overlay" role="dialog" aria-modal="true" aria-labelledby="death-title">
	<div class="vignette"></div>

	<div class="death-container">
		<!-- Skull & Crossed Cutlasses Emblem -->
		<div class="skull-emblem" aria-hidden="true">
			<svg viewBox="0 0 100 100" class="skull-svg">
				<!-- Crossed Bones -->
				<line
					x1="15"
					y1="85"
					x2="85"
					y2="15"
					stroke="#7f1d1d"
					stroke-width="8"
					stroke-linecap="round"
				/>
				<line
					x1="85"
					y1="85"
					x2="15"
					y2="15"
					stroke="#7f1d1d"
					stroke-width="8"
					stroke-linecap="round"
				/>
				<circle cx="15" cy="85" r="7" fill="#991b1b" />
				<circle cx="85" cy="15" r="7" fill="#991b1b" />
				<circle cx="85" cy="85" r="7" fill="#991b1b" />
				<circle cx="15" cy="15" r="7" fill="#991b1b" />
				<!-- Skull Base -->
				<circle cx="50" cy="46" r="28" fill="#1c1917" stroke="#dc2626" stroke-width="3" />
				<!-- Eye Sockets -->
				<ellipse cx="40" cy="45" rx="6" ry="8" fill="#ef4444" />
				<ellipse cx="60" cy="45" rx="6" ry="8" fill="#ef4444" />
				<!-- Teeth/Jaw -->
				<rect
					x="42"
					y="65"
					width="16"
					height="12"
					rx="2"
					fill="#1c1917"
					stroke="#dc2626"
					stroke-width="2"
				/>
				<line x1="47" y1="65" x2="47" y2="77" stroke="#dc2626" stroke-width="1.5" />
				<line x1="53" y1="65" x2="53" y2="77" stroke="#dc2626" stroke-width="1.5" />
			</svg>
		</div>

		<h1 id="death-title" class="death-heading">YOU DIED</h1>
		<p class="death-flavor">Your ship lies claimed by Davy Jones' Locker</p>

		<!-- Countdown Section -->
		<div class="countdown-badge">
			<span class="countdown-label">You will respawn in</span>
			<span class="countdown-number">{Math.max(0, secondsLeft)}s</span>
		</div>

		<!-- Action Options -->
		<div class="actions">
			<button class="btn-respawn" onclick={onRespawn}> ⚔️ Respawn Now </button>
			<button class="btn-lobby" onclick={onReturnToLobby}>
				⚓ Return to Lobby <span class="kbd-hint">[ESC]</span>
			</button>
		</div>
	</div>
</div>

<style>
	.death-overlay {
		position: fixed;
		inset: 0;
		z-index: 9999;
		display: flex;
		align-items: center;
		justify-content: center;
		background: radial-gradient(
			circle at center,
			rgba(30, 10, 10, 0.88) 0%,
			rgba(5, 2, 2, 0.98) 100%
		);
		animation: fadeIn 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards;
		user-select: none;
	}

	.vignette {
		position: absolute;
		inset: 0;
		box-shadow: inset 0 0 140px rgba(0, 0, 0, 0.95);
		pointer-events: none;
	}

	.death-container {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		max-width: 520px;
		padding: 2.5rem 3rem;
		background: linear-gradient(180deg, #181111 0%, #0d0a0a 100%);
		border: 2px solid #7f1d1d;
		border-radius: 8px;
		box-shadow:
			0 0 50px rgba(185, 28, 28, 0.45),
			0 20px 40px rgba(0, 0, 0, 0.8);
		animation: slideUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards;
	}

	.skull-emblem {
		width: 88px;
		height: 88px;
		margin-bottom: 1rem;
		filter: drop-shadow(0 0 16px rgba(220, 38, 38, 0.6));
		animation: pulseGlow 2.5s ease-in-out infinite alternate;
	}

	.skull-svg {
		width: 100%;
		height: 100%;
	}

	.death-heading {
		font-family: 'Cinzel', 'Georgia', serif;
		font-size: 3.25rem;
		font-weight: 900;
		letter-spacing: 0.25em;
		margin: 0 0 0.5rem 0;
		color: #ef4444;
		text-shadow:
			0 0 25px rgba(239, 68, 68, 0.7),
			0 4px 8px rgba(0, 0, 0, 0.9);
	}

	.death-flavor {
		font-family: 'Cinzel', 'Georgia', serif;
		font-size: 1.05rem;
		font-style: italic;
		color: #a8a29e;
		margin: 0 0 1.75rem 0;
		letter-spacing: 0.05em;
	}

	.countdown-badge {
		display: flex;
		align-items: baseline;
		justify-content: center;
		gap: 0.5rem;
		padding: 0.75rem 1.5rem;
		margin-bottom: 2rem;
		background: rgba(127, 29, 29, 0.25);
		border: 1px solid rgba(220, 38, 38, 0.4);
		border-radius: 6px;
	}

	.countdown-label {
		font-family: 'Cinzel', 'Georgia', serif;
		font-size: 1.15rem;
		color: #e5e5e5;
	}

	.countdown-number {
		font-family: 'Cinzel', 'Georgia', serif;
		font-size: 1.6rem;
		font-weight: 800;
		color: #fef08a;
		text-shadow: 0 0 12px rgba(254, 240, 138, 0.5);
	}

	.actions {
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
		width: 100%;
	}

	button {
		font-family: 'Cinzel', 'Georgia', serif;
		font-size: 1rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		padding: 0.85rem 1.5rem;
		border-radius: 4px;
		cursor: pointer;
		transition: all 0.2s ease;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
	}

	.btn-respawn {
		background: linear-gradient(180deg, #b91c1c 0%, #7f1d1d 100%);
		border: 1px solid #f87171;
		color: #fef2f2;
		box-shadow: 0 4px 14px rgba(185, 28, 28, 0.4);
	}

	.btn-respawn:hover {
		background: linear-gradient(180deg, #dc2626 0%, #991b1b 100%);
		transform: translateY(-1px);
		box-shadow: 0 6px 18px rgba(220, 38, 38, 0.6);
	}

	.btn-lobby {
		background: rgba(28, 25, 23, 0.85);
		border: 1px solid #57534e;
		color: #d6d3d1;
	}

	.btn-lobby:hover {
		background: rgba(41, 37, 36, 0.95);
		border-color: #78716c;
		color: #fafaf9;
		transform: translateY(-1px);
	}

	.kbd-hint {
		font-size: 0.8rem;
		background: #292524;
		border: 1px solid #44403c;
		border-radius: 3px;
		padding: 0.15rem 0.4rem;
		color: #a8a29e;
	}

	@keyframes fadeIn {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes slideUp {
		from {
			opacity: 0;
			transform: translateY(20px) scale(0.96);
		}
		to {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	@keyframes pulseGlow {
		from {
			filter: drop-shadow(0 0 12px rgba(220, 38, 38, 0.4));
		}
		to {
			filter: drop-shadow(0 0 24px rgba(220, 38, 38, 0.85));
		}
	}
</style>
