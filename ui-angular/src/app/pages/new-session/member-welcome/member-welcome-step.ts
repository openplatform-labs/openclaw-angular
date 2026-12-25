import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { UsersSetAvatarResult, UsersSetDisplayNameResult } from "@openclaw/gateway-protocol";
import { clawNameFromHostname } from "@ui/components/openclaw-id/claw-name.ts";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { uploadsEnabled } from "@ui/lib/uploads.ts";
import { processProfileAvatar, ProfileAvatarError } from "@ui/pages/profile/avatar-processing.ts";
import { userProfileAvatarUrl } from "@ui/pages/profile/profile-avatar-url.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { Button } from "../../../shared/ui/button";
import type { DueMemberWelcome } from "./slot";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);

function describeFailure(cause: unknown, failed: string): string {
  if (!(cause instanceof ProfileAvatarError)) {
    return formatUiError(cause, failed);
  }
  switch (cause.code) {
    case "source-too-large":
      return t("openclawId.welcomePhotoSourceTooLarge");
    case "too-large":
      return t("openclawId.welcomePhotoTooLarge");
    default:
      return t("openclawId.welcomePhotoInvalid");
  }
}

/** Asks an invited member for a name and a photo, in the place of the composer. */
@Component({
  selector: "app-member-welcome-step",
  imports: [Button, TranslatePipe],
  template: `
    @let welcome = due().welcome;
    @if (savedName(); as name) {
      <p class="openclaw-id-welcome-step__ask">
        {{ "openclawId.welcomeAskPhoto" | t: { name } }}
      </p>
      <div class="openclaw-id-welcome-step__row">
        <button appButton type="button" kind="primary" [busy]="busy()" (click)="file.click()">
          {{ "openclawId.welcomePhoto" | t }}
        </button>
        <input
          #file
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          [disabled]="busy()"
          (change)="choosePhoto(file, name)"
        />
        <button appButton type="button" kind="secondary" [disabled]="busy()" (click)="finish(name)">
          {{ "openclawId.welcomePhotoSkip" | t }}
        </button>
      </div>
    } @else {
      <p>
        {{
          welcome.hostname
            ? ("openclawId.welcomeTitle" | t: { name: clawName() })
            : ("openclawId.welcomeTitlePlain" | t)
        }}
        @if (welcome.inviter; as inviter) {
          {{ "openclawId.welcomeInvitedBy" | t: { inviter } }}
        }
      </p>
      @if (welcome.email; as account) {
        <p class="openclaw-id-welcome-step__account">
          {{ "openclawId.welcomeAccount" | t: { account } }}
        </p>
      }
      <p class="openclaw-id-welcome-step__ask">{{ "openclawId.welcomeAskName" | t }}</p>
      <form class="openclaw-id-welcome-step__row" (submit)="submitName($event)">
        <input
          #field
          type="text"
          name="name"
          maxlength="256"
          autocomplete="name"
          [attr.aria-label]="'openclawId.welcomeName' | t"
          [placeholder]="'openclawId.welcomeName' | t"
          [value]="name()"
          (input)="name.set(field.value)"
        />
        <button appButton type="submit" kind="primary" [disabled]="!name().trim() || busy()">
          {{ "common.continue" | t }}
        </button>
        <button
          appButton
          type="button"
          kind="secondary"
          [disabled]="busy()"
          (click)="finish(welcome.currentName)"
        >
          {{ "openclawId.welcomeSkip" | t }}
        </button>
      </form>
    }
    @if (error(); as message) {
      <p class="openclaw-id-welcome-step__error" role="alert">{{ message }}</p>
    }
  `,
  styleUrl: "./member-welcome-step.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "openclaw-id-welcome-step", "aria-live": "polite" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MemberWelcomeStep {
  readonly due = input.required<DueMemberWelcome>();
  /** A function, because an answer that arrives after the page was left still counts. */
  readonly answer = input.required<() => void>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly field = viewChild<ElementRef<HTMLInputElement>>("field");

  protected readonly name = signal("");
  protected readonly savedName = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly clawName = computed(() =>
    clawNameFromHostname(this.due().welcome.hostname ?? ""),
  );

  constructor() {
    afterNextRender(() => this.field()?.nativeElement.focus());
  }

  protected finish(shownName: string | null): void {
    if (shownName) {
      showToast({ severity: "success", message: t("openclawId.welcomeDone", { name: shownName }) });
    }
    this.answer()();
  }

  protected submitName(event: Event): void {
    event.preventDefault();
    const displayName = this.name().trim();
    if (displayName && !this.busy()) {
      void this.settle(this.writeName(displayName), t("openclawId.welcomeNameFailed"));
    }
  }

  protected choosePhoto(chooser: HTMLInputElement, displayName: string): void {
    const file = chooser.files?.[0];
    chooser.value = "";
    if (file) {
      void this.settle(this.writePhoto(file, displayName), t("openclawId.welcomePhotoFailed"));
    }
  }

  private async settle(work: Promise<void>, failed: string): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await work;
    } catch (cause) {
      this.error.set(describeFailure(cause, failed));
    } finally {
      this.busy.set(false);
    }
  }

  private async writeName(displayName: string): Promise<void> {
    const { client, self } = this.due();
    await client.request<UsersSetDisplayNameResult>("users.setDisplayName", {
      profileId: self.id,
      displayName,
    });
    this.context.gateway.updateSelfUser?.({ name: displayName });
    if (uploadsEnabled(this.context.config)) {
      this.savedName.set(displayName);
    } else {
      this.finish(displayName);
    }
  }

  private async writePhoto(file: File, displayName: string): Promise<void> {
    const { client, self } = this.due();
    const { gateway, resourceBasePath } = this.context;
    const avatar = await processProfileAvatar(file);
    const result = await client.request<UsersSetAvatarResult>("users.setAvatar", {
      profileId: self.id,
      mime: avatar.mime,
      avatarBase64: avatar.avatarBase64,
    });
    const avatarUrl = userProfileAvatarUrl(
      gateway.connection.gatewayUrl,
      result.profile.id,
      result.avatarRevision,
      resourceBasePath,
    );
    if (avatarUrl) {
      gateway.updateSelfUser?.({ avatarUrl });
    }
    this.finish(displayName);
  }
}
