import { createModuleMock } from "./helpers/mock-module";
import { afterEach, beforeEach, expect, it } from "bun:test";
import { Activity, useLayoutEffect } from "react";
import { Platform } from "react-native";
import { useInterpolatorState } from "../providers/orchestrator/helpers/use-interpolator-state";
import { hydrateTransitionState } from "../providers/motion/animation/helpers/hydrate-transition-state";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { ScrollStore } from "../stores/scroll.store";
import {
	LifecycleTransitionRequestKind,
	useTransitionValues,
} from "../providers/motion/hooks/use-transition-values";
import { getVisibilityBlockOffset } from "../utils/visibility-block-offset";

// Capture native callbacks while running the real options and gesture hooks.
function gesture() {
	const callbacks: Record<string, (...args: any[]) => void> = {};
	const result: Record<string, any> = { callbacks };
	for (const name of [
		"enabled",
		"manualActivation",
		"averageTouches",
		"onTouchesDown",
		"onTouchesMove",
		"onStart",
		"onUpdate",
		"onEnd",
	]) {
		result[name] = (value: any) => {
			if (name.startsWith("on")) callbacks[name] = value;
			return result;
		};
	}
	return result;
}
const nativeGestures = await import("react-native-gesture-handler");
const mockModule = createModuleMock((specifier) => import.meta.resolve(specifier));
await mockModule("react-native-gesture-handler", () => ({
	...nativeGestures,
	Gesture: {
		...nativeGestures.Gesture,
		Pan: gesture,
		Pinch: gesture,
		Simultaneous: (...gestures: unknown[]) => gestures,
	},
}));

const key = "motion-provider-test";
let route: { key: string; name: string; params?: { id: string } } = { key, name: key };
const routes = [{ key: "previous", name: "previous" }, route];
const navigation = { getState: () => ({ routes }) };
let options = {
	gestureEnabled: true,
	gestureDirection: "horizontal" as const,
	gestureSensitivity: 1,
};
await mockModule("../navigators/blank-stack/state/blank-stack.provider", () => ({
	useBlankStackStore: () => {
		throw new Error("Motion must not read Blank Stack");
	},
}));
let dismissRequest: (() => void) | undefined;
let animationState: ReturnType<typeof useTransitionValues>;
await mockModule("../providers/builder", () => ({
	useBuilderStore: (selector: (store: any) => unknown) =>
		selector({
			options,
			derivations: { currentScreenKey: key, isFirstKey: false },
			descriptors: { current: { route, navigation, options } },
		}),
}));
const {
	MotionProvider,
	useMotionStore,
	useOptionalMotionStore,
	getMotionStore,
} = await import("../providers/motion/motion.provider");
type Motion = ReturnType<typeof useMotionStore>;
let local: Motion;
let remote: Motion | null;
let renderer: ReactTestRenderer | undefined;
let readerA: NonNullable<ReturnType<typeof useInterpolatorState>>;
let readerB: NonNullable<ReturnType<typeof useInterpolatorState>>;
function Probe() {
	local = useMotionStore();
	animationState = local.state;
	readerA = useInterpolatorState(local.state)!;
	readerB = useInterpolatorState(local.state)!;
	return null;
}
function RemoteProbe() {
	remote = useOptionalMotionStore(key);
	return null;
}
function Host() {
	return (
		<MotionProvider onDismissRequest={dismissRequest}>
			<Probe />
		</MotionProvider>
	);
}
function tree(mode: "visible" | "hidden" = "visible") {
	return (
		<>
			<RemoteProbe />
			<Activity mode={mode}>
				<Host />
			</Activity>
		</>
	);
}
const originalRaf = globalThis.requestAnimationFrame;
beforeEach(() => {
	route = { key, name: key };
	globalThis.IS_REACT_ACT_ENVIRONMENT = true;
	options = {
		...options,
		gestureSensitivity: 1,
		gestureDirection: "horizontal",
	};
	dismissRequest = undefined;
	globalThis.requestAnimationFrame = (callback) => {
		callback(0);
		return 1;
	};
});
afterEach(() => {
	act(() => renderer?.unmount());
	renderer = undefined;
	ScrollStore.clearBag(key);
	globalThis.requestAnimationFrame = originalRaf;
});

it("updates live gesture options without replacing animation values or resetting an active drag", () => {
	act(() => {
		renderer = create(tree());
	});
	const sharedOptions = local.options;
	const animations = local.state;
	expect(remote).toBe(local);
	expect(local.isScreenReady.get()).toBe(true);
	expect(animations.transitionProgress).toBe(remote?.state.transitionProgress);
	expect(animations).toBe(remote?.state);
	expect(animations.targetProgress).toBe(animationState.targetProgress);
	expect(animations.route).toEqual(route);
	expect(animations.options.gestureSensitivity).toBe(1);
	animations.transitionProgress.set(0.7);
	const pan = local.gestures.panGesture as unknown as ReturnType<
		typeof gesture
	>;
	pan.callbacks.onStart();
	pan.callbacks.onUpdate({
		translationX: 10,
		translationY: 0,
		velocityX: 0,
		velocityY: 0,
	});
	expect(local.state.x.get()).toBe(10);

	options = { ...options, gestureSensitivity: 2 };
	act(() => {
		renderer!.update(tree());
	});
	expect(local.options).toBe(sharedOptions);
	expect(sharedOptions.get().gestureSensitivity).toBe(2);
	expect(local.state.options.gestureSensitivity).toBe(2);
	expect(remote?.state).toBe(local.state);
	expect(local.state.transitionProgress).toBe(animations.transitionProgress);
	expect(animations.transitionProgress.get()).toBe(0.7);
	// A callback retained by the native recognizer must see the latest options.
	pan.callbacks.onUpdate({
		translationX: 20,
		translationY: 0,
		velocityX: 0,
		velocityY: 0,
	});
	expect(local.state.x.get()).toBe(30);

	act(() => {
		renderer!.update(tree("hidden"));
	});
	expect(remote).toBeNull();
	act(() => {
		renderer!.update(tree());
	});
	expect(local.options).toBe(sharedOptions);
	expect(local.state.transitionProgress).toBe(animations.transitionProgress);
	expect(remote).toBe(local);
	expect(animations.transitionProgress.get()).toBe(0.7);
});

it("shares current-screen motion while isolating each orchestrator's output and overrides", () => {
	act(() => {
		renderer = create(tree());
	});
	expect(readerA.transitionProgress).toBe(readerB.transitionProgress);
	expect(readerA.gesture).toEqual(readerB.gesture);
	expect(readerA.gesture.x).toBe(readerB.gesture.x);
	expect(readerA.gesture.internal.snapshot).toBe(readerB.gesture.internal.snapshot);
	const first = hydrateTransitionState(
		readerA,
		{ width: 390, height: 844 },
		{ gestureEnabled: false },
	);
	const second = hydrateTransitionState(
		readerB,
		{ width: 600, height: 900 },
		{ gestureEnabled: true },
	);
	expect(first).not.toBe(second);
	expect(first.options.gestureEnabled).toBe(false);
	expect(second.options.gestureEnabled).toBe(true);
	expect(first.layouts.screen.width).toBe(390);
	expect(second.layouts.screen.width).toBe(600);
	expect(first.gesture).not.toBe(second.gesture);
	expect(local.state.options.gestureEnabled).toBe(true);
});

it("calls the host on a dismissing pan release, but not a cancelled drag", () => {
	let calls = 0;
	dismissRequest = () => {
		calls++;
	};
	act(() => {
		renderer = create(tree());
	});
	local.state.transitionProgress.set(1);
	const pan = local.gestures.panGesture as unknown as ReturnType<
		typeof gesture
	>;
	const event = (translationX: number) => ({
		translationX,
		translationY: 0,
		velocityX: 0,
		velocityY: 0,
	});
	pan.callbacks.onStart();
	local.state.initiator.set("horizontal");
	pan.callbacks.onUpdate(event(10));
	pan.callbacks.onEnd(event(10));
	expect(calls).toBe(0);
	pan.callbacks.onStart();
	local.state.initiator.set("horizontal");
	pan.callbacks.onUpdate(event(350));
	pan.callbacks.onEnd(event(350));
	expect(calls).toBe(1);
});

it("releases keyed motion on unmount and creates fresh values on remount", () => {
	act(() => {
		renderer = create(tree());
	});
	const previous = local.state;
	previous.transitionProgress.set(0.8);
	previous.x.set(42);
	expect(getMotionStore(key).state).toBe(previous);
	act(() => {
		renderer!.update(<RemoteProbe />);
	});
	expect(remote).toBeNull();
	expect(() => getMotionStore(key)).toThrow();
	act(() => {
		renderer!.update(tree());
	});
	expect(local.state.transitionProgress).not.toBe(previous.transitionProgress);
	expect(local.state.x).not.toBe(previous.x);
	expect(local.state.transitionProgress.get()).toBe(0);
	expect(local.state.x.get()).toBe(0);
});

it("derives local readiness before the Motion store is registered", () => {
	let beforeRegistration: boolean | undefined;
	function BeforeRegistration() {
		const motion = useMotionStore();
		useLayoutEffect(() => {
			expect(() => getMotionStore(key)).toThrow();
			motion.state.closing.set(1);
			motion.state.animationProgress.set(0);
			beforeRegistration = motion.isScreenReady.get();
		}, [motion]);
		return null;
	}
	options = {
		...options,
		screenStyleInterpolator: () => ({}),
	} as typeof options;
	act(() => {
		renderer = create(
			<MotionProvider>
				<BeforeRegistration />
			</MotionProvider>,
		);
	});
	expect(beforeRegistration).toBe(false);
	expect(getMotionStore(key).isScreenReady.get()).toBe(false);
});

 it("keeps the closing route params through descriptor updates while its clock advances", () => {
  route = {key, name:key, params:{id:"photo-a"}};
  act(() => {renderer = create(tree());});
  const dimensions = {width:390,height:844};
  hydrateTransitionState(readerA, dimensions);
  local.state.closing.set(1);
  local.state.transitionProgress.set(0.25);
  const output = hydrateTransitionState(readerA, dimensions);
  expect(output.route.params).toEqual({id:"photo-a"});
  route = {...route,params:{id:"photo-b"}};
  act(() => {renderer!.update(tree());});
  local.state.transitionProgress.set(0.1);
  const updated = hydrateTransitionState(readerA, dimensions);
  expect(updated.route.params).toEqual({id:"photo-a"});
  expect(updated.transitionProgress).toBe(0.1);
  local.state.transitionProgress.set(0);
  expect(hydrateTransitionState(readerA,dimensions).route.params).toEqual({id:"photo-a"});
  local.state.closing.set(0);
  expect(hydrateTransitionState(readerA,dimensions).route.params).toEqual({id:"photo-b"});
  local.state.closing.set(1);
  route = {key:"another-route",name:key,params:{id:"photo-c"}};
  act(() => {renderer!.update(tree());});
  expect(hydrateTransitionState(readerA,dimensions).route.params).toEqual({id:"photo-c"});
 });

it.each(["ios", "android"] as const)(
	"blocks unready and closed screen visibility appropriately on %s",
	(os) => {
		const originalOS = Platform.OS;
		(Platform as { OS: string }).OS = os;
		try {
			act(() => {
				renderer = create(tree());
			});

			local.state.actions.requestLifecycleTransition(
				LifecycleTransitionRequestKind.Open,
				1,
			);
			local.state.actions.blockLifecycleStart();
			local.state.animationProgress.set(0);
			act(() => {
				renderer!.update(tree());
			});

			const wrapper = () => renderer!.root.findByType("AnimatedView");
			expect(local.isScreenReady.get()).toBe(false);
			if (os === "android") {
				expect(wrapper().props.style[1]).toEqual({
					opacity: 0,
					transform: [{ translateY: 0 }],
				});
				expect(wrapper().props.animatedProps.pointerEvents).toBe("box-none");
			} else {
				expect(wrapper().props.style[1]).toEqual({
					opacity: 1,
					transform: [{ translateY: getVisibilityBlockOffset(844) }],
				});
				expect(wrapper().props.animatedProps.pointerEvents).toBe("none");
			}

			local.state.actions.unblockLifecycleStart();
			local.state.animationProgress.set(0.01);
			act(() => {
				renderer!.update(tree());
			});

			expect(local.isScreenReady.get()).toBe(true);
			expect(wrapper().props.style[1]).toEqual({
				opacity: 1,
				transform: [{ translateY: 0 }],
			});
			expect(wrapper().props.animatedProps.pointerEvents).toBe("box-none");

			local.state.closing.set(1);
			local.state.animationProgress.set(0);
			act(() => {
				renderer!.update(tree());
			});

			expect(local.isScreenReady.get()).toBe(false);
			expect(wrapper().props.style[1]).toEqual({
				opacity: 0,
				transform: [
					{ translateY: os === "android" ? 0 : getVisibilityBlockOffset(844) },
				],
			});
			expect(wrapper().props.animatedProps.pointerEvents).toBe("none");
		} finally {
			(Platform as { OS: string }).OS = originalOS;
		}
	},
);
