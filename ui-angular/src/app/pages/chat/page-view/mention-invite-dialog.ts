import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  untracked,
  viewChild,
} from "@angular/core";
import { registerChatMentionInviteEnglish } from "@ui/i18n/locales/en-chat-mention-invite.ts";
import { isComposingKeyboardEvent } from "@ui/lib/ime.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { DIALOG_REF } from "../../../core/dialogs/dialog-ref";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { injectDialogState } from "../../../shared/session-actions/views/dialogs/dialog-state";
import { Button } from "../../../shared/ui/button";
import { CopyButton } from "../../../shared/ui/copy-button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { focusCarbon } from "../../access/people/focus-carbon";
import { RolePicker } from "../../access/people/role-picker";
import {
  MentionInvite,
  type MentionInviteControl,
} from "../../new-session/composer/menus/mention-invite";

registerEnglishCatalog(registerChatMentionInviteEnglish);

/**
 * Invites somebody by email, then mentions them. For `provideMentionInviteDialog`, which opens the
 * dialog around it. Source: ui/src/components/openclaw-id/mention-invite-dialog.tsx.
 */
@Component({
  selector: "app-mention-invite-dialog",
  imports: [
    Button,
    CdsTextInput,
    CopyButton,
    InlineAlert,
    ModalActions,
    RolePicker,
    TranslatePipe,
  ],
  template: `
    <h2 #heading tabindex="-1">{{ "chat.mentions.inviteTitle" | t }}</h2>
    @if (state.created(); as created) {
      <p class="hint">{{ "chat.mentions.inviteCreated" | t: { email: created.email } }}</p>
      @if (state.shareUrl(); as url) {
        <div class="link">
          <code [title]="url">{{ url }}</code>
          <app-copy-button #copy [text]="url" [label]="'chat.mentions.inviteCopy' | t" />
        </div>
      }
      @if (state.statusText(); as status) {
        <p class="hint" role="status">{{ status }}</p>
      }
      @if (state.error(); as error) {
        <app-inline-alert tone="danger" role="alert">{{ error }}</app-inline-alert>
      }
      @if (state.notMentionable()) {
        <app-inline-alert tone="warning" role="alert">{{
          "chat.mentions.inviteNotMentionable" | t
        }}</app-inline-alert>
      }
      <openclaw-modal-actions>
        @if (state.closeShown()) {
          <button #close appButton type="button" kind="secondary" (click)="state.cancel()">
            {{ "common.close" | t }}
          </button>
        }
        @if (state.primaryShown()) {
          <button
            #primary
            appButton
            type="button"
            [busy]="state.busy()"
            (click)="state.confirm()"
          >
            {{ state.primaryLabel() }}
          </button>
        }
      </openclaw-modal-actions>
    } @else {
      <form (submit)="submit($event)" (keydown)="keydown($event)">
        <p class="hint">{{ "chat.mentions.inviteBody" | t }}</p>
        @if (state.ownerBrowser() === false) {
          <app-inline-alert tone="warning" role="alert">{{
            "chat.mentions.inviteOwnerOnly" | t
          }}</app-inline-alert>
        }
        <cds-text-input
          #email
          type="email"
          size="md"
          autocomplete="off"
          hideLabel
          [label]="'chat.mentions.inviteEmail' | t"
          [placeholder]="'chat.mentions.inviteEmailPlaceholder' | t"
          [value]="state.email()"
          [disabled]="state.formDisabled()"
          (valueChange)="state.setEmail($event)"
        />
        <app-access-role-picker
          [role]="state.role()?.name ?? ''"
          [roles]="state.roles()"
          [disabled]="state.formDisabled() || state.roles().length === 0"
          (roleChange)="state.selectRole($event)"
        />
        @if (state.existingMember(); as member) {
          <app-inline-alert tone="info" role="note">{{
            "chat.mentions.inviteExistingMember" | t: { name: member.name }
          }}</app-inline-alert>
        }
        @if (state.adminWarning(); as warning) {
          <app-inline-alert tone="warning" role="note">{{ warning }}</app-inline-alert>
        }
        @if (state.error(); as error) {
          <app-inline-alert tone="danger" role="alert">{{ error }}</app-inline-alert>
        }
        <openclaw-modal-actions>
          <button appButton type="button" kind="secondary" (click)="state.cancel()">
            {{ "common.cancel" | t }}
          </button>
          <button
            appButton
            type="submit"
            [busy]="state.busy()"
            [disabled]="!state.canSubmit() && !state.busy()"
          >
            {{ state.submitLabel() }}
          </button>
        </openclaw-modal-actions>
      </form>
    }
  `,
  styles: `
    :host,
    form {
      display: grid;
      gap: var(--space-3);
      min-width: 0;
    }

    :host {
      padding: var(--space-4);
    }

    h2,
    p {
      margin: 0;
    }

    h2 {
      color: var(--text-strong);
      font-size: var(--control-ui-text-lg);
      font-weight: 600;

      &:focus {
        outline: none;
      }
    }

    .hint {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
      line-height: 1.55;
      overflow-wrap: anywhere;
    }

    .link {
      display: flex;
      gap: var(--space-2);
      align-items: center;
      min-width: 0;
      min-height: 42px;
      padding: 0 5px 0 13px;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--bg-content, var(--bg));
    }

    code {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      font-family: var(--mono);
      font-size: var(--control-ui-text-sm);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
  host: { class: "chat-mention-invite" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MentionInviteDialog {
  protected readonly state = injectDialogState(MentionInvite);
  protected readonly dialog = inject(DIALOG_REF);

  private readonly heading = viewChild.required<ElementRef<HTMLElement>>("heading");
  private readonly email =
    viewChild<ElementRef<HTMLElementTagNameMap["cds-text-input"]>>("email");
  private readonly copy = viewChild<string, ElementRef<HTMLElement>>("copy", { read: ElementRef });
  private readonly close = viewChild<string, ElementRef<HTMLElement>>("close", {
    read: ElementRef,
  });
  private readonly primary = viewChild<string, ElementRef<HTMLElement>>("primary", {
    read: ElementRef,
  });

  constructor() {
    const injector = inject(Injector);
    const controls = {
      copy: this.copy,
      close: this.close,
      primary: this.primary,
    } satisfies Record<MentionInviteControl, unknown>;
    inject(DestroyRef).onDestroy(
      this.state.attachFocus((control) => {
        const element = untracked(controls[control])?.nativeElement;
        if (element?.contains(document.activeElement)) {
          this.heading().nativeElement.focus({ preventScroll: true });
        }
      }),
    );
    // The field takes the focus once the user may write in it.
    const loaded = effect(() => {
      if (this.state.ownerBrowser() !== null) {
        afterNextRender(() => focusCarbon(this.email()), { injector });
        loaded.destroy();
      }
    });
  }

  /** Enter in a Carbon field does not submit the form. */
  protected keydown(event: KeyboardEvent): void {
    const [field] = event.composedPath();
    if (
      event.key === "Enter" &&
      field instanceof HTMLInputElement &&
      !isComposingKeyboardEvent(event)
    ) {
      this.submit(event);
    }
  }

  protected submit(event: Event): void {
    event.preventDefault();
    void this.state.submit();
  }
}
