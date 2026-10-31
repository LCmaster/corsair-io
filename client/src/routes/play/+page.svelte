<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { EntityStore } from '$lib/game/entity_store';
	import { InputController, InputFlag } from '$lib/game/input';
	import { SceneManager } from '$lib/game/scene/SceneManager';
	import { calculateAimFromRay } from '$lib/game/aim';
	import { checkBroadsideArc } from '$lib/game/aim_arc';
	import { CANNON_MAX_RANGE, HOOK_MAX_RANGE } from '$lib/game/constants';
	import { encodeCmdAuth, encodeCmdInput, encodeCmdPortAction, ShipFlag } from '$lib/network/messages';
	import { decodeServerMessage, type MsgPortMarket } from '$lib/network/decoders';

	import Speedometer from '$lib/components/game/Speedometer.svelte';
	import Compass from '$lib/components/game/Compass.svelte';
	import Cooldowns from '$lib/components/game/Cooldowns.svelte';
	import CaptainBadge from '$lib/components/game/CaptainBadge.svelte';
	import Minimap from '$lib/components/game/Minimap.svelte';
	import WorldChart from '$lib/components/game/WorldChart.svelte';
	import DockPrompt from '$lib/components/game/DockPrompt.svelte';
	import IslandPortModal from '$lib/components/game/IslandPortModal.svelte';
	import DeathScreenModal from '$lib/components/game/DeathScreenModal.svelte';
	import { ChartToggle } from '$lib/game/chart_toggle';

	let canvas: HTMLCanvasElement | null = $state(null);
	let sceneManager: SceneManager | null = null;
	let inputController = new InputController();
	let chartToggle = new ChartToggle();
	let chartOpen = $state(false);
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
	let currentCameraMode = $state<'tactical' | 'chase'>('tactical');
	let isOrbiting = false;
	let lastPointerX = 0;
	let selfRudder = $state(0);
	let selfPos = $state({ x: 0, z: 0 });
	let selfShipId = $state(0);
	let selfGold = $state(0);
	let selfWood = $state(0);
	let selfHp = $state(200);
	let selfMaxHp = $state(200);

	// Floating loot notifications for collected crates
	let lootNotifications = $state<Array<{ id: number; text: string }>>([]);
	let nextLootId = 0;

	function triggerLootPopup(gold: number, wood: number) {
		const id = nextLootId++;
		let text = `+${gold} Gold`;
		if (wood > 0) text += ` • +${wood} Wood`;
		lootNotifications = [...lootNotifications, { id, text }];
		setTimeout(() => {
			lootNotifications = lootNotifications.filter((n) => n.id !== id);
		}, 2800);
	}

	// Mouse screen position for raycast aiming [-1, 1]
	let mouseNormalized = { x: 0, y: 0 };

	// Weapon & Tool State (Unified Left-Click Control)
	let activeTool: 'cannon' | 'hook' = $state('cannon');
	let cannonCooldownMs = $state(0);
	let hookCooldownMs = $state(0);
	let isPrimaryHeld = false;
	let isSpaceHeld = false;

	function setTool(tool: 'cannon' | 'hook') {
		activeTool = tool;
		sceneManager?.setAimMode(tool);
	}

	// Safe Harbor Docking State & Reactive Proximity
	let selfFlags = $state(0);
	let isDocked = $derived((selfFlags & ShipFlag.Docked) !== 0);
	let inCombat = $derived((selfFlags & ShipFlag.InCombat) !== 0);
	let nearbyIsland = $derived(entityStore.getNearbyDockableIsland(selfPos.x, selfPos.z));

	// Server-Wide Golden Crate Event State
	let activeGoldenCrate = $derived.by(() => {
		void selfPos;
		return entityStore.getActiveGoldenCrate();
	});

	// Anchor Drop Channeling State (3.0s countdown)
	let dockingChannelRemaining = $state(0);
	let isChannelingDock = $derived(dockingChannelRemaining > 0);

	// Combat Lockout Countdown (10.0s to 0.0s)
	let combatLockoutRemaining = $state(0);
	let portMarketState = $state<MsgPortMarket | null>(null);

	// Death & Sinking State
	let isDead = $state(false);
	let showDeathModal = $state(false);

	function handlePortAction(actionType: number, itemId: number, qty: number) {
		if (!socket || socket.readyState !== WebSocket.OPEN) return;
		const packet = encodeCmdPortAction({
			actionType,
			itemIdOrTargetId: itemId,
			quantityOrAmount: qty
		});
		socket.send(packet);
	}

	function handleToggleDock() {
		if (isDocked) {
			// Already moored: instant cast off
			dockingChannelRemaining = 0;
			inputController.requestToggleDock();
		} else if (nearbyIsland) {
			if (isChannelingDock) {
				// Cancel ongoing channel
				dockingChannelRemaining = 0;
			} else {
				// Start 5.0s dropping anchor countdown (can dock immediately upon entering ring without waiting period)
				dockingChannelRemaining = 5.0;
				inputController.furlSails();
			}
		}
	}

	onMount(() => {
		const savedName = localStorage.getItem('corsair_captain_name');
		if (savedName) {
			captainName = savedName;
		}

		window.addEventListener('keydown', onKeyDown);
		window.addEventListener('keyup', onKeyUp);
		window.addEventListener('mousemove', onMouseMove);
		window.addEventListener('pointerup', onPointerUp);
		window.addEventListener('blur', onBlur);
		window.addEventListener('resize', onResize);
	});

	onDestroy(() => {
		if (typeof window !== 'undefined') {
			window.removeEventListener('keydown', onKeyDown);
			window.removeEventListener('keyup', onKeyUp);
			window.removeEventListener('mousemove', onMouseMove);
			window.removeEventListener('pointerup', onPointerUp);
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
					selfShipId = msg.shipId;
					entityStore.setWorldSize(msg.worldSize);
					entityStore.setTerrain({ islands: msg.islands, sandbars: msg.sandbars });
					void entityStore.loadWorldManifest().then(() => {
						if (sceneManager) {
							sceneManager.initTerrain();
						}
					});
					if (!sceneManager) {
						initGameScene();
					} else {
						sceneManager.initTerrain();
					}
				} else if (msg.type === 'worldSnapshot') {
					entityStore.applySnapshot(msg, performance.now());

					// Update HUD reactive variables
					if (msg.selfState) {
						if (isDead && msg.selfState.health > 0 && (!selfShipId || msg.selfState.shipId !== selfShipId)) {
							selfShipId = msg.selfState.shipId;
							isDead = false;
							showDeathModal = false;
							sceneManager?.restoreSelfShip();
						} else if (!isDead && msg.selfState.health === 0) {
							isDead = true;
							sceneManager?.onShipSunk(selfShipId, msg.selfState.x, msg.selfState.z, true, () => {
								showDeathModal = true;
							});
						}
						selfSpeed = msg.selfState.speed;
						selfHeading = msg.selfState.yaw;
						selfPos = { x: msg.selfState.x, z: msg.selfState.z };
						selfFlags = msg.selfState.flags ?? 0;
						selfGold = msg.selfState.gold ?? 0;
						selfWood = msg.selfState.wood ?? 0;
						selfHp = msg.selfState.health ?? 200;
						selfMaxHp = msg.selfState.maxHealth ?? 200;
						inputController.setMoored((selfFlags & ShipFlag.Docked) !== 0);
					}
				} else if (msg.type === 'combatEvent') {
					if (msg.eventType === 3) {
						// CombatEventCannonHit (0x03)
						sceneManager?.onCannonHit(msg.x, msg.z, 25);
					} else if (msg.eventType === 2) {
						// CombatEventShipSunk (0x02)
						const isSelf = msg.targetId === selfShipId;
						if (isSelf) {
							isDead = true;
						}
						sceneManager?.onShipSunk(msg.targetId, msg.x, msg.z, isSelf, () => {
							if (isSelf) {
								showDeathModal = true;
							}
						});
					} else if (msg.eventType === 7 && (msg.sourceId === selfShipId || msg.sourceId === 0)) {
						// CombatEventCrateCollected (0x07)
						triggerLootPopup(msg.gold, msg.wood);
					}
				} else if (msg.type === 'portMarket') {
					entityStore.applyPortMarket(msg);
					portMarketState = msg;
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

		sceneManager.setPointerScreenPosition(mouseNormalized.x, mouseNormalized.y);

		// Trigger immediate layout sync
		onResize();
		requestAnimationFrame(() => {
			onResize();
		});

		// Sample inputs at 20 Hz and transmit to server
		inputInterval = window.setInterval(() => {
			if (!socket || socket.readyState !== WebSocket.OPEN) return;

			if (isDead) {
				const cmd = inputController.sampleCommand({ aimYaw: selfHeading, aimPitchDist: 50 });
				if ((cmd.flags & InputFlag.Respawn) !== 0) {
					const packet = encodeCmdInput(cmd);
					socket.send(packet);
				}
				return;
			}

			inputController.setCurrentSpeed(selfSpeed);

			const ray = sceneManager?.getCameraRay(mouseNormalized.x, mouseNormalized.y);
			const currentPos = sceneManager?.getSelfPosition() ?? { x: 0, z: 0 };

			const aim = ray
				? calculateAimFromRay(
						currentPos,
						ray,
						activeTool === 'hook' ? HOOK_MAX_RANGE : CANNON_MAX_RANGE
					)
				: { aimYaw: selfHeading, aimPitchDist: 50, waterHitPoint: { x: 0, z: 0 } };

			cannonCooldownMs = Math.max(0, cannonCooldownMs - 50);
			hookCooldownMs = Math.max(0, hookCooldownMs - 50);

			// Continuous auto-repeat on holding Left Click or Space: shoots as soon as weapon/tool is ready
			if (!isDocked && (isPrimaryHeld || isSpaceHeld)) {
				if (activeTool === 'cannon' && cannonCooldownMs <= 0) {
					triggerFire();
				} else if (activeTool === 'hook' && hookCooldownMs <= 0) {
					triggerHook();
				}
			}

			// Manage anchor-drop channeling countdown (decrements 0.05s every 50ms tick, 5s total)
			if (dockingChannelRemaining > 0) {
				dockingChannelRemaining = Math.max(0, dockingChannelRemaining - 0.05);
				// Abort channel if sails hoisted or moved out of island docking perimeter
				if (inputController.getThrottle() > 0 || !nearbyIsland) {
					dockingChannelRemaining = 0;
				} else if (dockingChannelRemaining <= 0.001) {
					dockingChannelRemaining = 0;
					inputController.requestToggleDock();
				}
			}

			// Manage combat lockout countdown
			if (inCombat) {
				combatLockoutRemaining = 10.0;
			} else if (combatLockoutRemaining > 0) {
				combatLockoutRemaining = Math.max(0, combatLockoutRemaining - 0.05);
			}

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

			socket.send(packet);
		}, 50);
	}

	function toggleCamera() {
		if (sceneManager) {
			currentCameraMode = sceneManager.toggleCameraMode();
		}
	}

	function onPointerDown(e: PointerEvent) {
		// Orbit on Middle mouse (button 1) or Shift + Left click
		if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
			isOrbiting = true;
			lastPointerX = e.clientX;
			canvas?.setPointerCapture(e.pointerId);
			return;
		}

		if (e.button === 0) {
			if (isDocked) return;
			isPrimaryHeld = true;
			triggerPrimaryAction();
		}
	}

	function onPointerMove(e: PointerEvent) {
		if (isOrbiting && sceneManager) {
			const deltaX = e.clientX - lastPointerX;
			lastPointerX = e.clientX;
			sceneManager.setCameraOrbit(deltaX * 0.005);
		}
	}

	function onPointerUp(e: PointerEvent) {
		if (e.button === 0) {
			isPrimaryHeld = false;
		}
		if (isOrbiting) {
			isOrbiting = false;
			try {
				canvas?.releasePointerCapture(e.pointerId);
			} catch {}
		}
	}

	function onKeyDown(e: KeyboardEvent) {
		// F3: In-game authoritative collision debug overlay toggle
		if (e.code === 'F3') {
			e.preventDefault();
			sceneManager?.toggleCollisionDebug();
			return;
		}

		// Camera toggle is always available
		if (e.code === 'KeyC' || e.key.toLowerCase() === 'c') {
			toggleCamera();
			return;
		}

		if (!embarked) return;

		// Mode switching hotkeys: [1] Cannons, [2] Salvage Hook, [Q] / [Tab] toggle
		if (e.code === 'Digit1' || e.key === '1') {
			setTool('cannon');
			return;
		} else if (e.code === 'Digit2' || e.key === '2') {
			setTool('hook');
			return;
		} else if (e.code === 'KeyQ' || e.code === 'Tab') {
			e.preventDefault();
			setTool(activeTool === 'cannon' ? 'hook' : 'cannon');
			return;
		}

		if (chartToggle.handleKeyDown(e.code, e.repeat)) {
			chartOpen = chartToggle.isOpen;
			return;
		}

		if (e.code === 'KeyE') {
			handleToggleDock();
			return;
		}

		inputController.handleKeyDown(e.code);

		if (e.code === 'Space' && !e.repeat) {
			if (isDocked) return;
			isSpaceHeld = true;
			triggerPrimaryAction();
		}
	}

	function onKeyUp(e: KeyboardEvent) {
		if (e.code === 'Space') {
			isSpaceHeld = false;
		}
		if (!embarked) return;
		inputController.handleKeyUp(e.code);
	}

	function onMouseMove(e: MouseEvent) {
		if (!canvas) return;
		const rect = canvas.getBoundingClientRect();
		const w = rect.width || window.innerWidth || 1;
		const h = rect.height || window.innerHeight || 1;
		mouseNormalized.x = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / w) * 2 - 1));
		mouseNormalized.y = Math.max(-1, Math.min(1, -(((e.clientY - rect.top) / h) * 2 - 1)));

		// Live water aim reticle and 3rd-person orbital camera update
		if (sceneManager) {
			// Directly update 3rd-person orbital camera angles from mouse position on screen
			sceneManager.setPointerScreenPosition(mouseNormalized.x, mouseNormalized.y);

			const ray = sceneManager.getCameraRay(mouseNormalized.x, mouseNormalized.y);
			const currentPos = sceneManager.getSelfPosition();
			const aim = calculateAimFromRay(
				currentPos,
				ray,
				activeTool === 'hook' ? HOOK_MAX_RANGE : CANNON_MAX_RANGE
			);
			const arc = checkBroadsideArc(selfHeading, aim.aimYaw);

			let isCrateLocked = false;
			if (activeTool === 'hook') {
				// Detect nearby salvage crates within 70m range of ship and 8m of cursor
				for (const cr of entityStore.getCrates().values()) {
					const cdx = cr.x - currentPos.x;
					const cdz = cr.z - currentPos.z;
					if (cdx * cdx + cdz * cdz <= 70 * 70) {
						const mdx = cr.x - aim.waterHitPoint.x;
						const mdz = cr.z - aim.waterHitPoint.z;
						if (mdx * mdx + mdz * mdz <= 8 * 8) {
							isCrateLocked = true;
							aim.waterHitPoint.x = cr.x;
							aim.waterHitPoint.z = cr.z;
							break;
						}
					}
				}
			}

			sceneManager.updateAimReticle(
				aim.waterHitPoint.x,
				aim.waterHitPoint.z,
				arc.valid,
				currentPos.x,
				currentPos.z,
				isCrateLocked
			);
		}
	}

	function onBlur() {
		isPrimaryHeld = false;
		isSpaceHeld = false;
		inputController.releaseHeldKeys();
		chartToggle.reset();
		chartOpen = false;
	}

	function onResize() {
		if (canvas && sceneManager) {
			sceneManager.handleResize(canvas.clientWidth, canvas.clientHeight);
		}
	}

	function triggerPrimaryAction() {
		if (isDocked || isDead) return;
		if (activeTool === 'cannon') {
			triggerFire();
		} else {
			triggerHook();
		}
	}

	function handleRespawn() {
		inputController.requestRespawn();
		showDeathModal = false;
		if (socket && socket.readyState === WebSocket.OPEN) {
			const cmd = inputController.sampleCommand({ aimYaw: selfHeading, aimPitchDist: 50 });
			const packet = encodeCmdInput(cmd);
			socket.send(packet);
		}
	}

	function handleReturnToLobby() {
		if (socket) {
			socket.close();
			socket = null;
		}
		if (inputInterval !== null) {
			clearInterval(inputInterval);
			inputInterval = null;
		}
		embarked = false;
		showDeathModal = false;
		isDead = false;
		sceneManager?.restoreSelfShip();
	}

	function triggerFire() {
		if (isDocked || cannonCooldownMs > 0) return;
		const ray = sceneManager?.getCameraRay(mouseNormalized.x, mouseNormalized.y);
		const currentPos = sceneManager?.getSelfPosition() ?? { x: 0, z: 0 };
		if (!ray) return;

		const aim = calculateAimFromRay(currentPos, ray, CANNON_MAX_RANGE);
		const arc = checkBroadsideArc(selfHeading, aim.aimYaw);

		if (arc.valid) {
			cannonCooldownMs = 2000;
			const side = arc.side ?? 'starboard';
			if (side === 'port') {
				inputController.setFlag(InputFlag.FirePort, true);
			} else {
				inputController.setFlag(InputFlag.FireStbd, true);
			}

			// Instantaneous 0ms visual broadside firing: muzzle flash, billowing smoke, and soaring cannonball!
			sceneManager?.triggerPlayerFire(aim.aimYaw, aim.aimPitchDist, side);
		}
	}

	function triggerHook() {
		if (isDocked || hookCooldownMs > 0) return;
		hookCooldownMs = 2000;
		inputController.setFlag(InputFlag.ThrowHook, true);

		// Visual salvage hook grapnel launch
		const ray = sceneManager?.getCameraRay(mouseNormalized.x, mouseNormalized.y);
		const currentPos = sceneManager?.getSelfPosition() ?? { x: 0, z: 0 };
		if (ray && sceneManager) {
			const aim = calculateAimFromRay(currentPos, ray, HOOK_MAX_RANGE);
			let hitCrate: { id: number; x: number; z: number } | null = null;
			for (const cr of entityStore.getCrates().values()) {
				const cdx = cr.x - currentPos.x;
				const cdz = cr.z - currentPos.z;
				if (cdx * cdx + cdz * cdz <= 70 * 70) {
					const mdx = cr.x - aim.waterHitPoint.x;
					const mdz = cr.z - aim.waterHitPoint.z;
					if (mdx * mdx + mdz * mdz <= 8 * 8) {
						hitCrate = cr;
						break;
					}
				}
			}
			if (hitCrate) {
				sceneManager.triggerSalvageReel(hitCrate.id, hitCrate.x, hitCrate.z);
			} else {
				// Miss: fire-and-zip-back within 70m range
				const adx = aim.waterHitPoint.x - currentPos.x;
				const adz = aim.waterHitPoint.z - currentPos.z;
				const aDist = Math.sqrt(adx * adx + adz * adz) || 1;
				const clampDist = Math.min(70, aDist);
				const targetX = currentPos.x + (adx / aDist) * clampDist;
				const targetZ = currentPos.z + (adz / aDist) * clampDist;
				sceneManager.triggerSalvageMiss(targetX, targetZ);
			}
		}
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
		oncontextmenu={(e) => {
			e.preventDefault();
			if (activeTool === 'cannon') {
				triggerHook();
			} else {
				triggerFire();
			}
		}}
		onwheel={(e) => {
			e.preventDefault();
			sceneManager?.zoomCamera(e.deltaY * 0.05);
		}}
		onpointerdown={onPointerDown}
		onpointermove={(e) => {
			onPointerMove(e);
			onMouseMove(e);
		}}
		onpointerup={onPointerUp}
		onmousemove={onMouseMove}
	></canvas>

	<!-- Embark / Username Selection Modal -->
	{#if !embarked}
		<div
			class="absolute inset-0 bg-[#0d0703]/85 backdrop-blur-md flex items-center justify-center p-4 z-50 select-none"
		>
			<div
				class="bg-wood-panel relative rounded-2xl p-6 sm:p-8 max-w-md w-full shadow-2xl flex flex-col items-center text-center border-4 border-[#5c351b]"
			>
				<!-- Brass Corner Studs -->
				<div class="brass-rivet absolute top-2.5 left-2.5"></div>
				<div class="brass-rivet absolute top-2.5 right-2.5"></div>
				<div class="brass-rivet absolute bottom-2.5 left-2.5"></div>
				<div class="brass-rivet absolute bottom-2.5 right-2.5"></div>

				<!-- Parchment Commission Scroll -->
				<div
					class="w-full bg-parchment-sheet rounded-xl p-5 sm:p-6 border-2 border-[#c4a06d] shadow-inner flex flex-col items-center"
				>
					<div class="flex items-center justify-center space-x-2 mb-1">
						<span class="text-2xl filter drop-shadow">⚔️</span>
						<span class="text-3xl filter drop-shadow">🏴‍☠️</span>
						<span class="text-2xl filter drop-shadow">⚔️</span>
					</div>

					<h2
						class="font-pirate text-3xl sm:text-4xl text-[#4a230c] tracking-wide drop-shadow-sm leading-tight"
					>
						Captain's Commission
					</h2>
					<p class="font-parchment italic text-xs sm:text-sm text-[#663e1e] mt-1 mb-5 max-w-xs">
						Swear thy name upon the Carta Marina to take command of a Sloop upon the high seas.
					</p>

					{#if errorMessage}
						<div
							class="w-full bg-rose-100 border border-rose-400 text-rose-900 text-xs py-2 px-3 rounded-lg mb-4 font-nautical font-semibold"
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
								class="text-xs font-nautical font-black uppercase text-[#4a230c] tracking-wider block mb-1"
							>
								Captain's Moniker
							</label>
							<input
								id="captain-input"
								type="text"
								bind:value={captainName}
								placeholder="e.g. Captain Jack"
								maxlength="16"
								disabled={isConnecting}
								class="w-full px-4 py-2.5 rounded-lg bg-[#fffcf2] border-2 border-[#b89562] text-[#2c1708] font-nautical font-bold text-sm focus:outline-none focus:border-[#d49b29] focus:ring-2 focus:ring-[#d49b29]/30 placeholder-[#aa8c64] transition-all"
							/>
						</div>

						<button
							type="submit"
							disabled={isConnecting || !captainName.trim()}
							class="btn-pirate-gold w-full py-3 rounded-xl font-pirate text-xl sm:text-2xl tracking-wider uppercase disabled:opacity-50 flex items-center justify-center space-x-2"
						>
							{#if isConnecting}
								<span>Charting Course...</span>
							{:else}
								<span>Set Sail! ➔</span>
							{/if}
						</button>
					</form>
				</div>

				<!-- Navigation Links -->
				<div
					class="mt-4 text-xs font-nautical text-amber-200/80 flex items-center space-x-4 tracking-wider"
				>
					<a href="/" class="hover:text-amber-300 underline transition-colors">Tavern (Main Menu)</a
					>
					<span>•</span>
					<a href="/editor" class="hover:text-amber-300 underline transition-colors"
						>Map Cartographer</a
					>
				</div>
			</div>
		</div>
	{/if}

	<!-- In-Game HUD (Only shown once embarked) -->
	{#if embarked}
		<!-- Camera Mode Pill -->
		<div class="absolute top-4 left-1/2 -translate-x-1/2 z-40">
			<button
				type="button"
				class="px-3.5 py-1.5 rounded-lg border-2 border-[#8d6e63] bg-[#2d1810]/85 hover:bg-[#432317] text-[#ffe0b2] hover:text-[#fff3e0] active:scale-95 transition-all text-xs font-nautical font-bold shadow-lg flex items-center space-x-2 cursor-pointer backdrop-blur-sm"
				onclick={toggleCamera}
				title="Toggle Camera View between Chase and Tactical (C)"
			>
				<span>📷</span>
				<span>{currentCameraMode === 'tactical' ? 'Tactical View [C]' : 'Chase View [C]'}</span>
			</button>
		</div>

		<!-- Server-Wide Golden Treasure Event Banner -->
		{#if activeGoldenCrate}
			<div
				class="absolute top-14 left-1/2 -translate-x-1/2 z-35 pointer-events-none select-none flex flex-col items-center animate-bounce-subtle"
			>
				<div
					class="bg-gradient-to-r from-[#2a170b] via-[#4a2612] to-[#2a170b] px-4 py-1.5 rounded-xl border-2 border-amber-400 shadow-2xl flex items-center space-x-3 text-amber-100 backdrop-blur-md"
				>
					<span class="text-xl animate-pulse">👑</span>
					<div class="flex flex-col">
						<span class="font-nautical font-black text-amber-300 text-xs tracking-wide uppercase">
							A sunken treasure has surfaced!
						</span>
						<span class="text-amber-200/80 text-[10px] font-serif italic">
							Seek the <strong class="text-red-400 font-bold">Red X</strong> on Radar & Carta Marina [M]
						</span>
					</div>
					<span class="text-[11px] font-mono font-bold bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded border border-amber-500/40">
						{activeGoldenCrate.value.toLocaleString()} Gold
					</span>
				</div>
			</div>
		{/if}

		<!-- Top Left: Captain Badge -->
		<div class="absolute top-4 left-4 z-40">
			<CaptainBadge
				captainName={captainName || 'Captain'}
				gold={selfGold}
				wood={selfWood}
				hp={selfHp}
				maxHp={selfMaxHp}
			/>
		</div>

		<!-- Floating Loot Notifications -->
		{#if lootNotifications.length > 0}
			<div class="fixed top-24 left-4 z-50 pointer-events-none flex flex-col space-y-1.5 animate-fade-in select-none">
				{#each lootNotifications as notif (notif.id)}
					<div
						class="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#2e190e] via-[#432317] to-[#1a0e07] border border-amber-400 text-amber-100 font-nautical font-black text-xs shadow-2xl flex items-center space-x-2 animate-bounce-subtle"
					>
						<span class="text-base">🪙</span>
						<span class="text-amber-300 font-mono font-bold text-xs">{notif.text}</span>
					</div>
				{/each}
			</div>
		{/if}

		<!-- Top Right: Minimap -->
		<div class="absolute top-4 right-4 z-40">
			<Minimap {entityStore} {selfPos} {selfHeading} />
		</div>

		<!-- Bottom Left: Speedometer & Compass -->
		<div class="absolute bottom-4 left-4 z-40 flex items-end space-x-3">
			<Speedometer speed={selfSpeed} throttle={selfThrottle} rudder={selfRudder} />
			<Compass heading={selfHeading} />
		</div>

		<!-- Bottom Right: Cooldowns & Active Tool Toggle -->
		<div class="absolute bottom-4 right-4 z-40">
			<Cooldowns
				cannonReloadMs={cannonCooldownMs}
				{hookCooldownMs}
				{activeTool}
				{isDocked}
				onSelectTool={setTool}
			/>
		</div>

		<!-- Full-World Carta Marina Overlay (Toggled via M) -->
		<WorldChart {entityStore} {selfPos} {selfHeading} isOpen={chartOpen} />

		<!-- Safe Harbor Docking Banner / Prompt -->
		<DockPrompt
			island={nearbyIsland}
			{isDocked}
			{inCombat}
			combatLockoutSec={combatLockoutRemaining}
			channelRemaining={dockingChannelRemaining}
			onToggleDock={handleToggleDock}
		/>

		<!-- Island Port Ledger Window (Replaces legacy moored banner) -->
		{#if isDocked}
			<IslandPortModal
				island={nearbyIsland}
				market={portMarketState}
				gold={selfGold}
				wood={selfWood}
				hp={selfHp}
				maxHp={selfMaxHp}
				onCastOff={handleToggleDock}
				onAction={handlePortAction}
			/>
		{/if}

		<!-- Death & Sinking Screen Modal with 10s Live Countdown -->
		{#if showDeathModal}
			<DeathScreenModal
				countdownSeconds={10}
				onRespawn={handleRespawn}
				onReturnToLobby={handleReturnToLobby}
			/>
		{/if}

		<!-- Controls Hint Wooden Placard -->
		<div
			class="absolute bottom-4 left-1/2 -translate-x-1/2 z-40 pointer-events-none hidden sm:flex items-center space-x-3 bg-wood-dark px-4 py-1.5 rounded-lg border-2 border-[#5c351b] text-[11px] font-nautical text-amber-100 shadow-xl"
		>
			<span class="brass-rivet inline-block"></span>
			<span><strong class="text-amber-300">W/S</strong> Sails</span>
			<span class="text-amber-600">•</span>
			<span><strong class="text-amber-300">A/D</strong> Rudder</span>
			<span class="text-amber-600">•</span>
			<span><strong class="text-amber-300">E</strong> Dock</span>
			<span class="text-amber-600">•</span>
			<span><strong class="text-amber-300">1 / 2</strong> Tool</span>
			<span class="text-amber-600">•</span>
			<span><strong class="text-amber-300">LMB / Space</strong> Action</span>
			<span class="text-amber-600">•</span>
			<span><strong class="text-amber-300">C</strong> Camera</span>
			<span class="text-amber-600">•</span>
			<span><strong class="text-amber-300">M</strong> Carta</span>
			<span class="brass-rivet inline-block"></span>
		</div>
	{/if}
</div>
