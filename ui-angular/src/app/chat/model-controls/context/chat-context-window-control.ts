import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuItem } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { iconFor } from "../../../shared/ui/icons";
import { resolveContextWindowControl, type ContextWindowOptions } from "./context-window";

/**
 * How much context a model gets, where it offers more than one size.
 *
 * Port of ui/src/pages/chat/components/chat-context-window-control.tsx.
 */
@Component({
  selector: "app-chat-context-window-control",
  imports: [IconDirective, Menu, MenuTrigger],
  template: `
    @if (control(); as control) {
      <button
        type="button"
        class="chat-controls__context-trigger"
        [appMenuTrigger]="menu"
        [attr.aria-label]="control.label"
        [disabled]="control.disabled"
      >
        {{ control.text }}<svg [appIcon]="chevron"></svg>
      </button>
      <app-menu
        #menu
        placement="bottom-end"
        panelClass="chat-controls__settings-popover chat-controls__context-options"
        [label]="control.label"
        [items]="items"
        [disabled]="control.disabled"
        (itemSelect)="control.select($event.detail.id)"
      />
    }
  `,
  styleUrls: ["../model/styles/settings-popover.css", "../model/styles/context-window.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "chat-controls__context-menu" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatContextWindowControl {
  readonly contextWindow = input.required<ContextWindowOptions>();
  readonly sessionKey = input.required<string>();

  protected readonly control = computed(() =>
    resolveContextWindowControl(this.contextWindow(), this.sessionKey()),
  );
  protected readonly items = computed((): readonly MenuItem[] => {
    const control = this.control();
    return (control?.options ?? []).map(({ id, label, selected }) => ({
      id,
      label,
      type: "radio",
      checked: selected,
      disabled: control?.disabled,
    }));
  });
  protected readonly chevron = iconFor("chevronDown");
}
