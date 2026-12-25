import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { MicrophonePickerProps } from "@ui/pages/chat/composer-microphone-picker.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import type { MenuEntry } from "../../../shared/floating/menu-types";
import { iconFor } from "../../../shared/ui/icons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { microphoneEntries } from "../../composer-menus/menus/plus-menu/microphone-view";
import type {
  PlusMenuEntry,
  PlusMenuItem,
} from "../../composer-menus/menus/plus-menu/plus-menu-entries";

registerEnglishCatalog(registerChatComposerEnglish);

/** Why there is no microphone, or what the choice does. */
@Component({
  selector: "app-microphone-notice",
  imports: [InlineAlert],
  template: `
    @if (warning()) {
      <app-inline-alert compact tone="warning" class="chat-talk-input-picker__alert">{{
        text()
      }}</app-inline-alert>
    } @else {
      <div class="chat-talk-input-picker__note" [attr.role]="live() ? 'status' : null">
        {{ text() }}
      </div>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MicrophoneNotice {
  readonly text = input.required<string>();
  readonly warning = input(false, { transform: flag });
  readonly live = input(false, { transform: flag });
}

/** What Talk or dictation lacks. */
@Component({
  selector: "app-microphone-capability",
  imports: [IconDirective],
  template: `
    <span class="chat-talk-input-picker__capability-copy" role="status">
      <strong>
        @if (unavailable()) {
          <svg class="chat-talk-input-picker__capability-alert" [appIcon]="icon"></svg>
        }
        <span>{{ name() }}</span>
      </strong>
      @if (reason(); as reason) {
        <span>{{ reason }}</span>
      }
    </span>
  `,
  styleUrl: "./styles/microphone-menu.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MicrophoneCapability {
  readonly name = input.required<string>();
  readonly reason = input<string>();
  readonly unavailable = input(false, { transform: flag });
  protected readonly icon = iconFor("alertTriangle");
}

@Component({
  selector: "app-microphone-configure",
  imports: [IconDirective, TranslatePipe],
  template: `
    <span class="chat-talk-input-picker__settings">
      <svg [appIcon]="icon"></svg>
      <span>{{ "chat.composer.configureCapability" | t }}</span>
    </span>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MicrophoneConfigure {
  protected readonly icon = iconFor("settings");
}

const itemEntry = (item: PlusMenuItem): MenuEntry => {
  const { id, label, icon } = item;
  if (item.choice) {
    return {
      id,
      label,
      type: "radio",
      checked: item.selected === true,
      icon: icon && iconFor(icon),
      class: "chat-talk-input-picker__item",
    };
  }
  if (item.text === undefined) {
    return { id, label, icon: icon && iconFor(icon) };
  }
  return {
    id,
    label,
    class: "chat-talk-input-picker__capability",
    disabled: item.disabled,
    // The settings open in the page, and the user comes back to this list.
    closeOnSelect: false,
    content: {
      component: MicrophoneCapability,
      inputs: { name: item.text, reason: item.note, unavailable: icon === "alertTriangle" },
    },
    details: item.detail === undefined ? undefined : { component: MicrophoneConfigure },
  };
};

const menuEntry = (entry: PlusMenuEntry): readonly MenuEntry[] => {
  switch (entry.kind) {
    case "section":
      return [{ kind: "heading", id: entry.id, label: entry.title }];
    case "divider":
      return [{ kind: "separator", id: entry.id }];
    case "message":
      // A row, as in the source: a menu closes when it has none.
      return [
        {
          id: entry.id,
          label: entry.text,
          disabled: true,
          class: "chat-talk-input-picker__notice",
          content: {
            component: MicrophoneNotice,
            inputs: {
              text: entry.text,
              warning: entry.warning === true,
              live: entry.role !== undefined,
            },
          },
        },
      ];
    case "item":
      return [itemEntry(entry)];
    default:
      return [];
  }
};

/**
 * The rows of the microphone menu. The plus menu of a phone shows the same ones, so they are made
 * there: this leaves out its way back and draws the rest as rows of a menu. Port of
 * ui/src/pages/chat/components/chat-composer-microphone-menu.tsx.
 */
export function microphoneMenuEntries(picker: MicrophonePickerProps): readonly MenuEntry[] {
  return microphoneEntries(picker).flatMap((entry) =>
    entry.kind === "group" ? entry.items.flatMap(menuEntry) : [],
  );
}

export { selectMicrophoneItem } from "../../composer-menus/menus/plus-menu/microphone-view";
