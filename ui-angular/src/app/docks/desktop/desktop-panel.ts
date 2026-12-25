import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  linkedSignal,
  signal,
  type Signal,
  untracked,
} from "@angular/core";
import { desktopCanvas } from "@ui/components/desktop/desktop-client.ts";
import { openDesktopFocus } from "@ui/components/desktop/desktop-focus-window.ts";
import type { DesktopPanelInputs } from "@ui/components/desktop/desktop-panel-inputs.ts";
import {
  createDesktopPanel,
  type DesktopPanelOwner,
} from "@ui/components/desktop/desktop-panel-owner.ts";
import type { SolidBridgeElement } from "@ui/lib/solid-bridge.ts";
import { readDock, type DockView } from "../../shared/panel/dock";
import { createAfterRender } from "../terminal/after-render";
import { createDesktopAppLauncher, type DesktopAppLauncher } from "./desktop-app-launcher";
import { createDesktopAudio, type DesktopAudio } from "./desktop-audio";
import { createDesktopFullscreen, type DesktopFullscreen } from "./desktop-fullscreen";
import {
  createDesktopMobileKeyboard,
  type DesktopMobileKeyboard,
} from "./desktop-mobile-keyboard";
import {
  createDesktopPictureInPicture,
  type DesktopPictureInPicture,
} from "./desktop-picture-in-picture";

type PanelMethods = { handleToggleRequest(event: Event): void };

/** The members that the frame, the chat pane and the Systems page use on the element. */
export type DesktopPanelElement = Omit<
  SolidBridgeElement<DesktopPanelInputs, PanelMethods>,
  "updateComplete"
>;

/** The inputs of the component. Each becomes a member of the element with the same name. */
export type DesktopPanelInputSignals = {
  readonly [Name in keyof DesktopPanelInputs]-?: Signal<DesktopPanelInputs[Name]>;
};

/** What the panel shows, with real types for the parts that ui/src leaves untyped here. */
export type DesktopPanelView = Omit<
  DesktopPanelOwner["view"],
  "audio" | "fullscreenMode" | "launcher" | "mobileKeyboard" | "pictureInPicture"
> & {
  audio: DesktopAudio;
  fullscreenMode: DesktopFullscreen;
  launcher: DesktopAppLauncher;
  mobileKeyboard: DesktopMobileKeyboard;
  pictureInPicture: DesktopPictureInPicture;
};

let instances = 0;

/** Makes one input a member of the element. A value set there holds until the next input. */
function connectInput<Name extends keyof DesktopPanelInputs>(
  element: HTMLElement,
  name: Name,
  given: Signal<DesktopPanelInputs[Name]>,
  assigned: () => void,
): () => void {
  const current = linkedSignal(() => given());
  Object.defineProperty(element, name, {
    configurable: true,
    enumerable: true,
    get: () => current(),
    set(value: DesktopPanelInputs[Name]) {
      if (!Object.is(untracked(current), value)) {
        current.set(value);
        untracked(assigned);
      }
    },
  });
  return () => void current();
}

/**
 * The remote desktop on the element of a component. The rules are those of ui/src: the list of
 * machines, following the machine of a session, connecting with or without control, signing in,
 * taking over and being taken over, sizing, sound, the dock position and the clean-up.
 *
 * The views draw `view()`. The one with the picture hands its element to `view().surfaceRef` and
 * keeps it while the state changes between connecting and connected: the screen is put into it.
 */
export class DesktopPanelModel {
  /** For the ids of the elements in this panel. */
  readonly id = `desktop-panel-${(instances += 1)}`;
  readonly element: DesktopPanelElement;
  readonly view: Signal<DesktopPanelView>;
  readonly dock: Signal<DockView>;
  /** The panel is open, or fills a page or a pane. */
  readonly shown: Signal<boolean>;
  /** The button that connects again after the person disconnected. */
  reconnectButton: HTMLButtonElement | undefined;

  readonly #owner: DesktopPanelOwner;
  readonly #afterRender: (callback: () => void) => void;

  /** Needs an injection context, whose lifetime the panel has. */
  constructor(
    element: HTMLElement,
    readonly inputs: DesktopPanelInputSignals,
    mounted?: (element: DesktopPanelElement) => (() => void) | void,
  ) {
    const destroyRef = inject(DestroyRef);
    this.#afterRender = createAfterRender(inject(Injector));

    // SAFETY: every name of the inputs is one of DesktopPanelInputs.
    const names = Object.keys(inputs) as (keyof DesktopPanelInputs)[];
    const changed = () => this.#owner.inputsChanged();
    const readers = names.map((name) => connectInput(element, name, inputs[name], changed));
    Object.defineProperty(element, "handleToggleRequest", {
      configurable: true,
      value: (event: Event) => this.handleToggleRequest(event),
    });
    // SAFETY: with these, the element has all members that the original adds.
    const host = element as SolidBridgeElement<DesktopPanelInputs, PanelMethods>;
    this.element = host;

    /** Some callbacks return their clean-up, as those of `onSettled` do in ui/src. */
    const schedule = (callback: () => void | (() => void)) =>
      this.#afterRender(() => {
        const release = callback();
        if (release) {
          destroyRef.onDestroy(release);
        }
      });
    const panel = createDesktopPanel(host, schedule);
    this.#owner = panel;

    const revision = signal(0);
    destroyRef.onDestroy(
      panel.subscribe(() => {
        revision.update((value) => value + 1);
      }),
    );
    const controls = {
      audio: createDesktopAudio(host, panel.audioTarget),
      mobileKeyboard: createDesktopMobileKeyboard(panel.keyboardTarget),
      pictureInPicture: createDesktopPictureInPicture(host, () => {
        const target = panel.launchTarget();
        return host.available && target.state === "connected" && target.presented
          ? desktopCanvas(panel.surface())
          : null;
      }),
      launcher: createDesktopAppLauncher(panel.launchTarget),
      fullscreenMode: createDesktopFullscreen(element.ownerDocument, panel.notify),
    };
    panel.attach(controls, false);
    if (mounted) {
      // After the panel has begun to follow the toggle events of the window.
      schedule(() => mounted(host));
    }

    this.view = computed(
      (): DesktopPanelView => {
        revision();
        return { ...panel.view, ...controls };
      },
      { equal: () => false },
    );
    this.dock = computed(() => {
      revision();
      return readDock(panel.dockLayout);
    });
    this.shown = computed(
      () => host.available && (host.documentMode || host.embedded || this.dock().open),
    );

    let known = false;
    effect(() => {
      readers.forEach((read) => read());
      if (known) {
        untracked(changed);
      }
      known = true;
    });
  }

  handleToggleRequest(event: Event): void {
    this.#owner.handleToggleRequest(event);
  }

  setDock(placement: "bottom" | "right"): void {
    this.#owner.dockLayout.setDock(placement);
  }

  /** Opens the screen in a window of its own. On a phone this page goes there. */
  openWindow(): void {
    const { basePath, source, control, workspaceControls } = this.view().focusTarget();
    openDesktopFocus(basePath, source, workspaceControls ? false : control);
  }

  /**
   * Disconnects for a menu that disappears with the connection. The button that connects again gets
   * the focus if the menu or its button had it.
   */
  disconnectFromMenu(focusDocument: Document | null): void {
    this.reconnectButton = undefined;
    this.view().onDisconnect();
    if (!focusDocument) {
      return;
    }
    this.#afterRender(() => {
      const button = this.reconnectButton;
      if (
        focusDocument.activeElement === focusDocument.body &&
        button?.checkVisibility({ visibilityProperty: true })
      ) {
        button.focus({ preventScroll: true });
      }
    });
  }
}
