import { NgComponentOutlet, NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  TemplateRef,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import type { CuratedConfigSection } from "../../../shared/config-form/config-section";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { HubTabs } from "../../../shared/settings-kit/hub-tabs";
import { SettingsNavRow } from "../../../shared/settings-kit/settings-nav-row";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsGroup, SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSegmentedButtons } from "../../../shared/settings-kit/settings-segmented-buttons";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { Spinner } from "../../../shared/ui/spinner";
import { createRetryFocus } from "../shell/config-readiness";
import { ConfigSectionOutlet } from "../shell/config-section-outlet";
import type { ConfigSectionName } from "../shell/config-sections";
import type { ConfigEditor } from "./config-editor";
import { RawEditorView } from "./raw-editor-view";

registerEnglishCatalog(registerSettingsEnglish);

/** Rows above the generated form: `<ng-template appConfigEditorPrelude>…</ng-template>`. */
@Directive({ selector: "ng-template[appConfigEditorPrelude]" })
export class ConfigEditorPrelude {
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
}

/**
 * The configuration editor of a settings page: which section, the generated form or the raw file,
 * and what is wrong with them.
 *
 *     <app-config-editor [editor]="page.editor">
 *       @if (rows(); as rows) {
 *         <ng-template appConfigEditorPrelude><app-settings-toggle-row … /></ng-template>
 *       }
 *     </app-config-editor>
 */
@Component({
  selector: "app-config-editor",
  imports: [
    CdsButton,
    ConfigSectionOutlet,
    HubTabs,
    InlineAlert,
    NgComponentOutlet,
    NgTemplateOutlet,
    RawEditorView,
    SettingsEmpty,
    SettingsGroup,
    SettingsNavRow,
    SettingsPage,
    SettingsSection,
    SettingsSegmentedButtons,
    SettingsSelect,
    SettingsSkeleton,
    Spinner,
    TranslatePipe,
  ],
  templateUrl: "./config-editor-view.html",
  styleUrl: "../shell/config.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigEditorView {
  readonly editor = input.required<ConfigEditor>();
  /** A section that puts the generated form into a place of its own, with `<app-config-editor-form>`. */
  readonly frame = input<ConfigSectionName | null>(null);
  /** Sections with a heading of their own that show all their settings in one card. */
  readonly curatedSections = input<Readonly<Record<string, CuratedConfigSection>>>();

  private readonly prelude = contentChild(ConfigEditorPrelude);
  private readonly content = viewChild.required<ElementRef<HTMLElement>>("content");
  private readonly retryButton = viewChild("retryButton", { read: ElementRef<HTMLElement> });

  protected readonly toolbar = computed(
    () => this.editor().modeOptions() !== null || this.editor().tabs().length > 0,
  );
  protected readonly lead = computed(
    () =>
      this.toolbar() ||
      this.editor().accordion() !== null ||
      this.editor().validityWarning() ||
      this.editor().channelPicker() !== null,
  );
  protected readonly formInputs = computed(() => ({
    editor: this.editor(),
    prelude: this.prelude()?.template,
    curatedSections: this.curatedSections(),
  }));
  protected readonly issueText = computed(() => JSON.stringify(this.editor().issues(), null, 2));
  protected readonly json = lazyComponent(() =>
    import("../../../shared/content-views/json-view").then((m) => m.JsonView),
  );
  private readonly retryFocus = createRetryFocus();

  constructor() {
    effect(() => {
      if (this.editor().issues().length > 0) this.json.load();
    });
    effect(() => {
      const button = this.retryButton();
      if (button) this.retryFocus.restore(button.nativeElement);
    });
  }

  protected retry(read: () => void): void {
    this.retryFocus.hold(this.content().nativeElement);
    read();
  }
}
