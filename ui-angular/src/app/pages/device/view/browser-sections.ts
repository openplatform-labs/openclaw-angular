import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import type { NativeDeviceSettingsSnapshot } from "@ui/app/native-device-settings.ts";
import { registerAppsEnglish } from "@ui/i18n/locales/en-apps.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { DocsLink, LearnMoreLink } from "../../../shared/settings-kit/links";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import {
  SettingsStatus,
  SettingsValue,
  type SettingsStatusKind,
} from "../../../shared/settings-kit/settings-status";
import { NativeChromeSetup } from "../chrome-setup/native-chrome-setup";
import { CookieSyncEditor } from "../state/cookie-sync-editor";
import { NativeSettings } from "../state/native-settings";
import { NativeToggleRow } from "./native-rows";

registerEnglishCatalog(registerAppsEnglish);
registerEnglishCatalog(registerSettingsEnglish);

type BrowserSettings = NonNullable<NativeDeviceSettingsSnapshot["browser"]>;
type CookieSync = NonNullable<BrowserSettings["cookieSync"]>;

/** Copies the cookies of chosen hosts to the browser of the remote computer. */
@Component({
  selector: "app-cookie-sync-rows",
  imports: [
    CdsButton,
    CdsTextInput,
    NativeToggleRow,
    SettingsRow,
    SettingsStatus,
    SettingsValue,
    TranslatePipe,
  ],
  template: `
    <app-native-toggle-row
      key="browser.cookieSync.enabled"
      name="cookieSyncEnabled"
      hint="cookieSyncHint"
      [checked]="sync().enabled"
    />
    <app-settings-row
      setting="device.browser.cookieSync.domains"
      stacked
      [label]="'configPage.deviceSettings.domains' | t"
      [description]="'configPage.deviceSettings.domainsHint' | t"
    >
      <div class="device-domains">
        @for (domain of editor.domains(); track domain) {
          <div class="device-domain-entry">
            <app-settings-value [value]="domain" />
            <cds-button size="sm" kind="ghost" (click)="editor.removeDomain(domain)"
              ><span aria-hidden="true">{{ "common.remove" | t }}</span
              ><span class="sr-only">{{
                "configPage.deviceSettings.removeDomain" | t: { domain }
              }}</span></cds-button
            >
          </div>
        }
        <form class="device-domain-entry" (submit)="add($event)">
          <cds-text-input
            size="sm"
            hideLabel
            autocomplete="off"
            [label]="'configPage.deviceSettings.addDomain' | t"
            [value]="domain()"
            (valueChange)="domain.set($event)"
            (keydown.enter)="add($event)"
          />
          <cds-button
            size="sm"
            kind="tertiary"
            [disabled]="!domain().trim()"
            (click)="add($event)"
            >{{ "configPage.deviceSettings.addDomain" | t }}</cds-button
          >
        </form>
      </div>
    </app-settings-row>
    <app-settings-row
      setting="device.browser.cookieSync.targetProfile"
      [label]="'configPage.deviceSettings.targetProfile' | t"
      [description]="'configPage.deviceSettings.targetProfileHint' | t"
    >
      <cds-text-input
        size="sm"
        hideLabel
        autocomplete="off"
        [label]="'configPage.deviceSettings.targetProfile' | t"
        [value]="editor.targetProfile()"
        (valueChange)="editor.editTargetProfile($event)"
        (keydown.enter)="editor.flushTargetProfile()"
        (focusout)="editor.flushTargetProfile()"
      />
    </app-settings-row>
    <app-settings-row
      info
      [label]="'configPage.deviceSettings.syncStatus' | t"
      [description]="sync().detail"
    >
      <app-settings-status
        [kind]="kind()"
        [label]="'configPage.deviceSettings.syncStates.' + sync().state | t"
      />
    </app-settings-row>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CookieSyncRows {
  readonly sync = input.required<CookieSync>();
  protected readonly editor = new CookieSyncEditor();
  protected readonly domain = signal("");
  protected readonly kind = computed<SettingsStatusKind>(() => {
    const { state } = this.sync();
    if (state === "error") {
      return "danger";
    }
    return state === "running" ? "accent" : "muted";
  });

  protected add(event: Event): void {
    event.preventDefault();
    if (this.domain().trim()) {
      this.editor.addDomain(this.domain());
      this.domain.set("");
    }
  }
}

/** What the app can do with the browsers on this device. */
@Component({
  selector: "app-native-browser-sections",
  imports: [
    CdsButton,
    CookieSyncRows,
    DocsLink,
    LearnMoreLink,
    NativeChromeSetup,
    SettingsRow,
    SettingsSection,
    TranslatePipe,
  ],
  template: `
    @let importable = browser().importAvailable === true;
    @let sync = browser().cookieSync;
    <app-settings-section [heading]="'configPage.deviceSettings.chromeExtension' | t">
      <app-settings-row
        setting="device.chromeExtensionSetup"
        stacked
        [label]="'configPage.deviceSettings.chromeExtensionSetup' | t"
      >
        <div class="device-extension-setup">
          <openclaw-native-chrome-setup />
          <div class="device-extension-setup__actions">
            <app-docs-link
              url="https://chromewebstore.google.com/detail/openclaw/kcdjddhmeafeomebliikmbpblkmkfoig"
              >{{ "appsPage.ctaChromeWebStore" | t }}</app-docs-link
            >
            <app-learn-more-link url="https://docs.openclaw.ai/tools/chrome-extension" />
          </div>
        </div>
      </app-settings-row>
    </app-settings-section>
    @if (importable || (sync && !sync.available)) {
      <app-settings-section [heading]="'configPage.deviceSettings.browser' | t">
        @if (importable) {
          <app-settings-row
            setting="device.browserImport"
            [label]="'configPage.deviceSettings.browserImport' | t"
            [description]="'configPage.deviceSettings.browserImportHint' | t"
          >
            <cds-button
              size="sm"
              kind="tertiary"
              (click)="native.capability?.openPanel('browser-import')"
              >{{ "configPage.deviceSettings.importBrowserLogins" | t }}</cds-button
            >
          </app-settings-row>
        }
        @if (sync && !sync.available) {
          <app-settings-row
            info
            [label]="'configPage.deviceSettings.cookieSync' | t"
            [description]="'configPage.deviceSettings.cookieSyncUnavailable' | t"
          />
        }
      </app-settings-section>
    }
    @if (sync?.available) {
      <app-settings-section
        [heading]="
          (importable
            ? 'configPage.deviceSettings.cookieSync'
            : 'configPage.deviceSettings.browser'
          ) | t
        "
        [description]="importable ? null : ('configPage.deviceSettings.cookieSync' | t)"
      >
        <app-cookie-sync-rows [sync]="sync!" />
      </app-settings-section>
    }
  `,
  styleUrl: "./device.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowserSections {
  protected readonly native = inject(NativeSettings);
  readonly browser = input.required<BrowserSettings>();
}
