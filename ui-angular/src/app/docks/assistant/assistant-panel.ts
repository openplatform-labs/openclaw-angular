import {
  afterEveryRender,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  linkedSignal,
  type Signal,
  signal,
  untracked,
} from "@angular/core";
import type { AssistantDockOwner } from "@ui/app/assistant-dock.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import {
  createAssistantPanel,
  type AssistantPanelOwner,
  type AssistantPanelProps,
} from "@ui/components/assistant-panel-controller.ts";
import { type DockView, readDock } from "../../shared/panel/dock";
import { createAfterRender } from "../terminal/after-render";

export type { AssistantPanelOwner };

/**
 * What the page shows and which conversations are allowed. An object with getters works too: the
 * panel follows the signals that they read. What is missing has the default of ui/src.
 */
export type AssistantPanelInputs = Partial<Readonly<AssistantPanelProps>>;

/** `openclaw-assistant-panel` with the members that ui/src has on it. */
export type AssistantPanelElement = HTMLElement &
  AssistantPanelProps &
  Pick<AssistantDockOwner, "openSession" | "closeSession"> & {
    toggle(): void;
    handleToggleRequest(event: Event): void;
    readonly openSessionKey: string | null;
    readonly assistantPanelOpen: boolean;
    readonly updateComplete: Promise<boolean>;
  };

export type AssistantPanel = {
  readonly element: AssistantPanelElement;
  /** The same object after each change of the panel, so read what you need from it anew. */
  readonly state: Signal<AssistantPanelOwner>;
  readonly dock: Signal<DockView>;
};

const DEFAULTS: AssistantPanelProps = {
  context: undefined,
  custodianAvailable: false,
  homeAvailable: false,
  custodianSuppressed: false,
  firstUse: false,
  pageSessionKey: "",
  onNavigate: undefined,
  getPrimaryChatPane: undefined,
  pageAgentId: "",
  pageRouteId: "chat",
  pageRouteFailed: false,
  minimizeRequestId: 0,
  store: undefined,
};

type InputName = keyof AssistantPanelProps;
// SAFETY: the object literal above has the members of AssistantPanelProps and no others.
const NAMES = Object.keys(DEFAULTS) as InputName[];

/** Makes one input a member of the element. A value that is set there holds until the next input. */
function connectInput<Key extends InputName>(
  element: HTMLElement,
  name: Key,
  inputs: () => AssistantPanelInputs,
  changed: () => void,
): () => unknown {
  const given = computed(() => {
    const value: AssistantPanelProps[Key] | undefined = inputs()[name];
    return value ?? DEFAULTS[name];
  });
  const current = linkedSignal(() => given());
  Object.defineProperty(element, name, {
    configurable: true,
    enumerable: true,
    get: () => current(),
    set(value: AssistantPanelProps[Key]) {
      if (!Object.is(untracked(current), value)) {
        current.set(value);
        untracked(changed);
      }
    },
  });
  return current;
}

function defineMembers(
  element: HTMLElement,
  owner: () => AssistantPanelOwner,
  afterRender: (callback: () => void) => void,
): AssistantPanelElement {
  const members: PropertyDescriptorMap = {
    openSessionKey: { get: () => owner().openSessionKey },
    assistantPanelOpen: { get: () => owner().dockLayout.open },
    updateComplete: {
      get: () =>
        element.isConnected
          ? new Promise<boolean>((resolve) => afterRender(() => resolve(true)))
          : Promise.resolve(false),
    },
    openSession: {
      value: (...args: Parameters<AssistantPanelOwner["openSession"]>) =>
        owner().openSession(...args),
    },
    closeSession: { value: (activation?: object) => owner().closeSession(activation) },
    toggle: { value: () => owner().toggle() },
    handleToggleRequest: { value: (event: Event) => owner().handleToggleRequest(event) },
  };
  for (const [name, member] of Object.entries(members)) {
    Object.defineProperty(element, name, { ...member, configurable: true });
  }
  // SAFETY: with the inputs, these are all the members that AssistantPanelElement adds.
  return element as AssistantPanelElement;
}

/**
 * The assistant panel on the element of a component, in an injection context. The rules are those
 * of ui/src: which conversation it shows, when the page shows the same one already, the wait for the
 * first chat, the dock and its saved widths, and whether page or dock has the message box.
 * It starts working after the first render that has the element in the document.
 */
export function connectAssistantPanel(options: {
  element: HTMLElement;
  inputs: () => AssistantPanelInputs;
  context: ApplicationContext | undefined;
  /** Called once the panel works. The returned function runs when the panel is destroyed. */
  mounted: (element: AssistantPanelElement) => (() => void) | void;
}): AssistantPanel {
  const destroyRef = inject(DestroyRef);
  const stops: (() => void)[] = [];
  const afterRender = createAfterRender(inject(Injector));
  const reads = NAMES.map((name) =>
    connectInput(options.element, name, options.inputs, () => owner.inputsChanged()),
  );
  const element = defineMembers(options.element, () => owner, afterRender);
  const owner = createAssistantPanel(element, (callback) =>
    afterRender(() => {
      const stop = callback();
      if (stop) {
        stops.push(stop);
      }
    }),
  );

  const revision = signal(0);
  stops.push(owner.subscribe(() => revision.update((value) => value + 1)));
  effect(() => {
    reads.forEach((read) => read());
    untracked(() => owner.inputsChanged());
  });

  const connect = () => {
    if (destroyRef.destroyed || !element.isConnected) {
      return;
    }
    waiting.destroy();
    owner.attach(options.context);
    // The panel listens after the next render, and only then can the frame repeat an action.
    afterRender(() => {
      const unmount = options.mounted(element);
      if (unmount) {
        stops.push(unmount);
      }
    });
  };
  const waiting = afterEveryRender({ mixedReadWrite: () => untracked(connect) });
  destroyRef.onDestroy(() => {
    stops.forEach((stop) => stop());
    // Angular may take the element out of the document only after this.
    owner.claimInput("page");
  });

  return {
    element,
    state: computed(() => (revision(), owner), { equal: () => false }),
    dock: computed(() => (revision(), readDock(owner.dockLayout))),
  };
}
