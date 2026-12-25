import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import {
  readMcpConnectAction,
  type McpConnectAction,
} from "@openclaw-src/agents/mcp-connect-action.js";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import { extractToolCardsCached } from "@ui/lib/chat/tool-cards.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Button } from "../../../shared/ui/button";
import { iconFor } from "../../../shared/ui/icons";
import { ChatActionCard } from "../cards/action-card";

registerEnglishCatalog(registerChatToolLabelsEnglish);

/** Servers that a run could not use before the person signs in to them. */
@Component({
  selector: "app-mcp-connect-cards",
  imports: [Button, ChatActionCard, IconDirective, TranslatePipe],
  template: `
    @for (action of actions(); track action.url) {
      <app-chat-action-card
        icon="lock"
        [heading]="'chat.toolCards.signInTo' | t: { server: action.server }"
        [subtitle]="action.host"
        inline
      >
        <a appButton [href]="action.url" target="_blank" rel="noopener noreferrer"
          >{{ "chat.toolCards.signIn" | t }} <svg [appIcon]="external"></svg
        ></a>
      </app-chat-action-card>
    }
  `,
  styles: `
    svg {
      width: 14px;
      height: 14px;
      margin-inline-start: 6px;
      vertical-align: -2px;
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpConnectCards {
  readonly groups = input.required<readonly MessageGroup[]>();
  protected readonly external = iconFor("externalLink");
  protected readonly actions = computed(() => {
    const byUrl = new Map<string, McpConnectAction>();
    for (const group of this.groups()) {
      for (const item of group.messages) {
        for (const card of extractToolCardsCached(item.message)) {
          const action = readMcpConnectAction(card);
          if (action) {
            byUrl.set(action.authorizationUrl, action);
          }
        }
      }
    }
    return [...byUrl.values()].map((action) => ({
      server: action.serverName,
      url: action.authorizationUrl,
      host: new URL(action.authorizationUrl).host,
    }));
  });
}
