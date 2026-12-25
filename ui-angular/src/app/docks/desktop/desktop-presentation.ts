import { computed } from "@angular/core";
import type { WorkerDesktopAppId } from "@openclaw/gateway-protocol";
import type { DesktopPanelState } from "@ui/components/desktop/desktop-panel-state.ts";
import { desktopSourceForEnvironment } from "@ui/components/desktop/desktop-source.ts";
import type { DesktopAudioState } from "./desktop-audio";
import type { DesktopPanelModel } from "./desktop-panel";

const AUDIO_FAILURES: Partial<Record<DesktopAudioState, string>> = {
  blocked: "desktop.audio.blocked",
  unsupported: "desktop.audio.unsupported",
  error: "desktop.audio.failed",
};
const APP_NAMES: Record<WorkerDesktopAppId, string> = {
  browser: "browser.title",
  terminal: "terminal.title",
};

export type DesktopApp = {
  readonly id: WorkerDesktopAppId;
  /** Key of the name. */
  readonly name: string;
  readonly launching: boolean;
};

/**
 * What follows from the state of a panel for the places that it can be in: the dock and the pages
 * have a toolbar, a chat pane has a bar in one of two forms, and a window has touch controls.
 */
export class DesktopPresentation {
  constructor(private readonly panel: DesktopPanelModel) {}

  private readonly view = computed(() => this.panel.view());

  /** The form of a chat pane, or undefined elsewhere. */
  readonly platform = computed(() =>
    this.view().documentMode ? undefined : this.panel.inputs.presentation()?.platform,
  );
  readonly desktop = computed(() => this.platform() === "desktop");
  readonly mobile = computed(() => this.platform() === "mobile");
  readonly fullscreen = computed(() => this.view().fullscreenMode.active());
  readonly expanded = computed(() => this.panel.inputs.presentation()?.expanded ?? false);
  readonly toggleExpanded = computed(() => this.panel.inputs.presentation()?.onToggleExpanded);
  readonly openWindowHref = computed(() => this.panel.inputs.presentation()?.openWindowHref);

  /** The machine of a session shows as connecting while it is still being looked up. */
  readonly state = computed((): DesktopPanelState => {
    const { content, startup } = this.view();
    const { picker } = content;
    return content.state === "picker" &&
      content.loading &&
      content.automaticSource &&
      content.hasTarget &&
      (!picker.automatic || picker.knownTarget || startup)
      ? "connecting"
      : content.state;
  });
  /** The screen is there, or its place while it connects. */
  readonly hasScreen = computed(() => {
    const state = this.state();
    return state === "connecting" || state === "connected";
  });
  readonly connected = computed(() => this.view().content.state === "connected");
  /** The panel keeps the last change of control, also while it looks for another machine. */
  private readonly transition = computed(() => {
    const { state, transition } = this.view().content;
    return state === "connecting" ? transition : "connecting";
  });

  private readonly startupKey = computed(() => {
    const { startup } = this.view();
    return (
      startup &&
      (startup.worker?.state === "bootstrapping" ? "desktop.preparing" : "desktop.starting")
    );
  });
  /** What the panel waits for, as the key of a text. */
  readonly pendingKey = computed(() => {
    const startup = this.startupKey();
    if (startup) {
      return startup;
    }
    switch (this.transition()) {
      case "taking-control":
        return "desktop.takingControl";
      case "switching-to-viewing":
        return "desktop.switchingToViewing";
      default:
        return "desktop.connecting";
    }
  });
  /** The screen stays while the person takes or gives up control. */
  readonly controlTransition = computed(() => this.transition() !== "connecting");

  /** Why the last action of the person failed. */
  private readonly actionFailure = computed(() => {
    const { pictureInPicture, fullscreenMode, launcher } = this.view();
    return (
      (pictureInPicture.feedback().pending ? null : pictureInPicture.outcome()?.failure()) ??
      fullscreenMode.outcome()?.failure() ??
      (launcher.launchingApp() === null ? launcher.outcome()?.failure() : null)
    );
  });
  /** The messages above the content. `error` and `text` are texts, the others are keys. */
  readonly notices = computed(() => {
    const { content, audio } = this.view();
    const error = this.actionFailure() ?? content.errorText;
    const availability = content.availability?.state;
    return {
      error,
      text: error || (this.desktop() && content.takeoverText) ? null : content.noticeText,
      availability:
        availability === "locked"
          ? "desktop.macLocked"
          : availability === "unknown"
            ? "desktop.macLockStateUnknown"
            : null,
      audio: AUDIO_FAILURES[audio.state()] ?? null,
      startup: this.desktop() ? null : this.startupKey(),
    };
  });

  /** There are no desktops, and nothing else explains the empty list. */
  readonly genuineEmpty = computed(() => {
    const { content, startup } = this.view();
    const availability = content.availability?.state;
    return (
      !content.loading &&
      !content.errorText &&
      !content.noticeText &&
      !content.hasTarget &&
      !startup &&
      availability !== "locked" &&
      availability !== "unknown"
    );
  });

  /** The programs that can be started on a machine of our own. */
  readonly apps = computed((): readonly DesktopApp[] => {
    const { source } = this.view().focusTarget();
    if (source === null || desktopSourceForEnvironment({ id: source }).kind !== "environment") {
      return [];
    }
    const launching = this.view().launcher.launchingApp();
    return this.view().desktopApps.map((id) => ({
      id,
      name: APP_NAMES[id],
      launching: launching === id,
    }));
  });
}
