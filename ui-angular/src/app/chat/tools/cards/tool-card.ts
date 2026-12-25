import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type TemplateRef,
} from "@angular/core";
import { readNodePermissionRequest } from "@openclaw/gateway-protocol/node-permissions";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import {
  isRoutineWidgetReceipt,
  resolveToolCardDisplay,
  resolveToolCardOutcome,
} from "@ui/lib/chat/tool-cards.ts";
import { liveToolDisplays } from "@ui/lib/chat/tool-live-output.ts";
import type { ChatToolMessageSource } from "@ui/pages/chat/chat-run-presentation.ts";
import { toolResultSurfaceProps } from "@ui/pages/chat/components/chat-tool-render-model.ts";
import { ownerSignal, parkedSignal } from "../../../core/adapters/owner-signal";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { PluginSurface } from "../../../shared/plugin-host/view/plugin-surface";
import { ChatImportBoundary } from "./chat-import-boundary";
import { TOOL_CARD_NEIGHBOURS, ToolCardNeighbour } from "./neighbour-views";
import { injectPresented } from "./presented";
import { progressReceiptLabel } from "./progress-receipt";
import { ToolApprovalReviews } from "./tool-approval-reviews";
import { ToolCardRowPlaceholder } from "./tool-card-row-placeholder";
import { useToolCardStyles } from "./tool-card-styles";
import type { ToolCardBodyInputs, ToolCardOptions } from "./tool-card-types";
import { ChatToolIcon } from "./tool-icon";

const toolCardBody = lazyComponent(() =>
  import("./tool-card-body").then((module) => module.ToolCardBody),
);

type LiveCall = {
  readonly source: ChatToolMessageSource;
  readonly runId: string;
  readonly callId: string;
  readonly retain: ToolCardOptions["retainGroupedToolOutput"];
};

/**
 * One tool call of the conversation: a row that opens to show input, output and outcome. While the
 * call runs it follows the output, and keeps it as long as the card is open.
 *
 *     <openclaw-chat-tool-card [card]="card" [options]="options()" [children]="nested" />
 */
@Component({
  selector: "openclaw-chat-tool-card",
  imports: [
    ChatImportBoundary,
    ChatToolIcon,
    PluginSurface,
    ToolApprovalReviews,
    ToolCardNeighbour,
    ToolCardRowPlaceholder,
  ],
  template: `
    <ng-template
      [appPluginSurface]="'tool-result'"
      [surfaceProps]="surfaceProps()"
      [presented]="options().presented ?? true"
      [enabled]="options().mediaReadAllowed !== false"
    >
      @if (permission(); as permission) {
        <app-tool-card-neighbour
          [view]="permission.view"
          [inputs]="{ request: permission.request, onRetry: options().onPermissionRetry }"
        />
      } @else if (receipt(); as receipt) {
        <div class="chat-tool-msg-collapse chat-progress-card-receipt">
          <div class="chat-tool-msg-summary chat-tool-row" role="status">
            <span class="chat-tool-msg-summary__icon">
              <openclaw-chat-tool-icon name="listChecks" />
            </span>
            <span class="chat-progress-card-receipt__text">{{ receipt }}</span>
          </div>
        </div>
      } @else {
        <div
          class="chat-tool-msg-collapse chat-tool-msg-collapse--manual"
          [class.is-open]="options().expanded"
          [style.display]="routineReceipt() ? 'none' : null"
        >
          <app-chat-import-boundary
            [source]="body"
            [inputs]="bodyInputs()"
            [fallback]="placeholder"
          />
          <ng-template #placeholder>
            @if (!options().hideSummary) {
              <app-tool-card-row-placeholder [card]="displayCard()" [options]="options()" />
            }
          </ng-template>
          @if (options().showApprovalReviews !== false) {
            <openclaw-chat-tool-reviews [card]="displayCard()" />
          }
        </div>
      }
    </ng-template>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatToolCard {
  private readonly rowPresented = injectPresented();

  readonly card = input.required<ToolCard>();
  readonly options = input.required<ToolCardOptions>();
  /** What an open card shows above its own input: the calls that it made. */
  readonly children = input<TemplateRef<unknown>>();
  /** By default whether there is a template. False for a template that has nothing to show. */
  readonly hasChildren = input<boolean>();

  private readonly neighbours = inject(TOOL_CARD_NEIGHBOURS);
  protected readonly body = toolCardBody;
  protected readonly displayCard = computed(() => resolveToolCardDisplay(this.card()));
  protected readonly nested = computed(() => this.hasChildren() ?? Boolean(this.children()));

  private readonly presented = computed(
    () => this.rowPresented() && (this.options().presented ?? true),
  );
  private readonly liveCall = computed(
    (): LiveCall | undefined => {
      const { toolMessageSource: source, runActive, expanded } = this.options();
      const card = this.card();
      const { runId, callId, live, completed } = card;
      if (!source || !runId || !callId || !live || completed || !this.presented()) {
        return undefined;
      }
      const retain =
        expanded && resolveToolCardOutcome(card, runActive) === "running"
          ? this.options().retainGroupedToolOutput
          : undefined;
      return { source, runId, callId, retain };
    },
    {
      equal: (previous, next) =>
        previous?.source === next?.source &&
        previous?.runId === next?.runId &&
        previous?.callId === next?.callId &&
        previous?.retain === next?.retain,
    },
  );
  private readonly liveOutput = ownerSignal(this.liveCall, {
    read: (call) => {
      const message = call?.source.readToolMessage(call.runId, call.callId);
      return message && liveToolDisplays.get(message);
    },
    subscribe: (call, notify) => {
      const stop = call?.source.subscribeToolMessage(call.runId, call.callId, notify);
      const release = call?.retain?.();
      return () => {
        stop?.();
        release?.();
      };
    },
    equal: Object.is,
  });
  /** A hidden card keeps what it showed last. */
  private readonly output = parkedSignal(this.liveOutput, this.presented);

  protected readonly routineReceipt = computed(() => isRoutineWidgetReceipt(this.displayCard()));
  protected readonly receipt = computed(() => {
    const card = this.displayCard();
    return card.name.trim().toLowerCase() === "progress_card" && !this.nested()
      ? progressReceiptLabel(card, resolveToolCardOutcome(card, this.options().runActive))
      : undefined;
  });
  protected readonly bodyInputs = computed((): ToolCardBodyInputs => ({
    card: this.card(),
    displayCard: this.displayCard(),
    output: this.output(),
    options: this.options(),
    hasChildren: this.nested(),
    children: this.children(),
  }));
  /** For a plugin that draws the results of its tools itself: the `tool-result` surface. */
  readonly surfaceProps = computed(() =>
    toolResultSurfaceProps(this.card(), this.options(), this.output()),
  );
  protected readonly permission = computed(() => {
    const view = this.neighbours.permissionCard;
    const request = readNodePermissionRequest(
      asNullableRecord(this.displayCard().details)?.permissionMissing,
    );
    return view && request ? { view, request } : undefined;
  });

  constructor() {
    useToolCardStyles();
  }
}
