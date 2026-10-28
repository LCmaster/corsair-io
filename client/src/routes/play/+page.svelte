<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { EntityStore } from '$lib/game/entity_store';
	import { InputController, InputFlag } from '$lib/game/input';
	import { SceneManager } from '$lib/game/scene/SceneManager';
	import { calculateAimFromRay } from '$lib/game/aim';
	import { checkBroadsideArc } from '$lib/game/aim_arc';
	import { encodeCmdAuth, encodeCmdInput } from '$lib/network/messages';
	import { decodeServerMessage } from '$lib/network/decoders';

	import Speedometer from '$lib/components/game/Speedometer.svelte';
	import Compass from '$lib/components/game/Compass.svelte';
	import Cooldowns from '$lib/components/game/Cooldowns.svelte';
	import CaptainBadge from '$lib/components/game/CaptainBadge.svelte';
	import Minimap from '$lib/components/game/Minimap.svelte';

	let canvas: HTMLCanvasElement | null = $state(null);
	let sceneManager: SceneManager | null = null;
	let inputController = new InputController();
	let entityStore = new EntityStore();

	let socket: WebSocket | null = null;
	let inputInterval: number | null = null;

	// Embark State
	let embarked = $state(false);
	let isConnecting = $state(false);
	let captainName = $state('');
	let errorMessage = $state('');

	// Local Live Ship Pose for HUD
	let selfSpeed = $state(0);
	let selfHeading = $state(0);
	let selfThrottle = $state(0);
	let selfRudder = $state(0);
	let selfPos = $state({ x: 0, z: 0 });

	// Mouse screen position for raycast aiming [-1, 1]
	let mouseNormalized = { x: 0, y: 0 };

	// Weapon Cooldown Timers
	let cannonCooldownMs = $state(0);
	let hookCooldownMs = $state(0);

	onMount(() => {
		const savedName = localStorage.getItem('corsair_captain_name');
		if (savedName) {
			captainName = savedName;
		}

		window.addEventListener('keydown', onKeyDown);
		window.addEventListener('keyup', onKeyUp);
		window.addEventListener('mousemove', onMouseMove);
		window.addEventListener('blur', onBlur);
		window.addEventListener('resize', onResize);
	});

	onDestroy(() => {
		if (typeof window !== 'undefined') {
			window.removeEventListener('keydown', onKeyDown);
			window.removeEventListener('keyup', onKeyUp);
			window.removeEventListener('mousemove', onMouseMove);
			window.removeEventListener('blur', onBlur);
			window.removeEventListener('resize', onResize);
		}
		if (inputInterval !== null) {
			clearInterval(inputInterval);
		}
		if (socket) {
			socket.close();
		}
		sceneManager?.dispose();
	});

	async function embark() {
		errorMessage = '';
		const trimmed = captainName.trim();
		if (trimmed.length < 3 || trimmed.length > 16) {
			errorMessage = 'Captain name must be between 3 and 16 characters.';
			return;
		}

		isConnecting = true;
		try {
			localStorage.setItem('corsair_captain_name', trimmed);

			// 1. Acquire guest token
			const authRes = await fetch('/api/auth/guest', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name: trimmed })
			});

			if (!authRes.ok) {
				const err = await authRes.text();
				throw new Error(err || 'Failed to authenticate');
			}

			const { token } = await authRes.json();

			// 2. Open WebSocket
			const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
			const wsUrl = `${wsProtocol}//${window.location.host}/ws`;
			socket = new WebSocket(wsUrl);
			socket.binaryType = 'arraybuffer';

			socket.onopen = () => {
				// Send CmdAuth
				const authPacket = encodeCmdAuth({
					protocolVersion: 1,
					token
				});
				socket?.send(authPacket);
			};

			socket.onmessage = (event) => {
				const buffer = event.data as ArrayBuffer;
				const msg = decodeServerMessage(buffer);
				if (!msg) return;

				if (msg.type === 'welcome') {
					embarked = true;
					isConnecting = false;
					entityStore.setWorldSize(msg.worldSize);
					initGameScene();
				} else if (msg.type === 'worldSnapshot') {
					entityStore.applySnapshot(msg, performance.now());

					// Update HUD reactive variables
					if (msg.selfState) {
						selfSpeed = msg.selfState.speed;
						selfHeading = msg.selfState.yaw;
						selfPos = { x: msg.selfState.x, z: msg.selfState.z };
					}
				}
			};

			socket.onerror = () => {
				errorMessage = 'WebSocket connection error';
				isConnecting = false;
			};

			socket.onclose = () => {
				if (embarked) {
					errorMessage = 'Disconnected from server.';
					embarked = false;
				}
				isConnecting = false;
			};
		} catch (e: unknown) {
			errorMessage = e instanceof Error ? e.message : 'Error embarking';
			isConnecting = false;
		}
	}

	function initGameScene() {
		if (!canvas) return;

		sceneManager = new SceneManager({
			canvas,
			entityStore
		});

		// Trigger immediate layout sync
		onResize();
		requestAnimationFrame(() => {
			onResize();
		});

		// Sample inputs at 20 Hz and transmit to server
		inputInterval = window.setInterval(() => {
			if (!socket || socket.readyState !== WebSocket.OPEN) return;

			inputController.setCurrentSpeed(selfSpeed);

			const ray = sceneManager?.getCameraRay(mouseNormalized.x, mouseNormalized.y);
			const currentPos = sceneManager?.getSelfPosition() ?? { x: 0, z: 0 };

			const aim = ray
				? calculateAimFromRay(currentPos, ray, 180)
				: { aimYaw: selfHeading, aimPitchDist: 100, waterHitPoint: { x: 0, z: 0 } };

			const cmd = inputController.sampleCommand(aim);
			selfThrottle = cmd.throttle;
			selfRudder = cmd.rudder;
			sceneManager?.setSelfControls(cmd.rudder, cmd.throttle);

			const packet = encodeCmdInput({
				seq: cmd.seq,
				throttle: cmd.throttle,
				rudder: cmd.rudder,
				aimYaw: cmd.aimYaw,
				aimPitchDist: cmd.aimPitchDist,
				flags: cmd.flags
			});

			cannonCooldownMs = Math.max(0, cannonCooldownMs - 50);
			hookCooldownMs = Math.max(0, hookCooldownMs - 50);

			socket.send(packet);
		}, 50);
	}

	function onKeyDown(e: KeyboardEvent) {
		if (!embarked) return;
		inputController.handleKeyDown(e.code);

		if (e.code === 'Space') {
			triggerFire();
		} else if (e.code === 'KeyQ') {
			triggerHook();
		}
	}

	function onKeyUp(e: KeyboardEvent) {
		if (!embarked) return;
		inputController.handleKeyUp(e.code);
	}

	function onMouseMove(e: MouseEvent) {
		if (!canvas) return;
		const rect = canvas.getBoundingClientRect();
		mouseNormalized.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
		mouseNormalized.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
	}

	function onBlur() {
		inputController.reset();
	}

	function onResize() {
		if (canvas && sceneManager) {
			sceneManager.handleResize(canvas.clientWidth, canvas.clientHeight);
		}
	}

	function triggerFire() {
		if (cannonCooldownMs > 0) return;
		const ray = sceneManager?.getCameraRay(mouseNormalized.x, mouseNormalized.y);
		const currentPos = sceneManager?.getSelfPosition() ?? { x: 0, z: 0 };
		if (!ray) return;

		const aim = calculateAimFromRay(currentPos, ray, 180);
		const arc = checkBroadsideArc(selfHeading, aim.aimYaw);

		if (arc.valid) {
			cannonCooldownMs = 3000;
			if (arc.side === 'port') {
				inputController.setFlag(InputFlag.FirePort, true);
			} else {
				inputController.setFlag(InputFlag.FireStbd, true);
			}
		}
	}

	function triggerHook() {
		if (hookCooldownMs > 0) return;
		hookCooldownMs = 3000;
		inputController.setFlag(InputFlag.ThrowHook, true);
	}
</script>

<svelte:head>
	<title>Play Corsair.io — Authoritative 3D Naval Combat</title>
</svelte:head>

<div
	class="relative w-screen h-screen overflow-hidden bg-slate-950 font-sans select-none"
	style="width: 100vw; height: 100vh; position: relative; overflow: hidden;"
>
	<!-- Canvas Viewport -->
	<canvas
		bind:this={canvas}
		class="absolute inset-0 w-full h-full block touch-none z-0"
		style="position: absolute; top: 0; left: 0; width: 100vw; height: 100vh; display: block;"
		onclick={triggerFire}
		oncontextmenu={(e) => {
			e.preventDefault();
			triggerHook();
		}}
	></canvas>

	<!-- Embark / Username Selection Modal -->
	{#if !embarked}
		<div
			class="absolute inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 z-50"
		>
			<div
				class="bg-slate-900 border border-slate-800 rounded-2xl p-8 max-w-md w-full shadow-2xl flex flex-col items-center text-center"
			>
				<span class="text-4xl mb-2">🏴‍☠️</span>
				<h2 class="text-2xl font-black tracking-wider text-amber-400">EMBARK ON CORSAIR.IO</h2>
				<p class="text-xs text-slate-400 mt-1 mb-6">
					Choose your captain name to spawn into the archipelago with a Sloop.
				</p>

				{#if errorMessage}
					<div
						class="w-full bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs py-2 px-3 rounded-lg mb-4"
					>
						{errorMessage}
					</div>
				{/if}

				<form
					onsubmit={(e) => {
						e.preventDefault();
						embark();
					}}
					class="w-full flex flex-col space-y-4"
				>
					<div class="text-left">
						<label
							for="captain-input"
							class="text-xs font-semibold uppercase text-slate-300 tracking-wider"
							>Captain Name</label
						>
						<input
							id="captain-input"
							type="text"
							bind:value={captainName}
							placeholder="e.g. Captain Jack"
							maxlength="16"
							disabled={isConnecting}
							class="w-full mt-1.5 px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-medium focus:outline-none focus:border-amber-400 transition-colors"
						/>
					</div>

					<button
						type="submit"
						disabled={isConnecting || !captainName.trim()}
						class="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-sm tracking-wider uppercase shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center space-x-2"
					>
						{#if isConnecting}
							<span>Connecting to Ocean...</span>
						{:else}
							<span>Set Sail ➔</span>
						{/if}
					</button>
				</form>

				<div class="mt-6 text-[11px] text-slate-500 flex items-center space-x-4">
					<a href="/" class="hover:text-slate-300 underline">Main Menu</a>
					<span>•</span>
					<a href="/editor" class="hover:text-slate-300 underline">Config Editor</a>
				</div>
			</div>
		</div>
	{/if}

	<!-- In-Game HUD (Only shown once embarked) -->
	{#if embarked}
		<!-- Top Left: Captain Badge -->
		<div class="absolute top-4 left-4 z-40">
			<CaptainBadge
				captainName={captainName || 'Captain'}
				gold={entityStore.getSelfState()?.gold ?? 0}
				wood={entityStore.getSelfState()?.wood ?? 0}
				hp={entityStore.getSelfState()?.health ?? 200}
				maxHp={entityStore.getSelfState()?.maxHealth ?? 200}
			/>
		</div>

		<!-- Top Right: Minimap -->
		<div class="absolute top-4 right-4 z-40">
			<Minimap {entityStore} {selfPos} {selfHeading} />
		</div>

		<!-- Bottom Left: Speedometer & Compass -->
		<div class="absolute bottom-4 left-4 z-40 flex items-end space-x-3">
			<Speedometer speed={selfSpeed} throttle={selfThrottle} rudder={selfRudder} />
			<Compass heading={selfHeading} />
		</div>

		<!-- Bottom Right: Cooldowns -->
		<div class="absolute bottom-4 right-4 z-40">
			<Cooldowns cannonReloadMs={cannonCooldownMs} {hookCooldownMs} />
		</div>

		<!-- Controls Hint Pill -->
		<div
			class="absolute bottom-4 left-1/2 -translate-x-1/2 z-40 pointer-events-none hidden sm:flex items-center space-x-3 bg-slate-900/70 backdrop-blur-md px-4 py-1.5 rounded-full border border-slate-800 text-[11px] text-slate-300"
		>
			<span><strong class="text-amber-400">W/S</strong> Sail Notches</span>
			<span>•</span>
			<span><strong class="text-amber-400">A/D</strong> Rudder</span>
			<span>•</span>
			<span><strong class="text-amber-400">LMB / Space</strong> Broadside</span>
			<span>•</span>
			<span><strong class="text-amber-400">RMB / Q</strong> Hook</span>
		</div>
	{/if}
</div>
