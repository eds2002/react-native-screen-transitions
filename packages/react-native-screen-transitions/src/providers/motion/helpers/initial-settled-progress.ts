import type { SnapPoint } from "../../../types/screen.types";

type InitialSettledProgressOptions = {
	snapPoints?: SnapPoint[];
	initialSnapIndex?: number;
};

export function getInitialSettledProgress({
	snapPoints,
	initialSnapIndex = 0,
}: InitialSettledProgressOptions): number {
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
