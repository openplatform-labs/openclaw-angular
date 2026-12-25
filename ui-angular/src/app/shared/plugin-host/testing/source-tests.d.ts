/** Test support of ui/src, which `prepare:ui` declares only inside ui/src/test-helpers. */
declare module "@ui/plugins/control-ui-view.test-support.ts" {
  import type { vi } from "vitest";
  import type {
    ControlUiHost,
    ControlUiReplacement,
    ControlUiSurfaceProps,
    ControlUiViewContext,
  } from "@openclaw-src/plugin-sdk/control-ui.ts";
  import type { ApplicationContext } from "@ui/app/context.ts";

  type Surface = "workspace" | "composer";
  type Fn = ReturnType<typeof vi.fn>;

  export function createInertViewHost(signal: AbortSignal): ControlUiHost;
  export function composerProps(
    overrides?: Partial<ControlUiSurfaceProps["composer"]>,
  ): ControlUiSurfaceProps["composer"];
  export function replacement<S extends Surface>(
    surface: S,
    mount: ControlUiReplacement<S>["mount"],
  ): ControlUiReplacement<S>;
  export function recordReplacement<S extends Surface>(
    surface: S,
    content: string | ((context: ControlUiViewContext<ControlUiSurfaceProps[S]>) => string),
    updates?: boolean,
  ): {
    view: ControlUiReplacement<S>;
    contexts: ControlUiViewContext<ControlUiSurfaceProps[S]>[];
    roots: HTMLElement[];
    dispose: Fn;
    mount: Fn;
  };
  export function createViewRuntime(
    initial?: ControlUiReplacement,
    options?: { pluginId?: string; key?: string; request?: Fn; hostInvalidation?: boolean },
  ): {
    context: ApplicationContext;
    listeners: Set<() => void>;
    reportError: Fn;
    request: Fn;
    invalidate(): void;
    select(value?: ControlUiReplacement): void;
  };
}
