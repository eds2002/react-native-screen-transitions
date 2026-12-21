import { describe, expect, it } from "bun:test";
import { LifecycleTransitionRequestKind } from "../../providers/motion/hooks/use-transition-values";
import {
	resolveInitialDestinationStyleGate,
	resolveScreenVisibilityGate,
	resolveInitialVisibilityBlocked,
} from "../../providers/motion/helpers/visibility-gate";

describe("resolveScreenVisibilityGate", () => {
	const baseState = {
		hasVisibilityGateOpened: false,
		pendingLifecycleStartBlockCount: 0,
		pendingLifecycleRequestKind: LifecycleTransitionRequestKind.None,
		animationProgress: 1,
		entering: 0,
	};

	it("blocks pending opens before the first transformed frame", () => {
		expect(
			resolveScreenVisibilityGate({
				...baseState,
				pendingLifecycleStartBlockCount: 1,
				pendingLifecycleRequestKind: LifecycleTransitionRequestKind.Open,
				animationProgress: 0,
			}),
		).toEqual({
			shouldBlock: true,
			shouldOpenGate: false,
		});
	});

	it("keeps entering screens blocked while progress is still zero", () => {
		expect(
			resolveScreenVisibilityGate({
				...baseState,
				animationProgress: 0,
				entering: 1,
			}),
		).toEqual({
			shouldBlock: true,
			shouldOpenGate: false,
		});
	});

	it("opens after entering progress has started", () => {
		expect(
			resolveScreenVisibilityGate({
				...baseState,
				animationProgress: 0.01,
				entering: 1,
			}),
		).toEqual({
			shouldBlock: false,
			shouldOpenGate: true,
		});
	});

	it("does not block floating overlays", () => {
		expect(
			resolveScreenVisibilityGate({
				...baseState,
				isFloatingOverlay: true,
				pendingLifecycleStartBlockCount: 1,
				pendingLifecycleRequestKind: LifecycleTransitionRequestKind.Open,
				animationProgress: 0,
			}),
		).toEqual({
			shouldBlock: false,
			shouldOpenGate: false,
		});
	});
});

describe("resolveInitialDestinationStyleGate", () => {
	it("withholds progress-zero styles until the destination is confirmed hidden", () => {
		const beforeVisibilityBlock = resolveInitialDestinationStyleGate({
			shouldPrepareStyles: true,
			isScreenReady: true,
			stylesReady: false,
		});

		expect(beforeVisibilityBlock).toEqual({
			shouldMarkStylesReady: false,
			shouldWithholdStyles: true,
		});

		const visibilityBlockObserved = resolveInitialDestinationStyleGate({
			shouldPrepareStyles: true,
			isScreenReady: false,
			stylesReady: false,
		});

		expect(visibilityBlockObserved).toEqual({
			shouldMarkStylesReady: true,
			shouldWithholdStyles: true,
		});

		const destinationReady = resolveInitialDestinationStyleGate({
			shouldPrepareStyles: true,
			isScreenReady: false,
			stylesReady: visibilityBlockObserved.shouldMarkStylesReady,
		});

		expect(destinationReady).toEqual({
			shouldMarkStylesReady: false,
			shouldWithholdStyles: false,
		});
	});

	it("withholds initial styles when shared-element bounds are explicitly present", () => {
		expect(
			resolveInitialDestinationStyleGate({
				shouldPrepareStyles: true,
				isScreenReady: true,
				stylesReady: false,
				hasBounds: true,
			}),
		).toEqual({
			shouldMarkStylesReady: false,
			shouldWithholdStyles: true,
		});

		expect(
			resolveInitialDestinationStyleGate({
				shouldPrepareStyles: true,
				isScreenReady: false,
				stylesReady: false,
				hasBounds: true,
			}),
		).toEqual({
			shouldMarkStylesReady: true,
			shouldWithholdStyles: true,
		});

		expect(
			resolveInitialDestinationStyleGate({
				shouldPrepareStyles: true,
				isScreenReady: false,
				stylesReady: true,
				hasBounds: true,
			}),
		).toEqual({
			shouldMarkStylesReady: false,
			shouldWithholdStyles: false,
		});
	});

	it("skips withholding initial styles when no shared-element bounds exist", () => {
		expect(
			resolveInitialDestinationStyleGate({
				shouldPrepareStyles: true,
				isScreenReady: true,
				stylesReady: false,
				hasBounds: false,
			}),
		).toEqual({
			shouldMarkStylesReady: false,
			shouldWithholdStyles: false,
		});

		expect(
			resolveInitialDestinationStyleGate({
				shouldPrepareStyles: true,
				isScreenReady: false,
				stylesReady: false,
				hasBounds: false,
			}),
		).toEqual({
			shouldMarkStylesReady: false,
			shouldWithholdStyles: false,
		});
	});
});

// From #161 (Vlad Petrenko).
describe("resolveInitialVisibilityBlocked", () => {
	it("starts the first screen of a stack visible", () => {
		expect(resolveInitialVisibilityBlocked({ isFirstKey: true })).toBe(false);
	});

	it("starts the first screen blocked when it animates on initial mount", () => {
		expect(
			resolveInitialVisibilityBlocked({
				isFirstKey: true,
				animateOnInitialMount: true,
			}),
		).toBe(true);
	});

	it("starts pushed screens blocked until their open transition begins", () => {
		expect(resolveInitialVisibilityBlocked({ isFirstKey: false })).toBe(true);
	});

	it("never blocks floating overlays", () => {
		expect(
			resolveInitialVisibilityBlocked({
				isFloatingOverlay: true,
				isFirstKey: false,
			}),
		).toBe(false);
	});
});
