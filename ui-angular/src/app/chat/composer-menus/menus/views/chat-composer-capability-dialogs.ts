import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
} from "@angular/core";
import { retryStaleChunkReloadWhenReachable } from "@ui/app/stale-chunk-reload.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import type { ChatComposerCapabilityDialogs } from "../../../../pages/chat/composer-state/capability/chat-composer-capability-host";
import { LibraryPinRead } from "../../../../pages/skills/library/library-pin-read";
import { ModalDialog } from "../../../../shared/dialogs/modal-dialog";
import { LazyViewError } from "../../../../shared/ui/lazy-view-error";
import { ComposerAddServerDialog } from "./composer-add-server-dialog";

/**
 * The dialogs that the plus menu of a pane opens: a new MCP server, and a skill of the session to
 * read. Each is loaded when it opens first.
 *
 *     <app-chat-composer-capability-dialogs [dialogs]="capabilities.dialogs()" />
 *
 * Port of ChatComposerCapabilityDialogs in ui/src/pages/chat/chat-composer-capability-host.tsx.
 */
@Component({
  selector: "app-chat-composer-capability-dialogs",
  imports: [ComposerAddServerDialog, LazyViewError, LibraryPinRead, ModalDialog, TranslatePipe],
  template: `
    @if (server(); as view) {
      @defer (on immediate) {
        <app-composer-add-server-dialog [view]="view" />
      } @error {
        <openclaw-modal-dialog [label]="'lazyView.errorTitle' | t" (modalCancel)="view.onCancel()">
          <app-lazy-view-error
            closable
            hideDetail
            [error]="undefined"
            [actionLabel]="'common.reload' | t"
            (retry)="reloadPage()"
            (dismiss)="view.onCancel()"
          />
        </openclaw-modal-dialog>
      }
    }
    @if (library(); as view) {
      @defer (on immediate) {
        <app-library-pin-read
          [read]="view.read"
          [file]="view.file"
          (fileChange)="view.onFile($event)"
          (closed)="view.onClose()"
        />
      } @error {
        <openclaw-modal-dialog [label]="'lazyView.errorTitle' | t" (modalCancel)="view.onClose()">
          <app-lazy-view-error
            closable
            hideDetail
            [error]="undefined"
            [actionLabel]="'common.reload' | t"
            (retry)="reloadPage()"
            (dismiss)="view.onClose()"
          />
        </openclaw-modal-dialog>
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatComposerCapabilityDialogsView {
  /** Null while the pane has no connection. */
  readonly dialogs = input.required<ChatComposerCapabilityDialogs | null>();

  protected readonly server = computed(() => {
    const server = this.dialogs()?.addServer;
    return server?.open ? server : null;
  });
  protected readonly library = computed(() => this.dialogs()?.library ?? null);
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  protected reloadPage(): void {
    void retryStaleChunkReloadWhenReachable({ canReload: () => !this.destroyed });
  }
}
