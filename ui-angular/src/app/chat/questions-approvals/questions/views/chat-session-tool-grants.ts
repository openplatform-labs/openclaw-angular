import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { ChatSessionToolGrantRow } from "@ui/pages/chat/components/chat-session-tool-grants-data.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { Button } from "../../../../shared/ui/button";
import { ChatImportBoundary } from "../../../tools/cards/chat-import-boundary";
import { createSessionToolGrants } from "../session-tool-grants";
import { ROLE_MAKE_PERMANENT_DIALOG } from "./role-make-permanent";

/** The tools that one person may use in this session. `toolGrantActions` has the actions. */
@Component({
  selector: "app-chat-session-tool-grants",
  imports: [Button, ChatImportBoundary, TranslatePipe],
  template: `
    @let view = grantsOf.view();
    <div class="chat-session-tool-grants">
      <span class="chat-session-tool-grants__heading">{{ view.heading }}</span>
      <ul class="chat-session-tool-grants__list">
        @for (row of view.rows; track row.tool) {
          <li class="chat-session-tool-grants__grant">
            <span class="chat-session-tool-grants__label">
              <code class="chat-session-tool-grants__tool" [title]="row.tool">{{ row.tool }}</code>
              <span class="chat-session-tool-grants__by">{{ row.by }}</span>
            </span>
            @if (row.revoke; as revoke) {
              <button
                appButton
                type="button"
                kind="tertiary"
                class="chat-session-tool-grants__revoke"
                [disabled]="revoke.disabled"
                [attr.title]="revoke.reason"
                [attr.aria-label]="revoke.label"
                (click)="grantsOf.revoke(row.tool)"
              >
                {{ revoke.text }}
              </button>
            }
          </li>
        }
      </ul>
      @if (view.makePermanent; as make) {
        <button
          appButton
          type="button"
          kind="tertiary"
          class="chat-session-tool-grants__permanent"
          [attr.aria-label]="make.label"
          (click)="grantsOf.makePermanent()"
        >
          {{ make.text }}
        </button>
      }
      @if (dialogInputs(); as inputs) {
        @if (dialog) {
          <app-chat-import-boundary inline [source]="dialog" [inputs]="inputs" />
        } @else {
          <div class="chat-session-tool-grants__failure" role="alert">
            {{ "lazyView.errorTitle" | t }}
          </div>
        }
      }
    </div>
  `,
  styleUrl: "./styles/tool-grants.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionToolGrants {
  readonly person = input.required<string>();
  readonly name = input.required<string>();
  readonly grants = input.required<readonly ChatSessionToolGrantRow[]>();
  /** Why the rights cannot be taken away now. */
  readonly disabledReason = input<string>();
  /** Functions and not outputs, because a missing one takes its button away. */
  readonly onRevoke = input<(tool: string) => void>();
  readonly onClearGrants = input<(tools: readonly string[]) => Promise<boolean>>();

  protected readonly dialog = inject(ROLE_MAKE_PERMANENT_DIALOG);
  protected readonly grantsOf = createSessionToolGrants(
    computed(() => ({
      person: this.person(),
      name: this.name(),
      grants: this.grants(),
      disabledReason: this.disabledReason(),
      onRevoke: this.onRevoke(),
      onClearGrants: this.onClearGrants(),
    })),
  );
  protected readonly dialogInputs = computed(() => {
    const permanent = this.grantsOf.permanent();
    return permanent && { ...permanent, closeDialog: () => this.grantsOf.closePermanent() };
  });
}
