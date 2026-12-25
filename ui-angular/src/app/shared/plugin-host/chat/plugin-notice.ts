import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  type TemplateRef,
} from "@angular/core";
import type { ChatItem } from "@ui/lib/chat/chat-types.ts";
import { injectPresented } from "../../../chat/tools/cards/presented";
import { useToolCardStyles } from "../../../chat/tools/cards/tool-card-styles";
import { IconDirective } from "../../carbon/icon.directive";
import { iconFor } from "../../ui/icons";
import { injectPlugins } from "../plugins-signal";
import { PluginView } from "../view/plugin-view";

/**
 * A notice of a plugin. When the plugin has a view for it, the notice opens and shows that view.
 * Otherwise, and in a row that is only kept, it is the ordinary notice.
 */
@Component({
  selector: "app-plugin-notice",
  imports: [IconDirective, NgTemplateOutlet, PluginView],
  template: `
    @for (view of views(); track view.identity) {
      <details
        #details
        class="chat-tool-msg-collapse"
        [attr.data-chat-row-key]="item().key"
        [attr.data-ts]="item().timestamp"
        (toggle)="open.set(details.open)"
      >
        <summary class="chat-inline-disclosure chat-tool-msg-summary chat-tool-row">
          <span class="chat-tool-msg-summary__icon" aria-hidden="true"
            ><svg [appIcon]="file"></svg
          ></span>
          <span class="chat-tool-row__title">{{ item().text }}</span>
          <span class="chat-tool-row__chevron" aria-hidden="true"
            ><svg [appIcon]="chevron"></svg
          ></span>
        </summary>
        @if (open()) {
          <openclaw-plugin-view
            kind="noticeViews"
            [contributionKey]="key()"
            [props]="viewProps()"
          />
        }
      </details>
    } @empty {
      <ng-container [ngTemplateOutlet]="fallback()" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginNotice {
  readonly item = input.required<Extract<ChatItem, { kind: "notice" }>>();
  readonly agentId = input<string>();
  readonly sessionKey = input<string>();
  readonly presented = input<boolean>();
  readonly fallback = input.required<TemplateRef<unknown>>();

  protected readonly file = iconFor("fileText");
  protected readonly chevron = iconFor("chevronRight");
  private readonly plugins = injectPlugins();
  private readonly contentPresented = injectPresented();
  private readonly notice = computed(() => this.item().pluginNotice);
  protected readonly key = computed(() => {
    const notice = this.notice();
    return notice ? `${notice.pluginId}/${notice.type}@${notice.version}` : "";
  });
  private readonly registration = computed(() => {
    const key = this.key();
    return this.plugins()
      ?.registrations("noticeViews")
      .find((entry) => entry.key === key)?.signal;
  });
  private readonly scope = computed(() =>
    this.presented() !== false && this.contentPresented() && this.agentId() && this.sessionKey()
      ? JSON.stringify([this.agentId(), this.sessionKey(), this.notice()?.messageId, this.key()])
      : undefined,
  );
  /** Another registration or another session gets a new, closed disclosure. */
  protected readonly views = computed(() => {
    const registration = this.registration();
    const scope = this.scope();
    return registration && scope ? [{ identity: {}, registration, scope }] : [];
  });
  protected readonly open = linkedSignal({ source: this.views, computation: () => false });
  protected readonly viewProps = computed(() => {
    const notice = this.notice();
    return {
      agentId: this.agentId(),
      sessionKey: this.sessionKey(),
      messageId: notice?.messageId,
      noticeType: notice?.type,
      data: notice?.data,
    };
  });

  constructor() {
    useToolCardStyles();
  }
}
