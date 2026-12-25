import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { chatPullRequestRows } from "@ui/pages/chat/components/chat-pull-request-rows.ts";
import { hasChatPullRequests, showWorkRow } from "@ui/pages/chat/components/chat-pull-requests.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { lazyComponent } from "../../../../shared/content-views/lazy-component";
import { PanelLoadingSkeleton } from "../../../../shared/panel/loading-skeleton";
import { ChatImportBoundary } from "../../../tools/cards/chat-import-boundary";
import { rowSources, type PullRequestListProps } from "../pull-requests";

const content = lazyComponent(() =>
  import("./chat-pull-requests-content").then((module) => module.ChatPullRequestsContent),
);

/**
 * The pull requests of a session: `ChatFooter.pullRequests` above the composer, or `compact` in the
 * details of a session. Its code loads when there is something to show.
 */
@Component({
  selector: "app-chat-pull-requests",
  imports: [ChatImportBoundary, PanelLoadingSkeleton, TranslatePipe],
  template: `
    @for (key of keys(); track key) {
      <app-chat-import-boundary
        inline
        [source]="content"
        [inputs]="inputs()"
        [fallback]="loading"
      />
    }
    <ng-template #loading>
      @if (props().compact) {
        <div
          class="chat-prs"
          role="status"
          aria-busy="true"
          [attr.aria-label]="'common.loading' | t"
        >
          @for (row of placeholders(); track $index) {
            <div class="chat-pr chat-pr--compact chat-pr--summary" aria-hidden="true">
              <span class="skeleton skeleton-line skeleton-line--long"></span>
            </div>
          }
        </div>
      } @else {
        <div class="chat-prs">
          <app-panel-loading-skeleton compact variant="file-list" [label]="'common.loading' | t" />
        </div>
      }
    </ng-template>
  `,
  styleUrls: ["./styles/pull-request-row.css", "./styles/pull-request-summary.css"],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPullRequests {
  readonly props = input.required<PullRequestListProps>();

  protected readonly content = content;
  protected readonly inputs = computed(() => ({ props: this.props() }));
  /** Another session gets other elements. Empty: there is nothing to show. */
  protected readonly keys = computed(() => {
    const props = this.props();
    return hasChatPullRequests(rowSources(props))
      ? [JSON.stringify([props.sessionKey, props.sessionId])]
      : [];
  });
  protected readonly placeholders = computed(() => {
    const props = this.props();
    return !props.publishedOnly && showWorkRow(rowSources(props))
      ? [undefined]
      : chatPullRequestRows(rowSources(props));
  });
}
