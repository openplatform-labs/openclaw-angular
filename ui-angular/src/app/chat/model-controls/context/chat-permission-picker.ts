import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type TemplateRef,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { PermissionControl } from "../../../pages/chat/session-features";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import {
  Menu,
  type MenuEntry,
  type MenuItem,
  type MenuItemContext,
} from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { iconFor } from "../../../shared/ui/icons";
import { Spinner } from "../../../shared/ui/spinner";
import { createPermissionPicker, type PermissionOption } from "./permission-picker";

/**
 * What the agent may do without asking, as a menu. A choice stays marked as busy in the open menu
 * until the Gateway has taken or refused it.
 *
 *     @if (composer.permission(); as control) {
 *       <app-chat-permission-picker [control]="control" />
 *     }
 *
 * Port of ui/src/pages/chat/components/chat-permission-picker{,-content}.tsx.
 */
@Component({
  selector: "app-chat-permission-picker",
  imports: [IconDirective, Menu, MenuTrigger, Spinner],
  templateUrl: "./chat-permission-picker.html",
  styleUrls: [
    "../picker/styles/picker.css",
    "../picker/styles/toolbar.css",
    "../picker/styles/picker-option.css",
    "./styles/permission-trigger.css",
    "./styles/permission-menu.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "chat-controls__inline-select chat-controls__permission-picker",
    "[style.display]": "'block'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPermissionPicker {
  readonly control = input.required<PermissionControl>();

  private readonly menu = viewChild.required<Menu>("menu");
  private readonly icon = viewChild.required<TemplateRef<MenuItemContext>>("icon");
  private readonly copy = viewChild.required<TemplateRef<MenuItemContext>>("copy");
  private readonly state = viewChild.required<TemplateRef<MenuItemContext>>("state");
  private readonly note = viewChild.required<TemplateRef<unknown>>("note");

  protected readonly picker = createPermissionPicker({
    control: this.control,
    open: () => this.menu().isOpen(),
    close: () => this.menu().close(),
  });
  protected readonly view = this.picker.view;
  protected readonly items = computed((): readonly MenuEntry[] => {
    const { heading, learnMore, options, note } = this.view();
    return [
      { kind: "heading", id: "heading", label: heading },
      {
        id: "learn-more",
        ...learnMore,
        class: "oc-menu-heading__action chat-controls__permission-learn-more learn-more-link",
      },
      ...options.map((option) => this.item(option)),
      ...(note ? [{ kind: "content", id: "note", content: this.note() } as const] : []),
    ];
  });
  protected readonly iconFor = iconFor;
  protected readonly icons = { lock: iconFor("lock"), check: iconFor("check") };

  protected option({ id }: MenuItem): PermissionOption | undefined {
    return this.view().options.find((option) => option.id === id);
  }

  /** Returns nothing: Angular cancels an event whose listener returns false, and Tab with it. */
  protected keydown(event: KeyboardEvent): void {
    this.picker.keydown(event);
  }

  protected select({ id }: MenuItem): void {
    const option = this.option({ id, label: id });
    if (option) {
      this.picker.select(option.id);
    }
  }

  private item(option: PermissionOption): MenuItem {
    return {
      id: option.id,
      label: option.label,
      type: "radio",
      checked: option.selected,
      disabled: option.disabled,
      title: option.locked ? t("chat.permissionControls.fullRequiresAdmin") : undefined,
      closeOnSelect: false,
      shortcut: option.shortcut,
      shortcutHidden: true,
      class: [
        "chat-controls__permission-option",
        option.selected && "chat-controls__permission-option--selected",
        option.full && "chat-controls__permission-option--full",
        option.pending && "chat-controls__permission-option--pending",
      ]
        .filter(Boolean)
        .join(" "),
      attributes: {
        "data-chat-permission-option": option.id,
        "data-chat-permission-shortcut": option.shortcut,
      },
      icon: this.icon(),
      content: this.copy(),
      details: this.state(),
    };
  }
}
