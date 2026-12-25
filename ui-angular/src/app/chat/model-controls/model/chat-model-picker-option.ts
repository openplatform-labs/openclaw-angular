import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { providerDisplayLabel } from "@ui/components/provider-icon-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { iconFor } from "../../../shared/ui/icons";
import { ChatContextWindowControl } from "../context/chat-context-window-control";
import type { ModelPicker } from "./model-picker";
import type { ModelRow } from "./model-picker-rows";
import { PickerRowDirective } from "./picker-row.directive";

/** These keys belong to the picker, also on a button inside a row. */
const PICKER_KEYS = ["Escape", "Tab", "/"];

/**
 * A model with its star and, for the model in use, the size of its context.
 *
 * Port of ChatModelPickerOption in ui/src/pages/chat/components/chat-model-picker-options.tsx.
 */
@Component({
  selector: "app-chat-model-picker-option",
  imports: [
    ChatContextWindowControl,
    IconDirective,
    PickerRowDirective,
    ProviderIcon,
    Tooltip,
    TranslatePipe,
  ],
  templateUrl: "./chat-model-picker-option.html",
  styleUrls: ["./styles/model-row.css", "./styles/model-favorite.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "chat-controls__model-option-wrap",
    "[class.chat-controls__model-option-wrap--context]": "row().contextWindow !== undefined",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatModelPickerOption {
  readonly row = input.required<ModelRow>();
  readonly picker = input.required<ModelPicker>();
  readonly sessionKey = input.required<string>();

  protected readonly tooltip = computed(() => {
    const { label, detail } = this.row();
    return {
      text: [label, detail].filter(Boolean).join(". "),
      options: { delay: 800, describe: Boolean(detail) },
    };
  });
  protected readonly providerLabel = computed(() => {
    const { provider, presentation } = this.row().entry;
    return providerDisplayLabel(provider, presentation).toLocaleLowerCase();
  });
  /** The star that was just set. */
  protected readonly popped = signal(false);
  protected readonly icons = {
    check: iconFor("check"),
    chevron: iconFor("chevronDown"),
    info: iconFor("info"),
    star: iconFor("star"),
  };
  private pressedButton = false;

  protected pointerDown(event: PointerEvent): void {
    this.pressedButton = event.target instanceof Element && event.target.closest("button") !== null;
  }

  protected dragStart(event: DragEvent): void {
    if (this.pressedButton) {
      event.preventDefault();
    } else {
      this.row().reorder?.onDragStart(event);
    }
  }

  protected favoriteKeydown(event: KeyboardEvent): void {
    if (!PICKER_KEYS.includes(event.key)) {
      event.stopPropagation();
    }
  }

  protected toggleFavorite(event: Event): void {
    const { favorite } = this.row();
    this.popped.set(!favorite?.selected);
    favorite?.toggle(event);
  }
}
