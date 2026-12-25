import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
} from "@angular/core";
import { SESSION_REFRESH_GUIDANCE } from "@openclaw-src/shared/run-failure-notice.js";
import type { ChatRunError } from "@ui/lib/chat/chat-types.ts";
import { readChatFallbackFailureText } from "@ui/pages/chat/components/chat-failure-text.ts";
import { openModelProviderSettings } from "@ui/pages/model-providers/navigation.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { CopyButton } from "../../../shared/ui/copy-button";
import { ChatRunFailureNotice, type ChatRunFailureAction } from "./chat-run-failure-notice";
import type { ChatNoticeRecovery, NoticeItem } from "./notice-types";

/** A run error that the page noticed before the gateway recorded a cause. */
@Component({
  selector: "app-fallback-run-failure",
  imports: [ChatRunFailureNotice, CopyButton, TranslatePipe],
  template: `
    <div
      class="chat-group assistant chat-run-failure-row"
      [attr.data-chat-row-key]="item().key"
      [attr.data-ts]="item().timestamp"
    >
      <openclaw-chat-run-failure-notice
        [title]="text().title"
        [card]="actions().length > 0 || !!diagnostic()"
        [alert]="!busy()"
        [details]="stop() ? undefined : text().details"
        [files]="diagnostic()"
        [actions]="actions()"
        [usageDetails]="usageDetails()"
      >
        @if (diagnostic(); as diagnostic) {
          <app-copy-button detailsAction bare [text]="diagnostic" [label]="'chat.copyError' | t" />
        }
      </openclaw-chat-run-failure-notice>
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FallbackRunFailure {
  readonly item = input.required<NoticeItem>();
  readonly error = input.required<ChatRunError>();
  readonly recovery = input<ChatNoticeRecovery>();

  readonly #injector = inject(Injector);
  protected readonly text = computed(() => readChatFallbackFailureText(this.error().summary));
  protected readonly stop = computed(() => this.error().kind === "stop");
  protected readonly busy = computed(() => this.error().kind === "state_contention");
  protected readonly diagnostic = computed(() =>
    this.stop() && this.text().details ? this.text().message : undefined,
  );
  protected readonly usageDetails = computed(() =>
    this.recovery()?.readUsageLimitDetails?.(this.error().runId),
  );
  protected readonly actions = computed((): readonly ChatRunFailureAction[] => {
    const error = this.error();
    if (error.kind === "auth_refresh") {
      return [
        {
          id: "open_models",
          run: () =>
            openModelProviderSettings(this.#injector.get(APPLICATION_CONTEXT), error.provider),
        },
      ];
    }
    const recovery = this.recovery();
    const refresh = recovery?.onRefresh;
    return refresh &&
      (this.stop() || this.busy() || error.summary.startsWith(SESSION_REFRESH_GUIDANCE))
      ? [
          {
            id: this.busy() ? "check_status" : "refresh",
            disabled: !recovery.connected,
            run: () => void refresh(),
          },
        ]
      : [];
  });
}
