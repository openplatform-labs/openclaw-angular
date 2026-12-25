import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { ApplicationContext } from "@ui/app/context-types.ts";
import type { SidebarInboxEntry } from "@ui/components/sidebar-attention-entries.ts";
import { registerSidebarAttentionEnglish } from "@ui/i18n/locales/en-sidebar-attention.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { sessionNavigationTarget } from "@ui/lib/sessions/route-navigation.ts";
import { pluginPageLocation } from "@ui/plugins/page-location.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { storeSignal } from "../../core/state/store-signal";
import { type FacepileUser, ViewerAvatar } from "../../shared/identity/viewer-avatar";
import { Button } from "../../shared/ui/button";
import { SidebarAttentionFocusTarget } from "../approvals/sidebar-attention-focus";
import { SidebarNotificationCard } from "./sidebar-notification-card";

registerEnglishCatalog(registerSidebarAttentionEnglish);

export type SidebarMention = Extract<SidebarInboxEntry, { type: "mention" }>["mention"];

/** Someone mentioned the user: who, where, the text, and a link to the place. */
@Component({
  selector: "app-sidebar-mention-item",
  imports: [
    Button,
    SidebarAttentionFocusTarget,
    SidebarNotificationCard,
    TranslatePipe,
    ViewerAvatar,
  ],
  template: `
    <article
      class="sidebar-mention-row"
      data-attention-kind="mention"
      [inert]="dismissing()"
      [attr.data-mention-id]="mention().id"
      [attr.aria-label]="label()"
    >
      <app-sidebar-notification-card
        dismissible
        [title]="mention().sessionTitle"
        [detail]="label()"
        [timestampMs]="mention().createdAt"
        [dismissing]="dismissing()"
        [dismissDisabled]="!canDismiss()"
        (dismiss)="dismiss.emit()"
      >
        <openclaw-viewer-avatar sidebarCardIcon decorative variant="footer" [user]="sender()" />
        @if (mention().excerpt; as excerpt) {
          <p class="sidebar-mention-row__excerpt">{{ excerpt }}</p>
        }
        <div class="sidebar-issues-panel__actions sidebar-mention-row__actions">
          <a
            appButton
            appSidebarAttentionFocus
            kind="primary"
            class="sidebar-issues-panel__action sidebar-issues-panel__action--primary"
            [attr.href]="target().href"
            (click)="open($event)"
            >{{ "attention.mentions.open" | t }}</a
          >
        </div>
      </app-sidebar-notification-card>
    </article>
  `,
  styleUrl: "./styles/sidebar-issues-rows.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarMentionItem {
  readonly mention = input.required<SidebarMention>();
  readonly dismissing = input(false, { transform: booleanAttribute });
  readonly canDismiss = input(false, { transform: booleanAttribute });
  readonly navigate = input.required<ApplicationContext["navigate"]>();
  readonly dismiss = output();
  /** The link was followed, right before `navigate`. */
  readonly opened = output();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly pluginTabs = storeSignal(
    this.context.gateway,
    () => this.context.gateway.snapshot.hello?.controlUiTabs,
    { equal: Object.is },
  );
  protected readonly sender = computed((): FacepileUser => {
    const { senderProfileId: id, senderLabel: name, senderAvatarUrl: avatarUrl } = this.mention();
    return { id, identity: { type: "profile", id }, name, avatarUrl, watchedSessions: [] };
  });
  protected readonly label = computed(() =>
    t("attention.mentions.from", { sender: this.mention().senderLabel }),
  );
  protected readonly target = computed(() => {
    const { pluginPage, sessionKey, sessionTitle, agentId } = this.mention();
    const { basePath } = this.context;
    if (pluginPage) {
      const options = pluginPageLocation(
        this.pluginTabs(),
        pluginPage.pluginId,
        pluginPage,
        basePath,
      );
      return { route: options.route, options, href: options.pathname + options.search };
    }
    return {
      route: "chat" as const,
      ...sessionNavigationTarget({
        face: "chat",
        sessionKey,
        fallbackAgentId: agentId,
        basePath,
        row: { key: sessionKey, displayName: sessionTitle },
        exactKey: true,
      }),
    };
  });

  protected open(event: MouseEvent): void {
    handleNavigationClick(event, () => {
      const { route, options } = this.target();
      this.opened.emit();
      this.navigate()(route, options);
    });
  }
}
