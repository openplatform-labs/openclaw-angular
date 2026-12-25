import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark/16.js";
import image from "@carbon/icons/es/image/16.js";
import type { BackgroundPreference } from "@openclaw/gateway-protocol/schema/background-preferences";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { APPEARANCE_SETTINGS_TARGET_IDS } from "@ui/pages/config/route-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SessionBackground } from "../../../shared/session-view/background/session-background";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import {
  SettingsSegmentedButtons,
  type SettingsSegmentedButton,
} from "../../../shared/settings-kit/settings-segmented-buttons";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { Button } from "../../../shared/ui/button";
import { createAppearanceBackground, type BackgroundSourceKind } from "./background-state";

registerEnglishCatalog(registerSettingsEnglish);

type Presentation = NonNullable<BackgroundPreference["presentation"]>;

const SOURCES: readonly { kind: BackgroundSourceKind; name: string; label: string }[] = [
  {
    kind: "none",
    name: "configView.appearance.background.none",
    label: "configView.appearance.background.none",
  },
  {
    kind: "theme",
    name: "configView.appearance.background.theme",
    label: "configView.appearance.background.themeChoice",
  },
  {
    kind: "custom",
    name: "configView.appearance.background.custom",
    label: "configView.appearance.background.customChoice",
  },
];

/** The picture behind the sessions. While its visibility changes, it fills the page as a preview. */
@Component({
  selector: "openclaw-appearance-background",
  imports: [
    Button,
    CdsButton,
    IconDirective,
    SessionBackground,
    SettingsRow,
    SettingsSection,
    SettingsSegmentedButtons,
    SettingsStatus,
    SettingsToggleRow,
    TranslatePipe,
  ],
  templateUrl: "./background-section.html",
  styleUrl: "./styles/background-section.css",
  // The preview also restyles the page around it.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BackgroundSection {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly file = viewChild.required<ElementRef<HTMLInputElement>>("file");
  private readonly upload = viewChild.required<
    unknown,
    ElementRef<HTMLElementTagNameMap["cds-button"]>
  >("upload", { read: ElementRef });

  protected readonly state = createAppearanceBackground(inject(APPLICATION_CONTEXT), {
    host: this.host,
    fileInput: () => this.file().nativeElement,
  });
  protected readonly view = this.state.view;
  protected readonly preview = this.state.preview;

  protected readonly id = APPEARANCE_SETTINGS_TARGET_IDS.background;
  protected readonly hintId = "settings-background-visibility-hint";
  protected readonly checkmark = checkmark;
  protected readonly image = image;
  protected readonly sources = SOURCES;

  protected readonly off = computed(
    () => this.view().busy || this.view().preference.source.kind === "none",
  );
  protected readonly presentation = computed(
    (): Presentation => this.view().preference.presentation ?? "faded",
  );
  protected readonly presentations = computed(() =>
    (["faded", "full-bleed"] as const).map((value): SettingsSegmentedButton<Presentation> => ({
      value,
      label: t(`configView.appearance.background.${value}`),
      testId: `background-presentation-${value}`,
    })),
  );
  protected readonly visibility = computed(() =>
    Math.round(this.view().preference.visibility * 100),
  );
  protected readonly placementHint = computed(() => {
    const { source, showInSessions, showOnNewSession, visibility } = this.view().preference;
    if (source.kind === "none") return "configView.appearance.background.noneHint";
    if (!showOnNewSession && !showInSessions) {
      return "configView.appearance.background.placementOffHint";
    }
    return visibility === 0 ? "configView.appearance.background.visibilityZeroHint" : null;
  });

  constructor() {
    this.keepFocus();
  }

  protected setVisibility(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) return;
    this.state.change({ visibility: Number(event.target.value) / 100 });
    this.state.showCanvasPreview();
  }

  protected chooseImage(event: Event): void {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    const file = input.files?.[0];
    // So that the same file can be chosen again.
    input.value = "";
    if (file) this.state.mutate(file);
  }

  /** The button is gone after this, so the focus moves to the choice that is stored again. */
  protected retry(): void {
    this.host
      .querySelector<HTMLElement>("[data-background-source][aria-pressed=true]")
      ?.focus({ preventScroll: true });
    this.state.retry();
  }

  /** An upload or a removal turns its button off, and with it goes the focus. */
  private keepFocus(): void {
    let left = false;
    afterRenderEffect(() => {
      const { ownerDocument } = this.host;
      if (this.view().busy) {
        left ||= this.host.contains(ownerDocument.activeElement);
        return;
      }
      if (left && ownerDocument.activeElement === ownerDocument.body) {
        void this.focusUpload();
      }
      left = false;
    });
  }

  /** Carbon turns its button on only after the page did. */
  private async focusUpload(): Promise<void> {
    const upload = this.upload().nativeElement;
    await upload.updateComplete;
    if (upload.ownerDocument.activeElement === upload.ownerDocument.body) {
      upload.focus({ preventScroll: true });
    }
  }
}
