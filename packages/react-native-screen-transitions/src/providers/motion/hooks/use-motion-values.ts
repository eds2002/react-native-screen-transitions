import { useMemo, useState } from "react";
import { useSharedValue } from "react-native-reanimated";
import type { ActiveGesture } from "../../../types/gesture.types";
import { useBuilderStore } from "../../builder";
import type {
	MotionAnimationValues,
	MotionGestureValues,
	MotionValues,
} from "../types";
import { useTransitionValues } from "./use-transition-values";

function useInitialProgress(): number {
	const isFirstKey = useBuilderStore((store) => store.derivations.isFirstKey);
	const animateOnInitialMount = useBuilderStore(
		(store) => store.options.experimental_animateOnInitialMount,
	);
	const snapPoints = useBuilderStore((store) => store.options.snapPoints);
	const initialSnapIndex = useBuilderStore(
		(store) => store.options.initialSnapIndex ?? 0,
	);

	if (!isFirstKey || animateOnInitialMount) {
		return 0;
	}

	if (!snapPoints?.length) {
		return 1;
	}

	const clampedIndex = Math.min(
		Math.max(0, initialSnapIndex),
		snapPoints.length - 1,
	);
	const snapPoint = snapPoints[clampedIndex];
	return typeof snapPoint === "number" ? snapPoint : 0;
}

function useAnimationValues(): MotionAnimationValues {
	// Start the first screen at its settled progress so initial mounts never
	// render off-screen before useOpenTransitionIntent's layout effect runs.
	const initialProgress = useInitialProgress();
	const values = {
		transitionProgress: useSharedValue(initialProgress),
		visualProgress: useSharedValue(initialProgress),
		willAnimate: useSharedValue(0),
		closing: useSharedValue(0),
		progressAnimating: useSharedValue(0),
		progressSettled: useSharedValue(1),
		entering: useSharedValue(0),
	};
	const [state] = useState(values);
	return state;
}

function useGestureValues(): MotionGestureValues {
	const progressBaseline = useSharedValue(0);
	const progressDeltaX = useSharedValue(0);
	const progressDeltaY = useSharedValue(0);
	const lockedSnapPoint = useSharedValue<number | null>(null);
	const normX = useSharedValue(0);
	const normY = useSharedValue(0);
	const scale = useSharedValue(1);
	const normScale = useSharedValue(0);
	const dismissing = useSharedValue(0);
	const dragging = useSharedValue(0);
	const settling = useSharedValue(0);
	const initiator = useSharedValue<ActiveGesture | null>(null);

	const values = {
		x: useSharedValue(0),
		y: useSharedValue(0),
		normX,
		normY,
		velocity: useSharedValue(0),
		scale,
		normScale,
		focalX: useSharedValue(0),
		focalY: useSharedValue(0),
		pinchOriginX: useSharedValue(0),
		pinchOriginY: useSharedValue(0),
		rotation: useSharedValue(0),
		raw: {
			x: useSharedValue(0),
			y: useSharedValue(0),
			normX: useSharedValue(0),
			normY: useSharedValue(0),
			scale: useSharedValue(1),
			normScale: useSharedValue(0),
			rotation: useSharedValue(0),
		},
		internal: {
			progressBaseline,
			progressDeltaX,
			progressDeltaY,
			carry: {
				x: useSharedValue(0),
				y: useSharedValue(0),
				normX: useSharedValue(0),
				normY: useSharedValue(0),
			},
			lockedSnapPoint,
			snapshot: {
				x: useSharedValue(0),
				y: useSharedValue(0),
				normX: useSharedValue(0),
				normY: useSharedValue(0),
				velocity: useSharedValue(0),
				scale: useSharedValue(1),
				normScale: useSharedValue(0),
				focalX: useSharedValue(0),
				focalY: useSharedValue(0),
				pinchOriginX: useSharedValue(0),
				pinchOriginY: useSharedValue(0),
				rotation: useSharedValue(0),
				raw: {
					x: useSharedValue(0),
					y: useSharedValue(0),
					normX: useSharedValue(0),
					normY: useSharedValue(0),
					scale: useSharedValue(1),
					normScale: useSharedValue(0),
					rotation: useSharedValue(0),
				},
				active: useSharedValue<ActiveGesture | null>(null),
			},
		},
		dismissing,
		dragging,
		settling,
		initiator,
	};
	const [state] = useState(values);
	return state;
}

export function useMotionValues(): MotionValues {
	const animations = useAnimationValues();
	const gesture = useGestureValues();
	const transition = useTransitionValues();

	return useMemo(
		() => ({ ...animations, ...gesture, ...transition }),
		[animations, gesture, transition],
	);
}
