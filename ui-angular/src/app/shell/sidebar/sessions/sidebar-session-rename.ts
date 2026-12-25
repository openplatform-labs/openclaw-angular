import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import {
  clearCompositionEnd,
  isComposingKeyboardEvent,
  recordCompositionEnd,
} from "@ui/lib/ime.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { readSessionMethodAccess } from "@ui/lib/session-method-access.ts";
import { resolveSessionRenamePatch } from "@ui/lib/session-rename.ts";
import { showToast } from "@ui/lib/toast.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SIDEBAR_RENAME_SCOPE } from "./rename-order";
import { ownerReader, type SessionListHost } from "./session-list-host";

registerEnglishCatalog(registerChatSessionEnglish);

/**
 * Edits the title of a session in its row. Enter and leaving the field save, Escape cancels. It
 * closes without saving when the connection changes, because the session may then be another one.
 */
@Component({
  selector: "app-sidebar-session-rename",
  imports: [TranslatePipe],
  template: `
    <input
      #field
      class="sidebar-recent-session__rename-input"
      [value]="value()"
      [readOnly]="saving()"
      [attr.aria-busy]="saving() ? 'true' : null"
      [attr.aria-label]="'chat.sessionHeader.renameInputAria' | t"
      [attr.placeholder]="'chat.sessionHeader.renameInputPlaceholder' | t"
      (input)="value.set(field.value)"
      (compositionend)="recordCompositionEnd($event)"
      (keyup)="clearCompositionEnd($event)"
      (keydown)="press($event)"
      (blur)="leave($event)"
    />
  `,
  styleUrl: "./styles/row-rename.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarSessionRename {
  readonly host = input.required<SessionListHost>();
  /** The session as it was when the edit began. */
  readonly session = input.required<SidebarRecentSession>();
  readonly currentSession = input.required<SidebarRecentSession>();
  readonly close = output();

  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>("field");
  protected readonly value = linkedSignal(() => this.session().renameValue);
  protected readonly saving = signal(false);
  protected readonly recordCompositionEnd = recordCompositionEnd;
  protected readonly clearCompositionEnd = clearCompositionEnd;

  /** Where the edit began: `null` until the first render. */
  private origin: ReturnType<SidebarSessionRename["connection"]> | null = null;
  private settled = false;

  private readonly access = ownerReader(
    this.host,
    this.currentSession,
  )(({ sessionDataContext }, session) =>
    readSessionMethodAccess(sessionDataContext?.gateway.snapshot ?? null, {
      method: "sessions.patch",
      params: { key: untracked(this.session).key, label: null },
      sessionScope: true,
      session,
      allowDeferred: true,
    }),
  );
  private readonly client = ownerReader(
    this.host,
    () => undefined,
  )(({ sessionDataContext }) => sessionDataContext?.gateway.snapshot.client);

  constructor() {
    const release = inject(SIDEBAR_RENAME_SCOPE, { optional: true })?.hold();
    inject(DestroyRef).onDestroy(() => {
      this.settled = true;
      release?.();
    });
    effect(() => {
      this.origin ??= untracked(() => this.connection());
      if (!this.access().allowed || this.client() !== this.origin.client) {
        untracked(() => this.finish());
      }
    });
    afterNextRender(() => {
      const { nativeElement } = this.field();
      nativeElement.focus();
      nativeElement.select();
    });
  }

  protected press(event: KeyboardEvent): void {
    if (isComposingKeyboardEvent(event)) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      void this.commit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      this.finish();
    }
  }

  protected leave(event: FocusEvent): void {
    clearCompositionEnd(event);
    void this.commit();
  }

  private connection() {
    const context = this.host().owner.sessionDataContext;
    return { context, sessions: context?.sessions, client: context?.gateway.snapshot.client };
  }

  private finish(): void {
    if (!this.settled) {
      this.settled = true;
      this.close.emit();
    }
  }

  private async commit(): Promise<void> {
    if (this.settled || this.saving() || !this.access().allowed) {
      return;
    }
    const now = this.connection();
    const snapshot = now.context?.gateway.snapshot;
    // Without a connection the text stays, to be saved later.
    if (!snapshot || (snapshot.phase !== "connected" && !snapshot.hello)) {
      return;
    }
    const session = this.session();
    const patch = resolveSessionRenamePatch(this.value(), session.renameValue, session.userLabel);
    const { origin } = this;
    if (
      !patch ||
      now.context !== origin?.context ||
      now.sessions !== origin.sessions ||
      now.client !== origin.client
    ) {
      this.finish();
      return;
    }
    this.saving.set(true);
    try {
      const result = await this.host().owner.sessionOrganizer.patchSession(session, patch, {
        sessionScope: true,
      });
      if (result !== "failed") {
        this.finish();
      }
    } catch (error) {
      if (!this.settled) {
        showToast({ severity: "error", message: formatUiError(error) });
      }
    } finally {
      if (!this.settled) {
        this.saving.set(false);
      }
    }
  }
}
