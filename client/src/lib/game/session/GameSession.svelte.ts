import { EntityStore } from '$lib/game/entity_store';
import { InputController, InputFlag, type SampledCommand } from '$lib/game/input';
import { ChartToggle } from '$lib/game/chart_toggle';
import { HOOK_MAX_RANGE } from '$lib/game/constants';
import {
	encodeCmdAuth,
	encodeCmdInput,
	encodeCmdPortAction,
	ShipFlag
} from '$lib/network/messages';
import { decodeServerMessage, type MsgPortMarket } from '$lib/network/decoders';
import { soundEngine } from '$lib/game/audio/AudioController';

export interface AimInfo {
	aimYaw: number;
	aimPitchDist: number;
	waterHitPoint: { x: number; z: number };
	validArc: boolean;
	arcSide?: 'port' | 'starboard' | null;
	hitCrate?: { id: number; x: number; z: number } | null;
}

export interface GameSessionCallbacks {
	onInitTerrain?: () => void;
	onCannonHit?: (x: number, z: number, damage: number) => void;
	onShipSunk?: (
		targetId: number,
		x: number,
		z: number,
		isSelf: boolean,
		onComplete: () => void
	) => void;
	onRestoreSelfShip?: () => void;
	onAimModeChange?: (tool: 'cannon' | 'hook') => void;
	onControlsChange?: (rudder: number, throttle: number) => void;
	onBroadsideFired?: (aimYaw: number, aimPitchDist: number, side: 'port' | 'starboard') => void;
	onSalvageReeled?: (crateId: number, x: number, z: number) => void;
	onSalvageMissed?: (targetX: number, targetZ: number) => void;
	onShipRepair?: (x: number, z: number, heal: number) => void;
}

export class GameSession {
	// Subsystems
	public readonly entityStore = new EntityStore();
	public readonly inputController = new InputController();
	public readonly chartToggle = new ChartToggle();

	// Callbacks for visual/audio systems
	public callbacks: GameSessionCallbacks = {};

	// Network state
	private socket: WebSocket | null = null;

	// Svelte 5 Reactive Properties
	public embarked = $state(false);
	public isConnecting = $state(false);
	public captainName = $state('');
	public errorMessage = $state('');

	// Local Live Ship Telemetry
	public selfShipId = $state(0);
	public selfSpeed = $state(0);
	public selfHeading = $state(0);
	public selfThrottle = $state(0);
	public selfRudder = $state(0);
	public selfPos = $state({ x: 0, z: 0 });
	public selfGold = $state(0);
	public selfWood = $state(0);
	public selfHp = $state(200);
	public selfMaxHp = $state(200);
	public selfFlags = $state(0);

	// Weapon & Tool State
	public activeTool = $state<'cannon' | 'hook'>('cannon');
	public cannonCooldownMs = $state(0);
	public hookCooldownMs = $state(0);
	public repairCooldownMs = $state(0);

	// Safe Harbor & Docking Channeling State
	public dockingChannelRemaining = $state(0);
	public combatLockoutRemaining = $state(0);
	public portMarketState = $state<MsgPortMarket | null>(null);

	// View & UI State
	public cameraMode = $state<'tactical' | 'chase'>('tactical');
	public chartOpen = $state(false);
	public isDead = $state(false);
	public showDeathModal = $state(false);
	public isDamageFlash = $state(false);

	// Floating loot & repair notifications
	public lootNotifications = $state<
		Array<{ id: number; text: string; isRepair?: boolean; isWarning?: boolean }>
	>([]);
	private nextLootId = 0;

	// Svelte 5 Derived Properties
	public isDocked = $derived((this.selfFlags & ShipFlag.Docked) !== 0);
	public inCombat = $derived((this.selfFlags & ShipFlag.InCombat) !== 0);
	public nearbyIsland = $derived(
		this.entityStore.getNearbyDockableIsland(this.selfPos.x, this.selfPos.z)
	);
	public activeGoldenCrate = $derived.by(() => {
		void this.selfPos;
		return this.entityStore.getActiveGoldenCrate();
	});
	public isChannelingDock = $derived(this.dockingChannelRemaining > 0);

	constructor(callbacks?: GameSessionCallbacks) {
		if (callbacks) {
			this.callbacks = callbacks;
		}
	}

	public registerCallback<K extends keyof GameSessionCallbacks>(
		event: K,
		callback: GameSessionCallbacks[K]
	): void {
		this.callbacks[event] = callback;
	}

	public init(savedName?: string): void {
		if (savedName) {
			this.captainName = savedName;
		}
	}

	public async embark(name?: string): Promise<void> {
		this.errorMessage = '';
		const targetName = (name ?? this.captainName).trim();
		if (targetName.length < 3 || targetName.length > 16) {
			this.errorMessage = 'Captain name must be between 3 and 16 characters.';
			return;
		}
		this.captainName = targetName;
		this.isConnecting = true;

		try {
			if (typeof localStorage !== 'undefined') {
				localStorage.setItem('corsair_captain_name', targetName);
			}

			// 1. Acquire guest token
			const authRes = await fetch('/api/auth/guest', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name: targetName })
			});

			if (!authRes.ok) {
				const err = await authRes.text();
				throw new Error(err || 'Failed to authenticate');
			}

			const { token } = await authRes.json();

			// 2. Open WebSocket
			const wsProtocol =
				typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss:' : 'ws:';
			const wsHost = typeof window !== 'undefined' ? window.location.host : 'localhost:8080';
			const wsUrl = `${wsProtocol}//${wsHost}/ws`;
			this.socket = new WebSocket(wsUrl);
			this.socket.binaryType = 'arraybuffer';

			this.socket.onopen = () => {
				const authPacket = encodeCmdAuth({
					protocolVersion: 1,
					token
				});
				this.socket?.send(authPacket);
			};

			this.socket.onmessage = (event) => {
				const buffer = event.data as ArrayBuffer;
				this.handleServerMessage(buffer);
			};

			this.socket.onerror = () => {
				this.errorMessage = 'WebSocket connection error';
				this.isConnecting = false;
			};

			this.socket.onclose = () => {
				if (this.embarked) {
					this.errorMessage = 'Disconnected from server.';
					this.embarked = false;
				}
				this.isConnecting = false;
			};
		} catch (e: unknown) {
			this.errorMessage = e instanceof Error ? e.message : 'Error embarking';
			this.isConnecting = false;
		}
	}

	public handleServerMessage(buffer: ArrayBuffer): void {
		const msg = decodeServerMessage(buffer);
		if (!msg) return;

		if (msg.type === 'welcome') {
			this.embarked = true;
			this.isConnecting = false;
			this.selfShipId = msg.shipId;
			this.entityStore.setWorldSize(msg.worldSize);
			this.entityStore.setTerrain({ islands: msg.islands, sandbars: msg.sandbars });
			if (typeof window !== 'undefined') {
				void this.entityStore.loadWorldManifest().then(() => {
					this.callbacks.onInitTerrain?.();
				});
			}
			this.callbacks.onInitTerrain?.();
		} else if (msg.type === 'worldSnapshot') {
			const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
			this.entityStore.applySnapshot(msg, now);

			if (msg.selfState) {
				if (
					this.isDead &&
					msg.selfState.health > 0 &&
					(!this.selfShipId || msg.selfState.shipId !== this.selfShipId)
				) {
					this.selfShipId = msg.selfState.shipId;
					this.isDead = false;
					this.showDeathModal = false;
					this.callbacks.onRestoreSelfShip?.();
				} else if (!this.isDead && msg.selfState.health === 0) {
					this.isDead = true;
					this.callbacks.onShipSunk?.(
						this.selfShipId,
						msg.selfState.x,
						msg.selfState.z,
						true,
						() => {
							this.showDeathModal = true;
						}
					);
				}
				this.selfSpeed = msg.selfState.speed;
				this.selfHeading = msg.selfState.yaw;
				this.selfPos = { x: msg.selfState.x, z: msg.selfState.z };
				this.selfFlags = msg.selfState.flags ?? 0;
				this.selfGold = msg.selfState.gold ?? 0;
				this.selfWood = msg.selfState.wood ?? 0;
				this.selfHp = msg.selfState.health ?? 200;
				this.selfMaxHp = msg.selfState.maxHealth ?? 200;
				this.inputController.setMoored((this.selfFlags & ShipFlag.Docked) !== 0);
			}
		} else if (msg.type === 'combatEvent') {
			if (msg.eventType === 1) {
				// CombatEventCannonHit (0x01)
				this.callbacks.onCannonHit?.(msg.x, msg.z, 25);
				if (msg.targetId === this.selfShipId) {
					this.triggerDamageFlash();
				}
			} else if (msg.eventType === 2) {
				// CombatEventShipSunk (0x02)
				const isSelf = msg.targetId === this.selfShipId;
				if (isSelf) {
					this.isDead = true;
				}
				this.callbacks.onShipSunk?.(msg.targetId, msg.x, msg.z, isSelf, () => {
					if (isSelf) {
						this.showDeathModal = true;
					}
				});
			} else if (msg.eventType === 5) {
				// CombatEventRepairTick (0x05)
				const restoredHp = msg.wood > 0 ? msg.wood * 10 : 10;
				this.callbacks.onShipRepair?.(msg.x, msg.z, restoredHp);
				if (msg.targetId === this.selfShipId || msg.sourceId === this.selfShipId) {
					this.triggerRepairNotification(`+${restoredHp} Hull HP (-${msg.wood || 1} Wood)`, 'repair');
				}
			} else if (msg.eventType === 7 && (msg.sourceId === this.selfShipId || msg.sourceId === 0)) {
				// CombatEventCrateCollected (0x07)
				this.triggerLootPopup(msg.gold, msg.wood);
			}
		} else if (msg.type === 'portMarket') {
			this.entityStore.applyPortMarket(msg);
			this.portMarketState = msg;
		}
	}

	public triggerDamageFlash(): void {
		this.isDamageFlash = true;
		setTimeout(() => {
			this.isDamageFlash = false;
		}, 350);
	}

	public triggerLootPopup(gold: number, wood: number): void {
		soundEngine.playGoldChime();
		const id = this.nextLootId++;
		let text = `+${gold} Gold`;
		if (wood > 0) text += ` • +${wood} Wood`;
		this.lootNotifications = [...this.lootNotifications, { id, text }];
		setTimeout(() => {
			this.lootNotifications = this.lootNotifications.filter((n) => n.id !== id);
		}, 2800);
	}

	public triggerRepairNotification(text: string, type: 'repair' | 'warning' = 'repair'): void {
		const id = this.nextLootId++;
		this.lootNotifications = [
			...this.lootNotifications,
			{ id, text, isRepair: type === 'repair', isWarning: type === 'warning' }
		];
		setTimeout(() => {
			this.lootNotifications = this.lootNotifications.filter((n) => n.id !== id);
		}, 2800);
	}

	public triggerRepair(): boolean {
		if (this.isDead) return false;
		if (this.selfHp >= this.selfMaxHp) {
			this.triggerRepairNotification('Hull is already at full integrity!', 'warning');
			return false;
		}
		if (this.selfWood <= 0) {
			this.triggerRepairNotification('No wood planks to repair hull!', 'warning');
			return false;
		}
		if (this.repairCooldownMs > 0) {
			return false;
		}
		this.repairCooldownMs = 1000;
		this.inputController.requestRepair();
		return true;
	}

	public setTool(tool: 'cannon' | 'hook'): void {
		this.activeTool = tool;
		this.callbacks.onAimModeChange?.(tool);
	}

	public toggleTool(): void {
		this.setTool(this.activeTool === 'cannon' ? 'hook' : 'cannon');
	}

	public toggleCamera(): 'tactical' | 'chase' {
		this.cameraMode = this.cameraMode === 'tactical' ? 'chase' : 'tactical';
		return this.cameraMode;
	}

	public toggleChart(): void {
		this.chartOpen = !this.chartOpen;
	}

	public handlePortAction(actionType: number, itemId: number, qty: number): void {
		if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
		const packet = encodeCmdPortAction({
			actionType,
			itemIdOrTargetId: itemId,
			quantityOrAmount: qty
		});
		this.socket.send(packet);
	}

	public handleToggleDock(): void {
		if (this.isDocked) {
			this.dockingChannelRemaining = 0;
			this.inputController.requestToggleDock();
		} else if (this.nearbyIsland) {
			if (this.isChannelingDock) {
				this.dockingChannelRemaining = 0;
			} else {
				this.dockingChannelRemaining = 5.0;
				this.inputController.furlSails();
			}
		}
	}

	public triggerPrimaryAction(aim: AimInfo | null): void {
		if (this.isDocked || this.isDead || !aim) return;
		if (this.activeTool === 'cannon') {
			this.triggerFire(aim);
		} else {
			this.triggerHook(aim);
		}
	}

	public triggerFire(aim: Pick<AimInfo, 'aimYaw' | 'aimPitchDist' | 'validArc' | 'arcSide'>): void {
		if (this.isDocked || this.cannonCooldownMs > 0) return;
		if (aim.validArc) {
			this.cannonCooldownMs = 2000;
			const side = aim.arcSide ?? 'starboard';
			if (side === 'port') {
				this.inputController.setFlag(InputFlag.FirePort, true);
			} else {
				this.inputController.setFlag(InputFlag.FireStbd, true);
			}
			this.callbacks.onBroadsideFired?.(aim.aimYaw, aim.aimPitchDist, side);
		}
	}

	public triggerHook(
		aim: Pick<AimInfo, 'aimYaw' | 'aimPitchDist' | 'waterHitPoint' | 'hitCrate'>
	): void {
		if (this.isDocked || this.hookCooldownMs > 0) return;
		this.hookCooldownMs = 2000;
		this.inputController.setFlag(InputFlag.ThrowHook, true);

		if (aim.hitCrate) {
			this.callbacks.onSalvageReeled?.(aim.hitCrate.id, aim.hitCrate.x, aim.hitCrate.z);
		} else {
			const adx = aim.waterHitPoint.x - this.selfPos.x;
			const adz = aim.waterHitPoint.z - this.selfPos.z;
			const aDist = Math.sqrt(adx * adx + adz * adz) || 1;
			const clampDist = Math.min(HOOK_MAX_RANGE, aDist);
			const targetX = this.selfPos.x + (adx / aDist) * clampDist;
			const targetZ = this.selfPos.z + (adz / aDist) * clampDist;
			this.callbacks.onSalvageMissed?.(targetX, targetZ);
		}
	}

	public handleRespawn(): void {
		this.inputController.requestRespawn();
		this.showDeathModal = false;
		if (this.socket && this.socket.readyState === WebSocket.OPEN) {
			const cmd = this.inputController.sampleCommand({
				aimYaw: this.selfHeading,
				aimPitchDist: 50
			});
			const packet = encodeCmdInput(cmd);
			this.socket.send(packet);
		}
	}

	public handleReturnToLobby(): void {
		this.disconnect();
		this.embarked = false;
		this.showDeathModal = false;
		this.isDead = false;
		this.callbacks.onRestoreSelfShip?.();
	}

	public sampleInputTick(
		aim: { aimYaw: number; aimPitchDist: number } | null
	): SampledCommand | null {
		if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return null;

		if (this.isDead) {
			const cmd = this.inputController.sampleCommand({
				aimYaw: this.selfHeading,
				aimPitchDist: 50
			});
			if ((cmd.flags & InputFlag.Respawn) !== 0) {
				const packet = encodeCmdInput(cmd);
				this.socket.send(packet);
			}
			return cmd;
		}

		this.inputController.setCurrentSpeed(this.selfSpeed);

		const activeAim = aim ?? { aimYaw: this.selfHeading, aimPitchDist: 50 };

		this.cannonCooldownMs = Math.max(0, this.cannonCooldownMs - 50);
		this.hookCooldownMs = Math.max(0, this.hookCooldownMs - 50);
		this.repairCooldownMs = Math.max(0, this.repairCooldownMs - 50);

		// Critical structural integrity warning (< 25% HP)
		if (!this.isDead && this.selfHp > 0 && this.selfHp <= this.selfMaxHp * 0.25) {
			soundEngine.playCreakWarning();
		}

		// Manage anchor-drop channeling countdown
		if (this.dockingChannelRemaining > 0) {
			this.dockingChannelRemaining = Math.max(0, this.dockingChannelRemaining - 0.05);
			if (this.inputController.getThrottle() > 0 || !this.nearbyIsland) {
				this.dockingChannelRemaining = 0;
			} else if (this.dockingChannelRemaining <= 0.001) {
				this.dockingChannelRemaining = 0;
				this.inputController.requestToggleDock();
			}
		}

		// Manage combat lockout countdown
		if (this.inCombat) {
			this.combatLockoutRemaining = 10.0;
		} else if (this.combatLockoutRemaining > 0) {
			this.combatLockoutRemaining = Math.max(0, this.combatLockoutRemaining - 0.05);
		}

		const cmd = this.inputController.sampleCommand(activeAim);
		this.selfThrottle = cmd.throttle;
		this.selfRudder = cmd.rudder;
		this.callbacks.onControlsChange?.(cmd.rudder, cmd.throttle);

		const packet = encodeCmdInput({
			seq: cmd.seq,
			throttle: cmd.throttle,
			rudder: cmd.rudder,
			aimYaw: cmd.aimYaw,
			aimPitchDist: cmd.aimPitchDist,
			flags: cmd.flags
		});

		this.socket.send(packet);
		return cmd;
	}

	public disconnect(): void {
		if (this.socket) {
			this.socket.close();
			this.socket = null;
		}
	}
}
