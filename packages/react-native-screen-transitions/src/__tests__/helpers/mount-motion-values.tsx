import { afterEach } from "bun:test";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import {
	type BaseDescriptor,
	BuilderProvider,
} from "../../providers/builder";
import { useMotionValues } from "../../providers/motion/hooks/use-motion-values";
import type { MotionValues } from "../../providers/motion/types";

const renderers: ReactTestRenderer[] = [];
let nextId = 0;

afterEach(() => {
	act(() => {
		for (const renderer of renderers.splice(0)) renderer.unmount();
	});
});

export function mountMotionValues(): MotionValues {
	const routeKey = `motion-values-${++nextId}`;
	const current: BaseDescriptor = {
		route: { key: routeKey, name: routeKey },
		navigation: {
			getState: () => ({
				key: "test-stack",
				index: 1,
				routes: [{ key: "previous" }, { key: routeKey }],
			}),
			dispatch: () => {},
		},
		options: {},
	};
	let values: MotionValues;
	function Fixture() {
		values = useMotionValues();
		return null;
	}
	act(() => {
		renderers.push(
			create(
				<BuilderProvider routeKey={routeKey} descriptors={{ current }}>
					<Fixture />
				</BuilderProvider>,
			),
		);
	});
	return values!;
}
