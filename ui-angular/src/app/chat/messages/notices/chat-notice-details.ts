import { NgComponentOutlet, NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from "@angular/core";
import type { ModelCatalogEntry } from "@ui/api/types.ts";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { InlineNotice } from "./inline-notice";
import { CHAT_NOTICE_NEIGHBOURS } from "./notice-neighbours";
import type { ChatNoticeRecovery, NoticeItem } from "./notice-types";
import { OrdinaryNotice } from "./ordinary-notice";

const permissionCard = lazyComponent<unknown>(() =>
  import("../../questions-approvals/questions/views/chat-permission-card").then(
    (module) => module.ChatPermissionCard,
  ),
);

/** A notice that is not about a failed run: a card, a text that opens, or an ordinary notice. */
@Component({
  selector: "app-chat-notice-details",
  imports: [ChatImportBoundary, InlineNotice, NgComponentOutlet, NgTemplateOutlet, OrdinaryNotice],
  template: `
    @let notice = item();
    <ng-template #plain><app-ordinary-notice [item]="notice" /></ng-template>
    @if (notice.pluginNotice) {
      @if (pluginView(); as view) {
        <ng-container
          *ngComponentOutlet="
            view;
            inputs: {
              item: notice,
              agentId: agentId(),
              sessionKey: recovery()?.sessionKey,
              presented: presented(),
              fallback: plain,
            }
          "
        />
      } @else {
        <ng-container [ngTemplateOutlet]="plain" />
      }
    } @else if (notice.permissionMissing) {
      <div [attr.data-chat-row-key]="notice.key" [attr.data-ts]="notice.timestamp">
        <app-chat-import-boundary
          [source]="permissionCard"
          [inputs]="{ request: notice.permissionMissing, onRetry: onPermissionRetry() }"
        />
      </div>
    } @else if (notice.collapsedBody && notice.text) {
      <app-inline-notice [item]="notice" />
    } @else if (skillLearned && notice.skillChanges) {
      <div [attr.data-chat-row-key]="notice.key" [attr.data-ts]="notice.timestamp">
        <app-chat-import-boundary
          [source]="skillLearned"
          [inputs]="{ notice: notice.skillChanges }"
        />
      </div>
    } @else {
      <app-ordinary-notice
        [item]="notice"
        [recovery]="recovery()"
        [onOpenHelper]="onOpenHelper()"
        [modelCatalog]="modelCatalog()"
      />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatNoticeDetails {
  readonly item = input.required<NoticeItem>();
  readonly modelCatalog = input<ModelCatalogEntry[]>();
  readonly presented = input<boolean>();
  readonly recovery = input<ChatNoticeRecovery>();
  /** Functions of the pane. A notice without them has no button for it. */
  readonly onOpenHelper = input<(sessionKey: string) => void>();
  readonly onPermissionRetry = input<(message: string) => void>();

  protected readonly permissionCard = permissionCard;
  readonly #neighbours = inject(CHAT_NOTICE_NEIGHBOURS);
  protected readonly skillLearned = this.#neighbours.skillLearned;
  protected readonly pluginView = computed(() => this.#neighbours.pluginNotice?.component());
  protected readonly agentId = computed(
    () => this.recovery()?.fullMessageAgentId ?? this.recovery()?.currentAgentId,
  );

  constructor() {
    effect(() => {
      if (this.item().pluginNotice) {
        untracked(() => this.#neighbours.pluginNotice?.load());
      }
    });
  }
}
