import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from "@angular/core";
import type {
  NativeChromeExtensionSetupAction,
  NativeChromeExtensionSetupResult,
} from "@ui/app/native-chrome-setup.ts";
import type {
  LegacyChromeInstallResult,
  NativeDeviceSettingsCapability,
} from "@ui/app/native-device-settings.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { describeChromeSetup, type ChromeSetupReport } from "./chrome-setup-status";

registerEnglishCatalog(registerSettingsEnglish);

const ACTIONS = [
  ["install", "configPage.deviceSettings.chromeExtensionSetup"],
  ["inspect", "configPage.deviceSettings.chromeExtensionRefresh"],
  ["verify", "configPage.deviceSettings.chromeExtensionVerify"],
] as const satisfies readonly [NativeChromeExtensionSetupAction, string][];

/**
 * Sets up the Chrome extension through the OpenClaw app on this device. Draws nothing in a browser.
 * It takes its data from the application context, so it works on every page.
 */
@Component({
  selector: "openclaw-native-chrome-setup",
  imports: [CdsButton, TranslatePipe],
  template: `
    @if (browser()) {
      <div class="native-chrome-setup">
        <p>{{ "configPage.deviceSettings.chromeExtensionHint" | t }}</p>
        @if (offered().length > 0) {
          <div class="native-chrome-setup__actions">
            @for (entry of offered(); track entry[0]) {
              <cds-button
                size="sm"
                kind="tertiary"
                [attr.data-chrome-action]="entry[0]"
                [disabled]="report().kind === 'running'"
                (click)="run(entry[0])"
                >{{ entry[1] | t }}</cds-button
              >
            }
          </div>
        }
        <div class="native-chrome-setup__report" role="status">
          @for (line of lines(); track $index) {
            <p>{{ line.key | t: line.params }}</p>
          }
        </div>
      </div>
    }
  `,
  styles: `
    .native-chrome-setup {
      display: grid;
      gap: var(--space-3);
    }

    .native-chrome-setup__actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }

    .native-chrome-setup__report {
      display: grid;
      gap: var(--space-2);

      &:empty {
        display: none;
      }
    }

    p {
      margin: 0;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NativeChromeSetup {
  private readonly capability =
    inject(APPLICATION_CONTEXT, { optional: true })?.nativeDeviceSettings ?? null;
  private readonly snapshot = this.capability
    ? storeSignal(this.capability, () => this.capability?.snapshot ?? null)
    : computed(() => null);
  private destroyed = false;

  protected readonly browser = computed(() => this.snapshot()?.browser);
  protected readonly report = signal<ChromeSetupReport>({ kind: "idle" });
  protected readonly lines = computed(() => describeChromeSetup(this.report()));
  /** An app that names no actions only knows the older installation, and only on a Mac. */
  private readonly legacy = computed(() => this.browser()?.chromeSetupActions === undefined);
  private readonly actions = computed<readonly NativeChromeExtensionSetupAction[]>(() => {
    const browser = this.browser();
    if (!browser || !this.capability) {
      return [];
    }
    if (browser.chromeSetupActions) {
      return browser.chromeSetupActions;
    }
    return this.snapshot()?.device.platform === "macos" && this.capability.installChromeExtension
      ? ["install"]
      : [];
  });
  protected readonly offered = computed(() =>
    ACTIONS.filter(([action]) => this.actions().includes(action)),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  protected async run(action: NativeChromeExtensionSetupAction): Promise<void> {
    const { capability } = this;
    if (!capability || this.report().kind === "running" || !this.actions().includes(action)) {
      return;
    }
    this.report.set({ kind: "running" });
    let report: ChromeSetupReport;
    try {
      report = this.legacy()
        ? { kind: "legacy", installation: await installLegacy(capability) }
        : { kind: "done", result: await capability.setupChromeExtension(action) };
    } catch {
      report = { kind: "failed" };
    }
    if (!this.destroyed) {
      // An answer to something that the app no longer offers says nothing.
      const known = report.kind === "failed" || this.actions().includes(action);
      this.report.set(known ? report : { kind: "idle" });
    }
  }
}

function installLegacy(
  capability: NativeDeviceSettingsCapability,
): Promise<LegacyChromeInstallResult> {
  return (
    capability.installChromeExtension?.() ??
    Promise.reject(new Error("The app cannot install the Chrome extension."))
  );
}
