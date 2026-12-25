import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from "@angular/core";
import type { BindPluginActions, PluginActionItem } from "@ui/plugins/control-ui-actions.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuItem } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { iconFor } from "../../../shared/ui/icons";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { injectPresented } from "../../tools/cards/presented";
import { MessageActionButton } from "./message-action-button";
import { MESSAGE_BUBBLE_NEIGHBOURS } from "./neighbours";

/** What plugins can do with one message: a button for one action, a menu for several. */
@Component({
  selector: "app-message-plugin-actions",
  imports: [
    ChatImportBoundary,
    IconDirective,
    Menu,
    MenuTrigger,
    MessageActionButton,
    TranslatePipe,
  ],
  template: `
    @if (contributions; as source) {
      @if (actions().length > 1) {
        <button
          class="chat-footer-btn"
          type="button"
          [attr.aria-label]="'pluginUi.messageActions' | t"
          [attr.title]="'pluginUi.messageActions' | t"
          [appMenuTrigger]="menu"
        >
          <svg [appIcon]="more"></svg>
        </button>
        <app-menu
          #menu
          transient
          [label]="'pluginUi.messageActions' | t"
          [items]="items()"
          (itemSelect)="run($event.detail.id)"
        />
      } @else if (actions()[0]; as action) {
        <button
          appMessageActionButton
          [label]="action.label"
          [icon]="action.icon"
          [disabled]="action.disabled"
          (click)="action.run()"
        ></button>
      }
      <span class="chat-message-plugins" style="display: contents">
        <app-chat-import-boundary inline [source]="source" [inputs]="contributionInputs()" />
      </span>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessagePluginActions {
  readonly sessionKey = input.required<string>();
  readonly messageId = input.required<string>();
  readonly agentId = input<string>();

  protected readonly more = iconFor("moreHorizontal");
  protected readonly contributions = inject(MESSAGE_BUBBLE_NEIGHBOURS).pluginContributions;
  private readonly presented = injectPresented();
  private readonly readActions = signal<(() => readonly PluginActionItem[]) | undefined>(undefined);
  private readonly bindActionMenu: BindPluginActions = (read) => {
    this.readActions.set(read);
    return () => this.readActions.update((current) => (current === read ? undefined : current));
  };
  protected readonly actions = computed(() => this.readActions()?.() ?? []);
  protected readonly items = computed((): MenuItem[] =>
    this.actions().map(({ key, label, disabled, icon }) => ({
      id: key,
      label,
      disabled,
      icon: iconFor(icon),
    })),
  );
  protected readonly contributionInputs = computed(() => ({
    kind: "message",
    presented: this.presented(),
    sessionKey: this.sessionKey(),
    agentId: this.agentId(),
    messageId: this.messageId(),
    bindActionMenu: this.bindActionMenu,
  }));

  protected run(key: string): void {
    this.actions()
      .find((action) => action.key === key)
      ?.run();
  }
}
