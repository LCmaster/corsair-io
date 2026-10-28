/**
 * UI-only state for the full-world sea chart overlay (M key).
 * It is deliberately separate from InputController so toggling the chart can never
 * change throttle, rudder, flags or sequence numbers sent to the server.
 */
export class ChartToggle {
	isOpen = false;

	/** Returns true when the key changed the chart state. Auto-repeat events are ignored. */
	handleKeyDown(code: string, repeat: boolean): boolean {
		if (code !== 'KeyM' || repeat) return false;
		this.isOpen = !this.isOpen;
		return true;
	}

	reset(): void {
		this.isOpen = false;
	}
}
