<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import type { GameSession, AimInfo } from '$lib/game/session/GameSession.svelte';
	import { SceneManager } from '$lib/game/scene/SceneManager';
	import { calculateAimFromRay } from '$lib/game/aim';
	import { checkBroadsideArc } from '$lib/game/aim_arc';
	import { CANNON_MAX_RANGE, HOOK_MAX_RANGE } from '$lib/game/constants';
	import { soundEngine } from '$lib/game/audio/AudioController';

	interface Props {
		session: GameSession;
	}

	let { session }: Props = $props();

	let canvas: HTMLCanvasElement | null = $state(null);
	let sceneManager: SceneManager | null = null;
	let inputInterval: number | null = null;

	// Mouse screen position for raycast aiming [-1, 1]
	let mouseNormalized = { x: 0, y: 0 };
	let isPrimaryHeld = false;
	let isSpaceHeld = false;
	let isOrbiting = false;
	let lastPointerX = 0;

	export function getSceneManager(): SceneManager | null {
		return sceneManager;
	}

	function computeAimInfo(): AimInfo {
		const ray = sceneManager?.getCameraRay(mouseNormalized.x, mouseNormalized.y);
		const currentPos = sceneManager?.getSelfPosition() ?? {
			x: session.selfPos.x,
			z: session.selfPos.z
		};
		const maxRange = session.activeTool === 'hook' ? HOOK_MAX_RANGE : CANNON_MAX_RANGE;

		const baseAim = ray
			? calculateAimFromRay(currentPos, ray, maxRange)
			: {
					aimYaw: session.selfHeading,
					aimPitchDist: 50,
					waterHitPoint: { x: currentPos.x, z: currentPos.z }
				};

		const arc = checkBroadsideArc(session.selfHeading, baseAim.aimYaw);

		let hitCrate: { id: number; x: number; z: number } | null = null;
		if (session.activeTool === 'hook') {
			for (const cr of session.entityStore.getCrates().values()) {
				const cdx = cr.x - currentPos.x;
				const cdz = cr.z - currentPos.z;
				if (cdx * cdx + cdz * cdz <= 70 * 70) {
					const mdx = cr.x - baseAim.waterHitPoint.x;
					const mdz = cr.z - baseAim.waterHitPoint.z;
					if (mdx * mdx + mdz * mdz <= 8 * 8) {
						hitCrate = cr;
						baseAim.waterHitPoint.x = cr.x;
						baseAim.waterHitPoint.z = cr.z;
						break;
					}
				}
			}
		}

		return {
			aimYaw: baseAim.aimYaw,
			aimPitchDist: baseAim.aimPitchDist,
			waterHitPoint: baseAim.waterHitPoint,
			validArc: arc.valid,
			arcSide: arc.side,
			hitCrate
		};
	}

	function updateAimReticle(): void {
		if (!sceneManager) return;
		const aim = computeAimInfo();
		const currentPos = sceneManager.getSelfPosition();
		sceneManager.updateAimReticle(
			aim.waterHitPoint.x,
			aim.waterHitPoint.z,
			aim.validArc,
			currentPos.x,
			currentPos.z,
			aim.hitCrate !== null
		);
	}

	function handlePrimaryAction(): void {
		if (session.isDocked || session.isDead) return;
		const aim = computeAimInfo();
		session.triggerPrimaryAction(aim);
	}

	function handlePointerDown(e: PointerEvent): void {
		soundEngine.ensureContext();

		// Orbit on Middle mouse (button 1) or Shift + Left click
		if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
			isOrbiting = true;
			lastPointerX = e.clientX;
			canvas?.setPointerCapture(e.pointerId);
			return;
		}

		if (e.button === 0) {
			if (session.isDocked) return;
			isPrimaryHeld = true;
			handlePrimaryAction();
		}
	}

	function handlePointerMove(e: PointerEvent): void {
		if (isOrbiting && sceneManager) {
			const deltaX = e.clientX - lastPointerX;
			lastPointerX = e.clientX;
			sceneManager.setCameraOrbit(deltaX * 0.005);
		}
	}

	function handlePointerUp(e: PointerEvent): void {
		if (e.button === 0) {
			isPrimaryHeld = false;
		}
		if (isOrbiting) {
			isOrbiting = false;
			if (canvas?.hasPointerCapture(e.pointerId)) {
				canvas.releasePointerCapture(e.pointerId);
			}
		}
	}

	function handleMouseMove(e: MouseEvent): void {
		if (!canvas) return;
		const rect = canvas.getBoundingClientRect();
		const w = rect.width || window.innerWidth || 1;
		const h = rect.height || window.innerHeight || 1;
		mouseNormalized.x = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / w) * 2 - 1));
		mouseNormalized.y = Math.max(-1, Math.min(1, -(((e.clientY - rect.top) / h) * 2 - 1)));

		if (sceneManager) {
			sceneManager.setPointerScreenPosition(mouseNormalized.x, mouseNormalized.y);
			updateAimReticle();
		}
	}

	function handleResize(): void {
		if (canvas && sceneManager) {
			sceneManager.handleResize(canvas.clientWidth, canvas.clientHeight);
		}
	}

	function handleBlur(): void {
		isPrimaryHeld = false;
		isSpaceHeld = false;
		session.inputController.releaseHeldKeys();
		session.chartToggle.reset();
		session.chartOpen = false;
	}

	function handleKeyDown(e: KeyboardEvent): void {
		soundEngine.ensureContext();

		// F3: Authoritative collision debug overlay toggle
		if (e.code === 'F3') {
			e.preventDefault();
			sceneManager?.toggleCollisionDebug();
			return;
		}

		// Camera toggle
		if (e.code === 'KeyC' || e.key.toLowerCase() === 'c') {
			session.toggleCamera();
			sceneManager?.toggleCameraMode();
			return;
		}

		if (!session.embarked) return;

		// Mode switching hotkeys: [1] Cannons, [2] Salvage Hook, [Q] / [Tab] toggle
		if (e.code === 'Digit1' || e.key === '1') {
			session.setTool('cannon');
			return;
		} else if (e.code === 'Digit2' || e.key === '2') {
			session.setTool('hook');
			return;
		} else if (e.code === 'KeyQ' || e.code === 'Tab') {
			e.preventDefault();
			session.toggleTool();
			return;
		}

		if (session.chartToggle.handleKeyDown(e.code, e.repeat)) {
			session.chartOpen = session.chartToggle.isOpen;
			return;
		}

		if (e.code === 'KeyE') {
			session.handleToggleDock();
			return;
		}

		if (e.code === 'KeyR' && !e.repeat) {
			session.triggerRepair();
			return;
		}

		session.inputController.handleKeyDown(e.code);

		if (e.code === 'Space' && !e.repeat) {
			if (session.isDocked) return;
			isSpaceHeld = true;
			handlePrimaryAction();
		}
	}

	function handleKeyUp(e: KeyboardEvent): void {
		if (e.code === 'Space') {
			isSpaceHeld = false;
		}
		if (!session.embarked) return;
		session.inputController.handleKeyUp(e.code);
	}

	onMount(() => {
		soundEngine.preload([
			'cannon_fire',
			'hull_hit',
			'water_splash',
			'ship_sink',
			'creak_warning',
			'repair',
			'gold_pickup'
		]);

		if (canvas) {
			sceneManager = new SceneManager({
				canvas,
				entityStore: session.entityStore
			});

			if (typeof window !== 'undefined') {
				const params = new URLSearchParams(window.location.search);
				if (params.get('ship') === 'galleon') {
					sceneManager.setSelfShipType('galleon');
				}
				(window as unknown as { setShipType?: (type: 'sloop' | 'galleon') => void }).setShipType = (
					type: 'sloop' | 'galleon'
				) => {
					sceneManager?.setSelfShipType(type);
				};
			}

			// Wire callbacks from session to sceneManager
			session.callbacks = {
				onInitTerrain: () => sceneManager?.initTerrain(),
				onCannonHit: (x, z, damage) => sceneManager?.onCannonHit(x, z, damage),
				onShipSunk: (targetId, x, z, isSelf, onComplete) =>
					sceneManager?.onShipSunk(targetId, x, z, isSelf, onComplete),
				onRestoreSelfShip: () => sceneManager?.restoreSelfShip(),
				onAimModeChange: (tool) => sceneManager?.setAimMode(tool),
				onControlsChange: (rudder, throttle) => sceneManager?.setSelfControls(rudder, throttle),
				onBroadsideFired: (aimYaw, aimPitchDist, side) =>
					sceneManager?.triggerPlayerFire(aimYaw, aimPitchDist, side),
				onSalvageReeled: (crateId, x, z) => sceneManager?.triggerSalvageReel(crateId, x, z),
				onSalvageMissed: (targetX, targetZ) => sceneManager?.triggerSalvageMiss(targetX, targetZ),
				onShipRepair: (x, z, heal) => sceneManager?.onShipRepair(x, z, heal)
			};

			sceneManager.setPointerScreenPosition(mouseNormalized.x, mouseNormalized.y);
			handleResize();
			requestAnimationFrame(() => handleResize());
		}

		// 20 Hz input sampling tick
		inputInterval = window.setInterval(() => {
			if (session.isDead) {
				session.sampleInputTick(null);
				return;
			}

			const aim = computeAimInfo();

			// Auto-repeat when LMB or Space is held
			if (!session.isDocked && (isPrimaryHeld || isSpaceHeld)) {
				if (session.activeTool === 'cannon' && session.cannonCooldownMs <= 0) {
					session.triggerFire(aim);
				} else if (session.activeTool === 'hook' && session.hookCooldownMs <= 0) {
					session.triggerHook(aim);
				}
			}

			session.sampleInputTick({ aimYaw: aim.aimYaw, aimPitchDist: aim.aimPitchDist });
		}, 50);

		window.addEventListener('keydown', handleKeyDown);
		window.addEventListener('keyup', handleKeyUp);
		window.addEventListener('mousemove', handleMouseMove);
		window.addEventListener('pointerup', handlePointerUp);
		window.addEventListener('blur', handleBlur);
		window.addEventListener('resize', handleResize);
	});

	onDestroy(() => {
		if (typeof window !== 'undefined') {
			window.removeEventListener('keydown', handleKeyDown);
			window.removeEventListener('keyup', handleKeyUp);
			window.removeEventListener('mousemove', handleMouseMove);
			window.removeEventListener('pointerup', handlePointerUp);
			window.removeEventListener('blur', handleBlur);
			window.removeEventListener('resize', handleResize);
		}
		if (inputInterval !== null) {
			clearInterval(inputInterval);
		}
		sceneManager?.dispose();
		sceneManager = null;
	});
</script>

<canvas
	bind:this={canvas}
	class="absolute inset-0 w-full h-full block touch-none z-0"
	style="position: absolute; top: 0; left: 0; width: 100vw; height: 100vh; display: block;"
	oncontextmenu={(e) => {
		e.preventDefault();
		const aim = computeAimInfo();
		if (session.activeTool === 'cannon') {
			session.triggerHook(aim);
		} else {
			session.triggerFire(aim);
		}
	}}
	onwheel={(e) => {
		e.preventDefault();
		sceneManager?.zoomCamera(e.deltaY * 0.05);
	}}
	onpointerdown={handlePointerDown}
	onpointermove={(e) => {
		handlePointerMove(e);
		handleMouseMove(e);
	}}
	onpointerup={handlePointerUp}
	onmousemove={handleMouseMove}
></canvas>
