import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import launch from "@carbon/icons/es/launch/16.js";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { resolveScrollBehavior } from "@ui/lib/scroll-behavior.ts";
import { formatThemeValidationError } from "@ui/pages/config/custom-theme-import.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { Button } from "../../../shared/ui/button";
import { createSettledRead } from "../../agents/state/settled-read";
import { injectConfigProps } from "../appearance-preferences/config-props";
import { ConfigReadNotice } from "../appearance-preferences/config-read-notice";
import { createConfigReadStatus } from "../shell/config-readiness";

registerEnglishCatalog(registerSettingsEnglish);

/** Brings in a theme from tweakcn, replaces it and removes it. */
@Component({
  selector: "app-theme-import",
  imports: [Button, CdsTextInput, ConfigReadNotice, IconDirective, TranslatePipe],
  template: `
    <div class="settings-theme-import" (focusin)="props().onCustomThemeImportFocus()">
      <div class="settings-theme-import__head">
        <div class="settings-row__text">
          <span class="settings-row__title" id="local.customTheme-title">{{
            "configView.appearance.importFromTweakcn" | t
          }}</span>
          <span class="settings-row__desc">{{
            "configView.appearance.tweakcnInstructions" | t
          }}</span>
        </div>
        <a
          appButton
          kind="tertiary"
          href="https://tweakcn.com/editor/theme"
          target="_blank"
          rel="noreferrer noopener"
          >{{ "configView.appearance.browseTweakcn" | t }}
          <svg class="settings-theme-import__external" [appIcon]="launch"></svg
        ></a>
      </div>
      @if (read().kind !== "ready") {
        <app-config-read-notice [state]="read()" />
      }
      <div class="settings-theme-import__field">
        <cds-text-input
          #field
          hideLabel
          size="sm"
          autocomplete="off"
          [attr.spellcheck]="false"
          class="settings-theme-import__input"
          data-custom-theme-import-input
          placeholder="https://tweakcn.com/editor/theme?theme=... or amethyst-haze"
          [label]="'configView.appearance.themeLink' | t"
          [invalid]="failure() !== null"
          [value]="props().customThemeImportUrl"
          (valueChange)="props().onCustomThemeImportUrlChange($event)"
        />
        <button
          appButton
          type="button"
          kind="primary"
          data-custom-theme-import
          [busy]="importing()"
          [disabled]="!importing() && blocked()"
          (click)="load()"
        >
          {{
            props().hasCustomTheme
              ? ("configView.appearance.replace" | t: { name: name() })
              : ("configView.appearance.importTheme" | t)
          }}
        </button>
      </div>
      @if (props().hasCustomTheme) {
        <div class="settings-theme-import__meta">
          <span class="settings-row__desc settings-theme-import__meta-value"
            >{{ "configView.appearance.loaded" | t }} · {{ name() }} ·
            {{ props().customThemeSourceUrl ?? "tweakcn" }}</span
          >
          <button appButton type="button" kind="danger" (click)="props().onClearCustomTheme()">
            {{ "configView.appearance.clear" | t: { name: name() } }}
          </button>
        </div>
      }
      @if (failure(); as failure) {
        <div class="settings-theme-import__message" role="alert">
          @for (line of failure; track $index) {
            <div>{{ line }}</div>
          }
        </div>
      }
      <span class="sr-only" role="status">{{ importing() ? ("common.importing" | t) : "" }}</span>
    </div>
  `,
  styleUrl: "./styles/theme-import.css",
  encapsulation: ViewEncapsulation.None,
  host: { id: "local.customTheme", class: "settings-row settings-row--stacked" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeImport {
  /** What the imported theme is called. */
  readonly name = input.required<string>();

  protected readonly launch = launch;
  protected readonly props = injectConfigProps();
  protected readonly read = createConfigReadStatus(this.props);
  private readonly completion = createSettledRead(() => this.props().customThemeImportCompletion);
  protected readonly importing = computed(() => this.completion().pending);
  protected readonly blocked = computed(() => {
    const { configLoaded, connected, customThemeImportUrl, loading } = this.props();
    return (connected && (!configLoaded || loading)) || customThemeImportUrl.trim() === "";
  });
  protected readonly failure = computed((): readonly string[] | null => {
    const { error, pending } = this.completion();
    if (error !== undefined) {
      return [t("configView.appearance.importFailed"), formatThemeValidationError(error)];
    }
    const { customThemeImportMessage: message } = this.props();
    return !pending && message?.kind === "error" ? [message.text] : null;
  });

  private readonly field =
    viewChild.required<ElementRef<HTMLElementTagNameMap["cds-text-input"]>>("field");
  private frame = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(this.frame));
  }

  /** Brings the field into view, ready to paste a link. */
  focusField(): void {
    const field = this.field().nativeElement;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      if (!field.isConnected) return;
      field.scrollIntoView({ block: "center", behavior: resolveScrollBehavior() });
      field.focus();
      field.shadowRoot?.querySelector("input")?.select();
    });
  }

  protected load(): void {
    // The settings page holds the outcome; it arrives here as the completion.
    this.props()
      .onImportCustomTheme()
      ?.catch(() => undefined);
  }
}
