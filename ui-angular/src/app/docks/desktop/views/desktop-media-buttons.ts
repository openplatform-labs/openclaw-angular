import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { handleCopyButton } from "@ui/components/copy-button-state.ts";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import type { DesktopAudioState } from "../desktop-audio";
import { DESKTOP_ICONS } from "../desktop-icons";
import { DesktopPanelModel } from "../desktop-panel";
import { DesktopPresentation } from "../desktop-presentation";

const AUDIO_NAMES: Partial<Record<DesktopAudioState, string>> = {
  retired: "desktop.audio.reconnect",
  unavailable: "desktop.audio.unavailable",
  "setup-unavailable": "desktop.audio.unavailable",
  unsupported: "desktop.audio.unsupported",
  error: "desktop.audio.failed",
  connecting: "desktop.audio.connecting",
};
const AUDIO_UNAVAILABLE: readonly DesktopAudioState[] = [
  "unavailable",
  "setup-unavailable",
  "unsupported",
  "error",
];

/** Turns the sound on and off. When the machine cannot send sound, a click says what to do. */
@Component({
  selector: "app-desktop-audio-button",
  imports: [IconDirective, Tooltip, TranslatePipe],
  template: `
    @let name = nameKey() | t;
    <button
      type="button"
      class="desktop-audio-button"
      [class.desktop-touch-action]="touch()"
      [class.desktop-toolbar-action]="!touch()"
      [attr.title]="needsSetup() ? null : name"
      [attr.aria-label]="name"
      [attr.aria-pressed]="active()"
      [attr.aria-busy]="busy()"
      [attr.aria-disabled]="needsSetup() ? 'true' : null"
      [disabled]="disabled() && !needsSetup()"
      [appTooltip]="needsSetup() ? ('desktop.audio.setupUnavailable' | t) : null"
      [appTooltipOptions]="{ openOnClick: true }"
      (click)="toggle()"
    >
      <svg [appIcon]="active() ? icons.audioOn : icons.audioOff"></svg>
      <span class="desktop-audio-label">{{ labelKey() | t }}</span>
    </button>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopAudioButton {
  readonly touch = input(false, { transform: flag });

  private readonly panel = inject(DesktopPanelModel);
  private readonly shown = inject(DesktopPresentation);
  protected readonly icons = DESKTOP_ICONS;
  private readonly state = computed(() => this.panel.view().audio.state());
  private readonly unavailable = computed(() => AUDIO_UNAVAILABLE.includes(this.state()));
  protected readonly active = computed(
    () => this.state() === "playing" || this.state() === "starting",
  );
  protected readonly busy = computed(
    () => this.state() === "starting" || this.state() === "connecting",
  );
  protected readonly needsSetup = computed(() => this.state() === "setup-unavailable");
  protected readonly disabled = computed(
    () => !this.shown.connected() || this.unavailable() || this.state() === "connecting",
  );
  private readonly toggleKey = computed(() =>
    this.active() ? "desktop.audio.mute" : "desktop.audio.unmute",
  );
  protected readonly nameKey = computed(() => AUDIO_NAMES[this.state()] ?? this.toggleKey());
  protected readonly labelKey = computed(() =>
    this.state() === "retired"
      ? "desktop.audio.reconnect"
      : this.unavailable()
        ? "desktop.audio.unavailable"
        : this.toggleKey(),
  );

  protected toggle(): void {
    if (!this.disabled()) {
      this.panel.view().audio.toggle();
    }
  }
}

/** Opens and closes the small window with a copy of the screen. */
@Component({
  selector: "app-desktop-picture-in-picture-button",
  imports: [IconDirective, TranslatePipe],
  template: `
    @let name = nameKey() | t;
    <button
      type="button"
      class="desktop-picture-in-picture-button"
      [class.desktop-touch-action]="touch()"
      [class.desktop-toolbar-action]="!touch()"
      [attr.title]="name"
      [attr.aria-label]="name"
      [attr.aria-pressed]="feedback().active ?? false"
      [attr.aria-busy]="pending()"
      [disabled]="!controller().supported() || !shown.connected() || pending()"
      (click)="controller().toggle()"
    >
      <svg [appIcon]="icon"></svg>
      @if (labelled()) {
        <span class="desktop-rail__action-label">{{ name }}</span>
      }
    </button>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopPictureInPictureButton {
  readonly touch = input(false, { transform: flag });
  /** Shows the name beside the icon, for a menu. */
  readonly labelled = input(false, { transform: flag });

  private readonly panel = inject(DesktopPanelModel);
  protected readonly shown = inject(DesktopPresentation);
  protected readonly icon = DESKTOP_ICONS.pictureInPicture;
  protected readonly controller = computed(() => this.panel.view().pictureInPicture);
  protected readonly feedback = computed(() => this.controller().feedback());
  protected readonly pending = computed(() => this.feedback().pending === true);
  protected readonly nameKey = computed(() =>
    this.feedback().active
      ? "desktop.exitPictureInPicture"
      : this.controller().supported()
        ? "desktop.enterPictureInPicture"
        : "desktop.pictureInPictureUnavailable",
  );
}

/** Copies what was last copied on the remote desktop. Another text gets another button. */
@Component({
  selector: "app-desktop-clipboard-button",
  imports: [TranslatePipe],
  template: `
    @for (text of texts(); track text) {
      <button type="button" class="desktop-toolbar-action" (click)="copy($event, text, label)">
        <span #label>{{ "desktop.copyToMyComputer" | t }}</span>
      </button>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopClipboardButton {
  private readonly panel = inject(DesktopPanelModel);
  private readonly i18n = inject(I18nService);
  protected readonly texts = computed(() => {
    const text = this.panel.view().clipboardText;
    return text ? [text] : [];
  });

  protected copy(event: Event, text: string, label: HTMLElement): void {
    void handleCopyButton(event, text, this.i18n.t("desktop.copyToMyComputer"), { label });
  }
}

/** The programs of the remote machine that a click opens there. */
@Component({
  selector: "app-desktop-apps",
  imports: [IconDirective, TranslatePipe],
  template: `
    @if (shown.apps().length > 0) {
      <div class="desktop-apps">
        @for (app of shown.apps(); track app.id) {
          @let name = app.name | t;
          <button
            type="button"
            class="desktop-app-button"
            [attr.title]="name"
            [attr.aria-label]="name"
            [attr.aria-busy]="app.launching"
            [disabled]="app.launching"
            (click)="panel.view().onLaunch(app.id)"
          >
            <span
              class="desktop-app-button__icon"
              aria-hidden="true"
              [class.desktop-app-button__icon--launching]="app.launching"
            >
              <svg [appIcon]="app.id === 'browser' ? icons.browser : icons.terminal"></svg>
            </span>
            <span class="desktop-app-button__label">{{ name }}</span>
          </button>
        }
      </div>
    }
  `,
  styleUrl: "../styles/desktop-buttons.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopApps {
  protected readonly panel = inject(DesktopPanelModel);
  protected readonly shown = inject(DesktopPresentation);
  protected readonly icons = DESKTOP_ICONS;
}
