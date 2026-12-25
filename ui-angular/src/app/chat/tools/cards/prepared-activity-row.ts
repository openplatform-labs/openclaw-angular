import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { AgentActivityItem } from "@openclaw/gateway-protocol";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import { resolveToolDisplayIcon } from "@ui/lib/chat/tool-display-icon.ts";
import { resolveToolDisplayIdentity } from "@ui/lib/chat/tool-display-identity.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ToolRenderOptions } from "@ui/pages/chat/components/chat-tool-render-model.ts";
import { useToolCardStyles } from "./tool-card-styles";
import { ChatToolIcon } from "./tool-icon";
import { preparedAutomationLabel } from "./tool-operation-copy";

registerEnglishCatalog(registerChatToolLabelsEnglish);

/** Something that the agent did and reported itself, without a tool call that could be opened. */
@Component({
  selector: "app-prepared-activity-row",
  imports: [ChatToolIcon],
  template: `
    <div class="chat-tool-msg-collapse">
      <div class="chat-tool-msg-summary chat-tool-row">
        <span class="chat-tool-msg-summary__icon" aria-hidden="true">
          <openclaw-chat-tool-icon [name]="icon()" [tool]="tool()" />
        </span>
        <span class="chat-tool-disclosure__content">
          <span class="chat-tool-row__title">{{ title() }}</span>
        </span>
        @if (!isDeliveryReport() && activity().kind !== "helper-update") {
          <span
            [class]="
              activity().status === 'failed'
                ? 'chat-tool-failure'
                : activity().status === 'skipped'
                  ? 'chat-tool-skipped'
                  : 'chat-activity-group__outcome'
            "
            >{{ status() }}</span
          >
        }
      </div>
      @if (detail(); as detail) {
        <div [class]="isDeliveryReport() ? 'chat-tool-card__block-content' : 'chat-tool-msg-body'">
          {{ detail }}
        </div>
      }
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PreparedActivityRow {
  readonly activity = input.required<AgentActivityItem>();
  readonly options = input.required<Pick<ToolRenderOptions, "pluginToolIcons">>();

  protected readonly isDeliveryReport = computed(
    () => this.activity().kind === "subagent-delivery",
  );
  protected readonly icon = computed(() => {
    const { commandBearing, name } = this.activity();
    return this.isDeliveryReport()
      ? "bot"
      : commandBearing
        ? "squareTerminal"
        : resolveToolDisplayIcon(name ?? "");
  });
  protected readonly tool = computed(() => ({
    toolName: this.activity().name ?? "",
    pluginToolIcons: this.options().pluginToolIcons,
  }));
  protected readonly title = computed(() => {
    const { name, title } = this.activity();
    return this.isDeliveryReport()
      ? t("chat.toolCards.subagentResult")
      : (preparedAutomationLabel(name, title) ??
          (title || resolveToolDisplayIdentity(name ?? "").label));
  });
  protected readonly status = computed(() =>
    t(`chat.toolCards.${this.activity().status || "outcomeUnknown"}`),
  );
  protected readonly detail = computed(() => {
    const { error, summary, progressText } = this.activity();
    return error || summary || progressText;
  });

  constructor() {
    useToolCardStyles();
  }
}
