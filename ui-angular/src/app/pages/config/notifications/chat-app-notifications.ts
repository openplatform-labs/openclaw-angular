import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { projectCallbackOwner } from "@ui/lib/reactive/callback-owner.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import {
  type ChatAppAccount,
  chatAppAccountKey,
  type ChatAppAccountSettings,
  ChatAppNotificationsState,
} from "@ui/pages/config/chat-app-notifications-state.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { Button } from "../../../shared/ui/button";
import { ChatAppAccountRows, type ChatAppEdit } from "./chat-app-account-rows";

registerEnglishCatalog(registerSettingsEnglish);

type SavedEdit = ChatAppEdit & { readonly key: string };

/** Notifications as direct messages to the chat accounts that belong to this person. */
@Component({
  selector: "app-chat-app-notifications",
  imports: [Button, ChatAppAccountRows, SettingsRow, SettingsSection, TranslatePipe],
  template: `
    @let chat = view.read();
    @if (chat.visible) {
      <app-settings-section
        [heading]="'configView.notifications.chatApps' | t"
        [description]="'configView.notifications.chatAppsHint' | t"
      >
        @if (chat.prompt; as prompt) {
          <app-settings-row
            info
            [label]="
              'configView.notifications.chatAppsLinkPrompt'
                | t: { entry: prompt.senderId, channel: prompt.channelLabel }
            "
            [description]="'configView.notifications.chatAppsLinkPromptHint' | t"
          >
            <button
              appButton
              type="button"
              kind="primary"
              [busy]="chosen()?.answer === 'link'"
              [disabled]="chat.disabled && chosen()?.answer !== 'link'"
              (click)="answerPrompt('link')"
            >
              {{ "configView.notifications.chatAppsLink" | t }}
            </button>
            <button
              appButton
              type="button"
              kind="tertiary"
              [busy]="chosen()?.answer === 'dismiss'"
              [disabled]="chat.disabled && chosen()?.answer !== 'dismiss'"
              (click)="answerPrompt('dismiss')"
            >
              {{ "configView.notifications.chatAppsDismiss" | t }}
            </button>
          </app-settings-row>
        }
        @for (account of chat.accounts; track key(account)) {
          <app-chat-app-account-rows
            [account]="account"
            [settings]="settingsOf(account)"
            [saving]="edit()?.setting ?? null"
            [disabled]="chat.disabled"
            (edited)="save(account, $event)"
          />
        } @empty {
          @if (!chat.loading && !chat.prompt && !chat.readError) {
            <app-settings-row
              info
              [label]="'configView.notifications.chatAppsNone' | t"
              [description]="'configView.notifications.chatAppsNoneHint' | t"
            />
          }
        }
        @if (chat.readError; as message) {
          <app-settings-row info role="alert" [label]="message" />
        }
      </app-settings-section>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatAppNotifications {
  private readonly owned = projectCallbackOwner(
    (publish) =>
      new ChatAppNotificationsState(publish, (error) => {
        showToast({
          severity: "error",
          message:
            error.kind === "unconfirmed"
              ? t("configView.notifications.chatAppsChangeUnconfirmed")
              : error.message || t("configView.notifications.updateFailed"),
        });
      }),
    (owner) => owner,
  );
  protected readonly view = this.owned.view;
  protected readonly key = chatAppAccountKey;
  protected readonly edit = signal<SavedEdit | null>(null);
  protected readonly chosen = signal<{ readonly answer: "link" | "dismiss" } | null>(null);

  constructor() {
    const { owner } = this.owned;
    const { gateway } = inject(APPLICATION_CONTEXT);
    const sync = (snapshot: typeof gateway.snapshot) => {
      owner.sync(snapshot);
      if (!owner.busy) {
        // Another account or connection. What was being saved belongs to the one before.
        this.edit.set(null);
        this.chosen.set(null);
      }
    };
    const stop = gateway.subscribe(sync);
    sync(gateway.snapshot);
    inject(DestroyRef).onDestroy(() => {
      stop();
      owner.dispose();
    });
  }

  /** With the change that is being saved, so that a refusal brings the stored value back. */
  protected settingsOf(account: ChatAppAccount): ChatAppAccountSettings {
    const stored = this.view.read().settingsFor(account);
    const edit = this.edit();
    return edit?.key === chatAppAccountKey(account) ? { ...stored, ...edit.change } : stored;
  }

  protected async save(account: ChatAppAccount, change: ChatAppEdit): Promise<void> {
    if (this.view.read().disabled) {
      return;
    }
    const edit = { ...change, key: chatAppAccountKey(account) };
    this.edit.set(edit);
    await this.owned.owner.update(account, change.change);
    this.edit.update((current) => (current === edit ? null : current));
  }

  protected async answerPrompt(answer: "link" | "dismiss"): Promise<void> {
    const { owner } = this.owned;
    if (owner.disabled) {
      return;
    }
    const chosen = { answer };
    this.chosen.set(chosen);
    await (answer === "link" ? owner.linkPrompt() : owner.dismissPrompt());
    this.chosen.update((current) => (current === chosen ? null : current));
  }
}
