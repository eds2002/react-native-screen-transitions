import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { BuilderProvider } from "../providers/builder";
import { getMotionStore, MotionProvider } from "../providers/motion";
import { createModuleMock } from "./helpers/mock-module";

const passthrough = ({ children }: { children?: ReactNode }) => children ?? null;
const mockModule = createModuleMock((specifier) =>
	import.meta.resolve(specifier),
);
await mockModule("../providers/orchestrator", () => ({
	OrchestratorProvider: passthrough,
}));
await mockModule("../components/screen-layers", () => ({
	ScreenLayers: passthrough,
}));

const { ScreenTransitionsScreenLayout, ScreenTransitionsStackLayout } =
	await import("../adapters/with-screen-transitions/stack-layout");

const originalRaf = globalThis.requestAnimationFrame;
let renderer: ReactTestRenderer | undefined;

function createMockNavigation(
	routes: Array<{ key: string; name: string }>,
	index: number,
) {
	return {
		addListener: () => () => {},
		dispatch: () => {},
		getState: () => ({
			key: "native-stack",
			index,
			routes,
			routeNames: routes.map((route) => route.name),
			type: "stack",
			stale: false,
		}),
	};
}

function renderAdaptedStack({
	detailOptions,
	wrapper,
}: {
	detailOptions: Record<string, unknown>;
	wrapper?: (children: ReactNode) => ReactNode;
}) {
	const homeRoute = { key: "home-key", name: "Home" };
	const detailRoute = { key: "detail-key", name: "Detail" };
	const routes = [homeRoute, detailRoute];
	const navigation = createMockNavigation(routes, 1);
	const state = navigation.getState();

	const descriptors = {
		[homeRoute.key]: {
			route: homeRoute,
			navigation,
			options: {},
			render: () => null,
		},
		[detailRoute.key]: {
			route: detailRoute,
			navigation,
			options: detailOptions,
			render: () => null,
		},
	};

	const stackTree = (
		<ScreenTransitionsStackLayout
			layoutArgs={{
				state: state as any,
				descriptors: descriptors as any,
				navigation: navigation as any,
				children: (
					<ScreenTransitionsScreenLayout
						screenLayoutArgs={{
							route: detailRoute as any,
							navigation: navigation as any,
							options: detailOptions,
							theme: {},
							children: <>{null}</>,
						}}
					/>
				),
			}}
		/>
	);

	return wrapper ? wrapper(stackTree) : stackTree;
}

function findMotionAnimatedView(tree: ReactTestRenderer) {
	const views = tree.root.findAllByType("AnimatedView" as any);
	const motionView = views.find(
		(node) =>
			node.props.animatedProps &&
			"pointerEvents" in node.props.animatedProps &&
			Array.isArray(node.props.style),
	);
	if (!motionView) {
		throw new Error("Expected MotionProvider AnimatedView");
	}
	return motionView;
}

describe("native-presentation visibility bypass", () => {
	beforeEach(() => {
		globalThis.IS_REACT_ACT_ENVIRONMENT = true;
		globalThis.requestAnimationFrame = (callback) => {
			callback(0);
			return 1;
		};
	});

	afterEach(() => {
		act(() => renderer?.unmount());
		renderer = undefined;
		globalThis.requestAnimationFrame = originalRaf;
	});

	it("keeps pushed native-presented routes visible and interactive when enableTransitions is omitted", () => {
		act(() => {
			renderer = create(renderAdaptedStack({ detailOptions: {} }));
		});

		const motion = getMotionStore("detail-key");
		const view = findMotionAnimatedView(renderer!);

		expect(motion.isScreenReady.get()).toBe(true);
		expect(view.props.style[1]).toEqual({
			opacity: 1,
			transform: [{ translateY: 0 }],
		});
		expect(view.props.animatedProps).toEqual({ pointerEvents: "box-none" });

		motion.state.closing.set(1);
		motion.state.animationProgress.set(0);
		act(() => {
			renderer!.update(renderAdaptedStack({ detailOptions: {} }));
		});

		expect(motion.isScreenReady.get()).toBe(true);
		expect(view.props.style[1]).toEqual({
			opacity: 1,
			transform: [{ translateY: 0 }],
		});
		expect(view.props.animatedProps).toEqual({ pointerEvents: "box-none" });
	});

	it("keeps pushed native-presented routes visible when enableTransitions is false", () => {
		const element = renderAdaptedStack({
			detailOptions: { enableTransitions: false },
		});
		act(() => {
			renderer = create(element);
		});

		const motion = getMotionStore("detail-key");
		const view = findMotionAnimatedView(renderer!);

		expect(motion.isScreenReady.get()).toBe(true);
		expect(view.props.style[1]).toEqual({
			opacity: 1,
			transform: [{ translateY: 0 }],
		});
		expect(view.props.animatedProps).toEqual({ pointerEvents: "box-none" });
	});

	it("still gates pushed routes with enableTransitions: true", () => {
		const detailOptions = {
			enableTransitions: true,
			screenStyleInterpolator: () => ({}),
		};
		act(() => {
			renderer = create(renderAdaptedStack({ detailOptions }));
		});

		const motion = getMotionStore("detail-key");
		motion.state.closing.set(1);
		motion.state.animationProgress.set(0);
		act(() => {
			renderer!.update(renderAdaptedStack({ detailOptions }));
		});

		const view = findMotionAnimatedView(renderer!);
		expect(motion.isScreenReady.get()).toBe(false);
		expect(view.props.style[1].opacity).toBe(0);
		expect(view.props.animatedProps).toEqual({ pointerEvents: "none" });
	});

	it("still honors ancestorIsScreenReady for a native-presented route inside an unready ancestor", () => {
		const parentRoute = { key: "parent-key", name: "Parent" };
		const parentNav = createMockNavigation(
			[{ key: "root-key", name: "Root" }, parentRoute],
			1,
		);
		const parentDescriptor = {
			route: parentRoute,
			navigation: parentNav,
			options: { screenStyleInterpolator: () => ({}) },
			render: () => null,
		};

		const buildTree = () =>
			renderAdaptedStack({
				detailOptions: {},
				wrapper: (children) => (
					<BuilderProvider
						routeKey={parentRoute.key}
						descriptors={{ current: parentDescriptor as any }}
					>
						<MotionProvider>{children}</MotionProvider>
					</BuilderProvider>
				),
			});

		act(() => {
			renderer = create(buildTree());
		});

		const parentMotion = getMotionStore(parentRoute.key);
		const childMotion = getMotionStore("detail-key");

		parentMotion.state.closing.set(1);
		parentMotion.state.animationProgress.set(0);
		act(() => {
			renderer!.update(buildTree());
		});

		expect(parentMotion.isScreenReady.get()).toBe(false);
		expect(childMotion.isScreenReady.get()).toBe(false);

		const getChildView = () => {
			const views = renderer!.root
				.findAllByType("AnimatedView" as any)
				.filter(
					(node) =>
						node.props.animatedProps &&
						"pointerEvents" in node.props.animatedProps &&
						Array.isArray(node.props.style),
				);
			return views[views.length - 1];
		};

		expect(getChildView().props.animatedProps).toEqual({
			pointerEvents: "none",
		});
		expect(getChildView().props.style[1]).toEqual({
			opacity: 1,
			transform: [{ translateY: 0 }],
		});

		parentMotion.state.closing.set(0);
		parentMotion.state.animationProgress.set(1);
		act(() => {
			renderer!.update(buildTree());
		});

		expect(parentMotion.isScreenReady.get()).toBe(true);
		expect(childMotion.isScreenReady.get()).toBe(true);
		expect(getChildView().props.animatedProps).toEqual({
			pointerEvents: "box-none",
		});
	});
});
