import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  Injector,
  input,
  output,
  signal,
} from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { resolveControlUiPaths } from "@ui/app/browser.ts";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerProfileEnglish } from "@ui/i18n/locales/en-profile.ts";
import { openClawIdUiError } from "@ui/lib/openclaw-id/ui-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { connectOpenClawIdDialogs } from "./dialogs/open-dialog";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);
registerEnglishCatalog(registerProfileEnglish);

export type ProfileNotice = { readonly message: string; readonly canLink: boolean };

/** What to say when the setup did not link the profile of this connection, or null when it did. */
export function profileNotice(outcome: string | null): ProfileNotice | null {
  switch (outcome) {
    case "linked":
      return null;
    case "sign_in_not_held":
      return { message: t("openclawId.profileLinkSignIn"), canLink: true };
    case "linked_elsewhere":
      return { message: t("profilePage.openclawId.linkedElsewhere"), canLink: false };
    case "link_approval_required":
      return { message: t("openclawId.stepProfileLinkSteps"), canLink: false };
    case "profile_linked":
      return { message: t("profilePage.openclawId.profileLinked"), canLink: false };
    default:
      return { message: t("openclawId.stepProfileNotLinked"), canLink: false };
  }
}

/**
 * The notice in the dialogs that set up the remote access, with the way to link the profile after
 * all. Port of ui/src/components/openclaw-id/setup-profile-notice.tsx.
 *
 *     <app-setup-profile-notice [notice]="notice" [client]="client" [active]="active"
 *       (noticeChange)="notice.set($event)" />
 */
@Component({
  selector: "app-setup-profile-notice",
  imports: [Button, InlineAlert, TranslatePipe],
  template: `
    <app-inline-alert tone="warning" class="openclaw-id-setup__profile">
      {{ notice().message }}
      @if (notice().canLink) {
        <button
          appButton
          data-alert-action
          type="button"
          size="sm"
          kind="tertiary"
          [busy]="linking()"
          (click)="link()"
        >
          {{ "openclawId.linkProfile" | t }}
        </button>
      }
    </app-inline-alert>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SetupProfileNotice {
  readonly notice = input.required<ProfileNotice>();
  readonly client = input.required<GatewayBrowserClient>();
  /** Whether the dialog around it and its connection are still there. */
  readonly active = input<() => boolean>(() => true);
  /** Null once the profile is linked. */
  readonly noticeChange = output<ProfileNotice | null>();

  protected readonly linking = signal(false);
  private destroyed = false;

  constructor() {
    connectOpenClawIdDialogs(inject(Injector));
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  protected async link(): Promise<void> {
    if (this.linking() || !this.present()) {
      return;
    }
    this.linking.set(true);
    try {
      const { showDeviceSignInDialog } = await retryControlUiImport(
        () => import("./device-sign-in/device-sign-in-dialog"),
      );
      if (!this.present()) {
        return;
      }
      const done = await showDeviceSignInDialog({
        client: this.client(),
        basePath: resolveControlUiPaths(window.location.pathname)[0],
        link: true,
      });
      if (done && this.present()) {
        this.noticeChange.emit(profileNotice(done.link ?? null));
      }
    } catch (error) {
      if (this.present()) {
        this.noticeChange.emit({
          message: openClawIdUiError(error, "signIn").message,
          canLink: true,
        });
      }
    } finally {
      this.linking.set(false);
    }
  }

  private present(): boolean {
    return !this.destroyed && this.active()();
  }
}
