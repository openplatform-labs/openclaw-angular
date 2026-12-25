import {
  afterEveryRender,
  computed,
  DestroyRef,
  effect,
  inject,
  InjectionToken,
  type Injector,
  linkedSignal,
  runInInjectionContext,
  type Signal,
  signal,
  untracked,
} from "@angular/core";
import type { BrowserPanel as BrowserController } from "@ui/components/browser/browser-panel-owner.ts";
import {
  type BrowserPanelElement,
  createBrowserPanelPresentation,
  type BrowserPanelInputs as OwnerInputs,
  type BrowserPanelPresentation,
} from "@ui/components/browser/browser-panel-presentation.ts";
import { adapterInjector, type AdapterOptions } from "../../core/adapters/owner-context";
import { type DockView, readDock } from "../../shared/panel/dock";
import { iconFor } from "../../shared/ui/icons";
import { createAfterRender } from "../terminal/after-render";

export type { BrowserController, BrowserPanelElement };

/**
 * Where the panel is and what it is connected to. An object with getters works too: the panel
 * follows the signals that they read. What is missing or undefined has the default of ui/src.
 */
export type BrowserPanelInputs = { readonly [Key in keyof OwnerInputs]?: OwnerInputs[Key] };

/** What the parts of the panel draw. */
export type BrowserPanelParts = {
  /** The inputs, whose members a template or a computed tracks. */
  readonly inputs: Readonly<
    Pick<
      OwnerInputs,
      "agentId" | "embedded" | "fetchFavicon" | "mobilePresentation" | "tabsInHeader"
    >
  >;
  /** The same object after each change of the panel, so read what you need from it anew. */
  readonly browser: Signal<BrowserController>;
  readonly dock: Signal<DockView>;
  setDock(placement: "bottom" | "right"): void;
  close(): void;
};

/** The panel that a part belongs to. */
export const BROWSER_PANEL = new InjectionToken<BrowserPanelParts>("BrowserPanel");

export type BrowserPanel = BrowserPanelParts & {
  readonly element: BrowserPanelElement;
  /** The panel is open, and something can be browsed. */
  readonly shown: Signal<boolean>;
  /** The panel follows events, and may ask the Gateway for tabs. */
  readonly attached: Signal<boolean>;
};

export type BrowserPanelOptions = AdapterOptions & {
  /** The host element of the component, `<openclaw-browser-panel>`. */
  element: HTMLElement;
  inputs: () => BrowserPanelInputs;
  /** Called once the panel works. The returned function runs when the panel is destroyed. */
  mounted?: (element: BrowserPanelElement) => (() => void) | void;
};

const INPUT_DEFAULTS: OwnerInputs = {
  client: null,
  available: false,
  remoteAvailable: true,
  suppressed: false,
  resourceBasePath: "",
  authToken: null,
  embedded: false,
  tabsInHeader: false,
  mobilePresentation: false,
  fetchFavicon: undefined,
  presented: false,
  refreshOnPresentation: true,
  agentId: null,
  sessionKey: "",
  sessionTabs: [],
  preferredTab: undefined,
  fixedTab: undefined,
  dashboardTarget: undefined,
};

type InputName = keyof OwnerInputs;
// SAFETY: the object literal above has the members of OwnerInputs and no others.
const INPUT_NAMES = Object.keys(INPUT_DEFAULTS) as InputName[];

type PanelInput = {
  readonly name: InputName;
  read(): unknown;
  define(element: HTMLElement, assigned: (name: InputName, value: unknown) => void): void;
};

/** A value that is set on the element holds until the owner gives another one. */
function createInput<Key extends InputName>(
  name: Key,
  inputs: () => BrowserPanelInputs,
): PanelInput {
  const given = computed((): OwnerInputs[Key] => {
    const value: OwnerInputs[Key] | undefined = inputs()[name];
    return value ?? INPUT_DEFAULTS[name];
  });
  const current = linkedSignal(() => given());
  return {
    name,
    read: current,
    define(element, assigned) {
      Object.defineProperty(element, name, {
        configurable: true,
        enumerable: true,
        get: () => current(),
        set(value: OwnerInputs[Key]) {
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
  inputs: () => BrowserPanelInputs,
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
    element: element as HTMLElement & OwnerInputs,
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

const TAB_ICONS = { native: iconFor("monitor"), remote: iconFor("globe") };

/** The icon of a tab as data. The one that ui/src makes is an element, which no header here draws. */
export const browserTabIcon = (tab: BrowserController["tabs"][number] | undefined) =>
  TAB_ICONS[tab?.kind === "native" ? "native" : "remote"];

/** The members that the frame, the header of the chat panel and the boards use on the element. */
function defineMembers(element: HTMLElement, owner: BrowserPanelPresentation): BrowserPanelElement {
  Object.defineProperty(element, "hostedTabs", {
    configurable: true,
    get: () => {
      const { tabs } = owner.browser;
      return owner.hostedTabs.map((tab, index) => ({ ...tab, icon: browserTabIcon(tabs[index]) }));
    },
  });
  Object.defineProperty(element, "activeHostedTabId", {
    configurable: true,
    get: () => owner.activeHostedTabId,
  });
  Object.defineProperty(element, "updateComplete", {
    configurable: true,
    get: () => (element.isConnected ? owner.updateComplete : Promise.resolve(false)),
  });
  const methods = [
    "browserPanelIsOpen",
    "toggle",
    "handleToggleRequest",
    "selectHostedTab",
    "closeHostedTab",
  ] as const;
  for (const name of methods) {
    Object.defineProperty(element, name, { configurable: true, value: owner[name] });
  }
  // SAFETY: with the inputs, these are all the members that BrowserPanelElement adds.
  return element as BrowserPanelElement;
}

/**
 * The browser panel on the element of a component. The rules are those of ui/src: tabs of the
 * agent's browser and of a native app, the live picture or screenshots, input, sign-in, control,
 * annotations for the chat, and the dock.
 *
 * The panel starts working after the first render that has the element in the document.
 */
export function createBrowserPanel(options: BrowserPanelOptions): BrowserPanel {
  const injector = adapterInjector(createBrowserPanel, options);
  return runInInjectionContext(injector, () => buildPanel(options, injector));
}

function buildPanel(options: BrowserPanelOptions, injector: Injector): BrowserPanel {
  const destroyRef = inject(DestroyRef);
  const inputs = connectInputs(options.element, options.inputs, (name) =>
    owner.inputsChanged(name),
  );
  const owner = createBrowserPanelPresentation(inputs.element, createAfterRender(injector));
  const element = defineMembers(options.element, owner);

  const revision = signal(0);
  const unsubscribe = owner.subscribe(() => revision.update((value) => value + 1));
  effect(() => inputs.compare());

  const attached = signal(false);
  let detach: (() => void) | undefined;
  let unmount: (() => void) | void;
  const connect = () => {
    if (!attached() && !destroyRef.destroyed && element.isConnected) {
      waiting.destroy();
      attached.set(true);
      detach = owner.attach();
      unmount = options.mounted?.(element);
    }
  };
  const waiting = afterEveryRender({ mixedReadWrite: () => untracked(connect) });
  destroyRef.onDestroy(() => {
    unmount?.();
    detach?.();
    unsubscribe();
  });

  const { dockLayout } = owner;
  return {
    element,
    inputs: element,
    browser: computed(() => (revision(), owner.browser), { equal: () => false }),
    dock: computed(() => (revision(), readDock(dockLayout))),
    shown: computed(() => (revision(), element.available && (element.embedded || dockLayout.open))),
    attached: attached.asReadonly(),
    setDock: (placement) => dockLayout.setDock(placement),
    close: () => owner.closePanel(),
  };
}
