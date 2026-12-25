import {
  ApplicationRef,
  type ComponentRef,
  createComponent,
  EnvironmentInjector,
  type Type,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { analyzeConfigSchema } from "@ui/components/config-form.analyze.ts";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import type { ConfigFormProps } from "@ui/components/config-form.shared.ts";
import { expect } from "vitest";
import { ConfigArray } from "../config-array";
import { ConfigSelect } from "../config-choice";
import { ConfigForm } from "../config-form";
import { ConfigNode } from "../config-node";
import { ConfigObject } from "../config-object";
import { ConfigScalarInput } from "../config-scalar-input";

/**
 * Test support only: substitute for ui/src/test-helpers/config-form-fixtures.tsx, so that the
 * original tests of the form run here unchanged.
 */
export const connectionSchemaFixture = (): ConfigNodeRenderParams["schema"] => ({
  type: "object",
  required: ["host", "port"],
  properties: {
    host: { type: "string", minLength: 1 },
    port: { type: "integer", minimum: 1 },
  },
});

type NodeDefaults = Pick<ConfigNodeRenderParams, "hints" | "unsupported" | "disabled">;
type FixtureOptions<Extra = object> = Omit<ConfigNodeRenderParams, keyof NodeDefaults> &
  Partial<NodeDefaults> &
  Extra;
type Inputs = Record<string, unknown>;

const activeMounts = new WeakMap<HTMLElement, () => void>();

export const disposeConfigFormFixture = (container: HTMLElement): void =>
  activeMounts.get(container)?.();

/** Mounts on the first call for a container and updates the same component after that. */
function fixture<Component, Props>(
  component: Type<Component>,
  read: (props: Props) => Inputs,
  connect?: (component: Component, props: () => Props) => void,
) {
  const mounted = new WeakMap<HTMLElement, (props: Props) => void>();
  return (container: HTMLElement, props: Props): void => {
    let update = mounted.get(container);
    if (!update) {
      disposeConfigFormFixture(container);
      let current = props;
      const ref = mount(component, container, read(props));
      connect?.(ref.instance, () => current);
      update = (next) => {
        current = next;
        setInputs(ref, read(next));
      };
      mounted.set(container, update);
      activeMounts.set(container, () => {
        mounted.delete(container);
        activeMounts.delete(container);
        ref.destroy();
      });
    }
    update(props);
    TestBed.tick();
  };
}

function mount<Component>(
  component: Type<Component>,
  container: HTMLElement,
  inputs: Inputs,
): ComponentRef<Component> {
  const ref = createComponent(component, {
    environmentInjector: TestBed.inject(EnvironmentInjector),
    hostElement: container.appendChild(document.createElement("div")),
  });
  setInputs(ref, inputs);
  TestBed.inject(ApplicationRef).attachView(ref.hostView);
  return ref;
}

function setInputs(ref: ComponentRef<unknown>, inputs: Inputs): void {
  for (const [name, value] of Object.entries(inputs)) ref.setInput(name, value);
}

const params = (options: FixtureOptions) => ({
  hints: {},
  unsupported: new Set<string>(),
  disabled: false,
  ...options,
});

const nodeFixture = (component: Type<unknown>, extra: Inputs = {}) =>
  fixture(component, (options: FixtureOptions) => ({ params: params(options), ...extra }));

export const renderNodeFixture = nodeFixture(ConfigNode);
export const renderArrayFixture = nodeFixture(ConfigArray);
export const renderObjectFixture = nodeFixture(ConfigObject);
export const renderNumberInputFixture = nodeFixture(ConfigScalarInput, {
  kind: "number",
  stepped: true,
});

export const renderTextInputFixture = fixture(
  ConfigScalarInput,
  ({ inputType, ...options }: FixtureOptions<{ inputType: "text" | "number" }>) => ({
    kind: inputType,
    params: params(options),
  }),
);

export const renderSelectFixture = fixture(
  ConfigSelect,
  ({ options, ...rest }: FixtureOptions<{ options: unknown[] }>) => ({
    options,
    params: params(rest),
  }),
);

export const renderConfigFormFixture = fixture(
  ConfigForm,
  (props: ConfigFormProps) => ({
    form: { ...props, canHideAdvanced: props.onHideAdvanced !== undefined },
    onPatch: props.onPatch,
    onRemove: props.onRemove,
    onOpenRaw: props.onOpenRaw,
    onToggleSensitivePath: props.onToggleSensitivePath,
  }),
  (form, props) => {
    form.showAdvancedChange.subscribe((show) =>
      show ? props().onShowAdvanced() : props().onHideAdvanced?.(),
    );
  },
);

export function renderAnalyzedFormFixture(
  container: HTMLElement,
  analysis: ReturnType<typeof analyzeConfigSchema>,
  props: Omit<ConfigFormProps, "schema" | "unsupportedPaths" | "uiHints" | "onShowAdvanced"> &
    Partial<Pick<ConfigFormProps, "uiHints" | "onShowAdvanced">>,
): void {
  renderConfigFormFixture(container, {
    schema: analysis.schema,
    unsupportedPaths: analysis.unsupportedPaths,
    uiHints: {},
    showAdvanced: true,
    onShowAdvanced: () => undefined,
    ...props,
  });
}

export function expectElement<T extends Element>(element: T | null | undefined, label: string): T {
  expect(element instanceof Element, label).toBe(true);
  if (!(element instanceof Element)) throw new Error(`missing ${label}`);
  return element;
}

export async function expandConfigObjects(container: ParentNode): Promise<void> {
  for (;;) {
    const details = container.querySelector<HTMLDetailsElement>("details.cfg-object:not([open])");
    if (!details) return;
    await new Promise<void>((resolve) => {
      details.addEventListener("toggle", () => resolve(), { once: true });
      expectElement(
        details.querySelector<HTMLElement>(":scope > summary"),
        "object summary",
      ).click();
    });
    TestBed.tick();
  }
}
