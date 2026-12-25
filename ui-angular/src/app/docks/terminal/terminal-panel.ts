import {
  afterEveryRender,
  computed,
  DestroyRef,
  effect,
  inject,
  type Injector,
  linkedSignal,
  runInInjectionContext,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { TerminalInputs } from "@ui/components/terminal/terminal-panel-session-types.ts";
import type { OpenClawTerminalPanel } from "@ui/components/terminal/terminal-panel.ts";
import { adapterInjector, type AdapterOptions } from "../../core/adapters/owner-context";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { createAfterRender } from "./after-render";
import { createPanelOwner, type PanelOwner } from "./panel-owner";
import {
  bindTerminalRenderer,
  TERMINAL_RENDERER,
  type TerminalRenderer,
  type TerminalSessionTab,
} from "./renderer";

export type { TerminalRouteTarget } from "@ui/components/terminal/terminal-panel-session-types.ts";
export type TerminalPanelElement = OpenClawTerminalPanel;

/**
 * Where the panel is and what it is connected to. An object with getters works too: the panel
 * follows the signals that they read. What is missing or undefined has the default of ui/src.
 */
export type TerminalPanelInputs = {
  readonly [Key in keyof TerminalInputs]?: TerminalInputs[Key];
};

/** What the view shows, with real types for the parts that ui/src leaves untyped here. */
export type TerminalPanelView = Omit<PanelOwner["viewState"], "activeTab" | "tabs"> & {
  activeTab: TerminalSessionTab | undefined;
  tabs: readonly TerminalSessionTab[];
};

export type TerminalPanelOptions = AdapterOptions & {
  /** The host element of the component, `<openclaw-terminal-panel>`. */
  element: HTMLElement;
  inputs: () => TerminalPanelInputs;
  /** Called once the panel works. The returned function runs when the panel is destroyed. */
  mounted?: (element: TerminalPanelElement) => (() => void) | void;
  /** By default those of the application. */
  context?: ApplicationContext;
  renderer?: TerminalRenderer;
};

const INPUT_DEFAULTS: TerminalInputs = {
  gatewayConnected: true,
  mobile: false,
  client: null,
  agentId: null,
  sessionKey: null,
  available: false,
  suppressed: false,
  themeMode: "dark",
  basePath: "",
  fullscreen: false,
  embedded: false,
  openingInput: undefined,
  onClose: undefined,
  tabsInHeader: false,
  page: false,
  routeTarget: null,
};

type InputName = keyof TerminalInputs;
// SAFETY: the object literal above has the members of TerminalInputs and no others.
const INPUT_NAMES = Object.keys(INPUT_DEFAULTS) as InputName[];

type PanelInput = {
  readonly name: InputName;
  read(): unknown;
  define(element: HTMLElement, assigned: (name: InputName, value: unknown) => void): void;
};

/** A value that the panel sets itself, such as the agent of a request, holds until the next input. */
function createInput<Key extends InputName>(
  name: Key,
  inputs: () => TerminalPanelInputs,
): PanelInput {
  const given = computed((): TerminalInputs[Key] => inputs()[name] ?? INPUT_DEFAULTS[name]);
  const current = linkedSignal(() => given());
  return {
    name,
    read: current,
    define(element, assigned) {
      Object.defineProperty(element, name, {
        configurable: true,
        enumerable: true,
        get: () => current(),
        set(value: TerminalInputs[Key]) {
          current.set(value);
          untracked(() => assigned(name, value));
        },
      });
    },
  };
}

/**
 * Makes the inputs members of the element, and reports what changed after the first `compare`. A
 * value set on the element is reported at once, so that `updateComplete` waits for it.
 */
function connectInputs(
  element: HTMLElement,
  inputs: () => TerminalPanelInputs,
  changed: (name: InputName) => void,
) {
  const all = INPUT_NAMES.map((name) => createInput(name, inputs));
  let known: Map<InputName, unknown> | undefined;
  const note = (name: InputName, value: unknown) => {
    if (known && !Object.is(known.get(name), value)) {
      known.set(name, value);
      changed(name);
    }
  };
  all.forEach((input) => input.define(element, note));
  return {
    // SAFETY: every input is now a member of the element.
    element: element as HTMLElement & TerminalInputs,
    compare() {
      const current = new Map(all.map((input) => [input.name, input.read()]));
      if (known) {
        untracked(() => current.forEach((value, name) => note(name, value)));
      } else {
        known = current;
      }
    },
  };
}

/** The members that the frame, the chat pane and the readiness hook use on the element. */
function defineMembers(element: HTMLElement, owner: PanelOwner): TerminalPanelElement {
  const getters = [
    "hostedTabs",
    "activeHostedTabId",
    "hostedActions",
    "terminalPanelOpen",
    "updateComplete",
  ] as const;
  const methods = [
    "activateTerminalHost",
    "toggle",
    "closeTerminalPanel",
    "hideTerminalPanelForUnavailableSurface",
    "restoreTerminalPanelOpenState",
    "resetTerminalSessionPicker",
    "findTerminalPanelViewport",
    "selectHostedTab",
    "closeHostedTab",
    "handleToggleRequest",
  ] as const;
  for (const name of getters) {
    Object.defineProperty(element, name, { configurable: true, get: () => owner[name] });
  }
  for (const name of methods) {
    Object.defineProperty(element, name, { configurable: true, value: owner[name] });
  }
  // SAFETY: with the inputs, these are all the members that OpenClawTerminalPanel adds.
  return element as TerminalPanelElement;
}

/**
 * The terminal panel on the element of a component. The rules are those of ui/src: tabs and their
 * sessions, restoring them after a reload or a lost connection, the list of running terminals,
 * uploads, the dock position, and the hand-over between the chat and the dock.
 *
 * The view draws `view()`. It gives its elements through `viewportRef` and `fileInputRef` of the
 * view and the refs of the picker, and must keep the viewport element while the panel is open:
 * the terminals are put into it.
 *
 * The panel starts working after the first render that has the element in the document.
 */
export function createTerminalPanel(options: TerminalPanelOptions): TerminalPanel {
  const injector = adapterInjector(createTerminalPanel, options);
  return runInInjectionContext(injector, () => buildPanel(options, injector));
}

export type TerminalPanel = {
  readonly element: TerminalPanelElement;
  readonly view: Signal<TerminalPanelView>;
  /** The panel follows events, and may open terminals. */
  readonly attached: Signal<boolean>;
  /**
   * For an element that enters the document without a render. Otherwise the panel notices it by
   * itself.
   */
  connect(): void;
  /** The element with the actions of the panel that the header of the chat panel adopts. */
  setHostedActions(actions: HTMLElement | undefined): void;
};

function buildPanel(options: TerminalPanelOptions, injector: Injector): TerminalPanel {
  const destroyRef = inject(DestroyRef);
  const context = options.context ?? inject(APPLICATION_CONTEXT);
  bindTerminalRenderer(options.element, options.renderer ?? inject(TERMINAL_RENDERER));

  const inputs = connectInputs(options.element, options.inputs, (name) =>
    owner.inputsChanged(name),
  );
  const owner = createPanelOwner(inputs.element, createAfterRender(injector));
  const element = defineMembers(options.element, owner);
  owner.bindPresentation();

  const revision = signal(0);
  const unsubscribe = owner.subscribe(() => revision.update((value) => value + 1));
  const view = computed(
    (): TerminalPanelView => {
      revision();
      return owner.viewState;
    },
    { equal: () => false },
  );

  effect(() => inputs.compare());

  const attached = signal(false);
  let detach: (() => void) | undefined;
  let unmount: (() => void) | void;
  const connect = () => {
    if (attached() || destroyRef.destroyed || !element.isConnected) {
      return;
    }
    waiting.destroy();
    attached.set(true);
    detach = owner.attach(context);
    unmount = options.mounted?.(element);
  };
  const waiting = afterEveryRender({ mixedReadWrite: () => untracked(connect) });
  destroyRef.onDestroy(() => {
    unmount?.();
    detach?.();
    unsubscribe();
  });

  return {
    element,
    view,
    attached: attached.asReadonly(),
    connect: () => untracked(connect),
    setHostedActions(actions) {
      owner.hostedActionsContent = actions;
      owner.publish();
    },
  };
}
