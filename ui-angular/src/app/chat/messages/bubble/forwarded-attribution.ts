import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { isSubagentSessionKey, parseAgentSessionKey } from "@ui/lib/sessions/session-key.ts";
import { persistedMessageEntryId } from "@ui/pages/chat/chat-thread-items.ts";
import { readAutomationRun } from "@ui/pages/chat/chat-turn-boundary.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SessionLink } from "../../../shared/session-view/session-link";
import { iconFor } from "../../../shared/ui/icons";
import type { ChatMessageGroupOptions } from "../../tools/rich-cards/message-views";
import { ForwardedAvatar } from "./chat-avatar";
import { useMessageStyles } from "./message-styles";

registerEnglishCatalog(registerChatMessageMetadataEnglish);

export type ForwardedAttributionOptions = ChatMessageGroupOptions & {
  /** Counts several updates of one session: "2 updates from …". */
  updateCount?: number;
  /** Leaves the avatar out, where another one stands beside the messages. */
  sourceOnly?: boolean;
};

function forwardedSource(group: MessageGroup, options: ForwardedAttributionOptions) {
  const sessionKey = group.senderSession?.sessionKey;
  const parsed = sessionKey ? parseAgentSessionKey(sessionKey) : null;
  const cronRun = /^cron:([^:]+):run:([^:]+)$/u.exec(parsed?.rest ?? "");
  const message = group.messages[0]?.message;
  const automation = readAutomationRun(message);
  const job = automation?.jobId ?? cronRun?.[1];
  const run = automation?.runId ?? cronRun?.[2];
  const isOtherAgent = Boolean(
    !isSubagentSessionKey(sessionKey) &&
    parsed &&
    options.agentId &&
    parsed.agentId !== options.agentId,
  );
  const agentName = parsed
    ? options.agents?.find((agent) => agent.id === parsed.agentId)?.identity?.name?.trim() ||
      parsed.agentId
    : undefined;
  const isMainSession = Boolean(parsed && options.mainKey && parsed.rest === options.mainKey);
  const label =
    group.senderSession?.label ??
    (job ? t("chat.messages.forwardedAutomation") : isMainSession ? agentName : undefined);
  const linkKey = parsed ? sessionKey : undefined;
  return {
    sessionKey,
    linkKey,
    agentId: parsed?.agentId,
    isOtherAgent,
    label,
    linkLabel: label ?? linkKey ?? "",
    linksToAgent: isOtherAgent && isMainSession,
    agentPrefix: !isMainSession && isOtherAgent ? agentName : undefined,
    automationHref:
      job && run
        ? `${pathForRoute("cron", options.basePath)}?${new URLSearchParams({ job, run })}`
        : undefined,
    display: label ? undefined : options.displayFacts?.forRow(persistedMessageEntryId(message)),
  };
}

/** Which session, agent or automation sent a message. The element itself is the line. */
@Component({
  selector: "app-forwarded-attribution",
  imports: [ForwardedAvatar, IconDirective, NgTemplateOutlet, SessionLink, TranslatePipe],
  template: `
    @let from = source();
    <span class="chat-reply-attribution__icon" aria-hidden="true"
      ><svg [appIcon]="forward"></svg></span
    >&ngsp;
    @if (from.linkKey) {
      <span>{{ intro() }}</span>&ngsp;
      @if (from.isOtherAgent) {
        <span class="chat-reply-attribution__agent">
          @if (avatarAgentId(); as agentId) {
            <span class="chat-reply-attribution__agent-avatar" aria-hidden="true">
              <app-forwarded-avatar [agentId]="agentId" [options]="options()" />
            </span>
          }
          @if (from.agentPrefix) {
            <span>{{ from.agentPrefix }}</span>
          } @else {
            <ng-container [ngTemplateOutlet]="link" />
          }
        </span>
        @if (from.agentPrefix) {
          &ngsp;<span aria-hidden="true">·</span>&ngsp;
          <ng-container [ngTemplateOutlet]="link" />
        }
      } @else {
        <ng-container [ngTemplateOutlet]="link" />
      }
    } @else if (from.sessionKey) {
      <span>{{ intro() }}</span>&ngsp;
      <span [class.markdown-session-link--titled]="from.label"
        ><span class="session-label">{{ from.label ?? from.sessionKey }}</span></span
      >
    } @else {
      <span>
        @if (options().updateCount; as count) {
          <ng-container
            >{{
              (count === 1
                ? "chat.messages.interSessionUpdate"
                : "chat.messages.interSessionUpdates"
              ) | t: { count: count.toString() }
            }}
            ·
          </ng-container>
        }
        {{
          group().senderSession?.agentId
            ? ("chat.messages.forwardedFromAgent"
              | t: { agentId: group().senderSession?.agentId ?? "" })
            : ("chat.messages.forwardedMessage" | t)
        }}</span
      >
    }
    <ng-template #link>
      @if (from.automationHref) {
        <a
          class="markdown-session-link markdown-session-link--titled markdown-session-link--automation"
          role="link"
          tabindex="0"
          data-cron-run-link=""
          [attr.href]="from.automationHref"
          ><span class="session-link-icon" aria-hidden="true"><svg [appIcon]="clock"></svg></span
          ><span class="session-label">{{ from.linkLabel }}</span></a
        >
      } @else {
        @for (key of [from.linkKey]; track key) {
          <app-session-link
            [sessionKey]="key"
            [label]="from.linkLabel"
            [titled]="!!from.label"
            [agent]="from.linksToAgent"
            [display]="from.display"
          />
        }
      }
    </ng-template>
  `,
  host: { class: "chat-reply-attribution chat-reply-attribution--forwarded" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForwardedAttribution {
  readonly group = input.required<MessageGroup>();
  readonly options = input.required<ForwardedAttributionOptions>();

  protected readonly forward = iconFor("forward");
  protected readonly clock = iconFor("clock");
  protected readonly source = computed(() => forwardedSource(this.group(), this.options()));
  protected readonly intro = computed(() => {
    const { updateCount } = this.options();
    return updateCount === undefined
      ? t("chat.messages.forwardedFrom")
      : t(
          updateCount === 1
            ? "chat.messages.interSessionUpdateFrom"
            : "chat.messages.interSessionUpdatesFrom",
          { count: String(updateCount) },
        );
  });
  protected readonly avatarAgentId = computed(() => {
    const options = this.options();
    const { agentId, isOtherAgent } = this.source();
    return isOtherAgent &&
      !options.sourceOnly &&
      options.updateCount === undefined &&
      options.agents?.some((agent) => agent.id === agentId)
      ? agentId
      : undefined;
  });

  constructor() {
    useMessageStyles();
  }
}
