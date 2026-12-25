import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { IconName } from "@ui/components/icon-data.ts";
import type { MenuEntry } from "../../../shared/floating/menu-types";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { Kbd, type KeyboardShortcutCombo } from "../../../shared/ui/kbd";

export type HeaderMenuSessionAction = {
  id: string;
  label: string;
  icon: IconName;
  description?: string;
  variant?: "danger";
  disabled?: boolean;
  onActivate: () => void | Promise<void>;
};

export type HeaderMenuQuickAction =
  | (HeaderMenuSessionAction & { kind?: "action"; active?: boolean })
  | { kind: "status"; id: string; label: string; icon: IconName; description?: string };

export type ChatQuickAction = HeaderMenuQuickAction & {
  className?: string;
  shortcut?: KeyboardShortcutCombo;
};

/** The name of an action with its explanation below. */
@Component({
  selector: "app-chat-quick-action-text",
  template: `{{ label() }}
    @if (description(); as description) {
      <span class="session-menu__description">{{ description }}</span>
    }`,
  host: { class: "session-menu__text" },
  styles: `
    :host {
      min-width: 0;
    }

    .session-menu__description {
      display: block;
      margin-top: 1px;
      color: var(--muted);
      font-size: calc(11px * var(--control-ui-text-scale));
      white-space: normal;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatQuickActionText {
  readonly label = input.required<string>();
  readonly description = input<string>();
}

/** A fact among the actions of a menu. */
@Component({
  selector: "app-chat-quick-action-status",
  imports: [ChatQuickActionText, IconDirective],
  template: `
    <span class="session-menu__check" aria-hidden="true"><svg [appIcon]="iconData()"></svg></span>
    <app-chat-quick-action-text [label]="label()" [description]="description()" />
  `,
  host: {
    class: "session-menu__status",
    role: "note",
    "[attr.data-menu-status]": "status()",
  },
  styles: `
    :host {
      display: flex;
      align-items: baseline;
      gap: 8px;
      max-width: min(300px, calc(100vw - 48px));
      padding: 8px;
      color: var(--text);
      font-size: calc(13px * var(--control-ui-text-scale));
    }

    .session-menu__check {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
      width: 15px;
      height: 15px;
      color: var(--accent);
    }

    svg {
      width: 15px;
      height: 15px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatQuickActionStatus {
  readonly status = input.required<string>();
  readonly label = input.required<string>();
  readonly icon = input.required<IconName>();
  readonly description = input<string>();
  protected readonly iconData = computed(() => iconFor(this.icon()));
}

@Component({
  selector: "app-chat-quick-action-shortcut",
  imports: [Kbd],
  template: `<kbd class="side-panel-type-option__shortcut" [appKbd]="combo()"></kbd>`,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatQuickActionShortcut {
  readonly combo = input.required<KeyboardShortcutCombo>();
}

/**
 * The rows of a menu for these actions. In a menu about the layout (`layout`) the rows show their
 * shortcuts and not the colour of danger. Whoever owns the menu runs `onActivate` of the action
 * whose id, after `prefix`, was chosen. Source: useChatQuickActionEntries.
 */
export function chatQuickActionEntries(
  actions: readonly ChatQuickAction[],
  layout = false,
  prefix = "",
): readonly MenuEntry[] {
  return actions.map((action): MenuEntry => {
    const id = `${prefix}${action.id}`;
    const { label, description, shortcut } = action;
    if (action.kind === "status") {
      return {
        kind: "content",
        id,
        content: {
          component: ChatQuickActionStatus,
          inputs: { status: action.id, label, icon: action.icon, description },
        },
      };
    }
    return {
      id,
      label,
      class: ["session-menu__item", layout && action.className].filter(Boolean).join(" "),
      type: action.active === undefined ? undefined : "checkbox",
      checked: action.active,
      disabled: action.disabled,
      variant: layout ? undefined : action.variant,
      icon: iconFor(action.icon),
      content: { component: ChatQuickActionText, inputs: { label, description } },
      details:
        layout && shortcut
          ? { component: ChatQuickActionShortcut, inputs: { combo: shortcut } }
          : undefined,
    };
  });
}
