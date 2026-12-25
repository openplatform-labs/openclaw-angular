import { NgTemplateOutlet } from "@angular/common";
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { isSessionTitlePending, resolveSessionTitleText } from "@ui/lib/session-display.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { GatewayStatus } from "../../../shell/sidebar/frame/gateway-status";
import { AgentIdentityAvatar } from "../../../shared/identity/agent-identity-avatar";
import { SessionColorDot } from "../../../shared/session-view/session-color-dot";
import { SessionTitlePlaceholder } from "../../../shared/session-view/session-title-placeholder";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import { ChatSessionPublicIndicator } from "../sharing/public-indicator";
import type { ChatPaneHeaderProps } from "./pane-header.types";
import { ProjectCrumb } from "./project-crumb";
import { SessionRenameInput } from "./session-rename-input";

registerEnglishCatalog(registerChatSessionEnglish);

/** The agent of the pane, which leads to its settings. */
@Component({
  selector: "app-agent-crumb",
  imports: [AgentIdentityAvatar, TranslatePipe],
  template: `
    @let agent = this.agent();
    <button
      type="button"
      class="chat-pane__agent-identity"
      [attr.aria-label]="'agentChip.namedSettings' | t: { name: agent.name }"
      (click)="header().onOpenAgentSettings?.(agent.id)"
    >
      <span class="chat-pane__agent-avatar" aria-hidden="true">
        <openclaw-agent-identity-avatar [agent]="agent" />
      </span>
      @if (header().mergedChrome) {
        <span class="chat-pane__agent-name">{{ agent.name }}</span>
      }
    </button>
  `,
  styleUrl: "./styles/agent-crumb.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentCrumb {
  readonly header =
    input.required<Pick<ChatPaneHeaderProps, "mergedChrome" | "onOpenAgentSettings">>();
  readonly agent = input.required<NonNullable<ChatPaneHeaderProps["agent"]>>();
}

@Component({
  selector: "app-crumb-separator",
  template: `
    <span class="chat-pane__crumb-sep" aria-hidden="true">
      @if (merged()) {
        /
      } @else {
        <svg width="4" height="20" viewBox="0 0 4 20" fill="none">
          <path
            d="M3.3 4.7.7 15.3"
            stroke="currentColor"
            stroke-width="1.4"
            stroke-linecap="round"
          />
        </svg>
      }
    </span>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class CrumbSeparator {
  readonly merged = input.required<boolean>();
}

@Component({
  selector: "app-session-title",
  imports: [SessionColorDot, SessionTitlePlaceholder, TextOverflowDirective],
  template: `
    @if (!mobileHost()) {
      <app-session-color-dot [value]="color()" />
    }
    <span
      appTextOverflow
      [class]="mobileHost() ? 'mobile-header__title-text' : 'chat-pane__session-title-text'"
      [attr.data-side-chat]="sideTitle() ? '' : null"
    >
      @if (pending()) {
        <app-session-title-placeholder />
      } @else {
        {{ sideTitle() ?? header().title }}
      }
    </span>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SessionTitle {
  readonly header = input.required<ChatPaneHeaderProps>();
  readonly mobileHost = input.required<boolean>();

  protected readonly color = computed(() => {
    const { catalog, catalogColor, session, sessionColor } = this.header();
    return catalog ? catalogColor : (sessionColor ?? session?.color);
  });
  protected readonly sideTitle = computed(() => {
    const { catalog, session } = this.header();
    if (catalog || session?.createdSurface !== "side-chat") {
      return undefined;
    }
    const label = t("chat.sessionHeader.sideChat");
    const title = resolveSessionTitleText(session.key, session);
    return title && title !== label ? `${label} · ${title}` : label;
  });
  protected readonly pending = computed(() => {
    const { catalog, session, titlePending } = this.header();
    return (
      !this.sideTitle() &&
      (titlePending ?? (!catalog && isSessionTitlePending(session?.key ?? "", session)))
    );
  });
}

/**
 * Where the pane is: the agent or the project, the session that this one belongs to, and its own
 * name, which a click edits. `mobileHost` is the form for the phone header, where the name comes
 * first and opens the details. Source: chat-pane-header-identity.tsx.
 */
@Component({
  selector: "app-identity-crumbs",
  imports: [
    AgentCrumb,
    ChatSessionPublicIndicator,
    CrumbSeparator,
    GatewayStatus,
    NgTemplateOutlet,
    ProjectCrumb,
    SessionRenameInput,
    SessionTitle,
    TranslatePipe,
  ],
  templateUrl: "./chat-pane-header-identity.html",
  styleUrl: "./styles/crumbs.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IdentityCrumbs {
  readonly header = input.required<ChatPaneHeaderProps>();
  readonly mobileHost = input(false, { transform: booleanAttribute });

  protected readonly agent = computed(() => {
    const { agent, mergedChrome } = this.header();
    return mergedChrome ? undefined : agent;
  });
  protected readonly project = computed(() => {
    const { catalog, workspaceLabel } = this.header();
    return !this.agent() && !catalog && Boolean(workspaceLabel);
  });
  protected readonly status = computed(() => {
    const { gatewayStatus, mergedChrome } = this.header();
    return !this.mobileHost() &&
      mergedChrome &&
      gatewayStatus?.kind &&
      gatewayStatus.kind !== "connected"
      ? gatewayStatus
      : null;
  });
  protected readonly readOnly = computed(() => {
    const { catalog, renameDisabledReason, session } = this.header();
    return catalog || !session || Boolean(renameDisabledReason);
  });
}
