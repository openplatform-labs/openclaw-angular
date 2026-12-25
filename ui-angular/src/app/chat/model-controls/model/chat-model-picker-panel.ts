import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  type ElementRef,
  input,
  linkedSignal,
  viewChild,
  ViewEncapsulation,
  type WritableSignal,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { ScrollStateDirective } from "../../../shared/ui/scroll-state";
import {
  ChatModelAccountError,
  ChatModelAccountOption,
  ChatModelAccountSection,
} from "./chat-model-account-section";
import { ChatModelAuthState, ChatModelCatalogState } from "./chat-model-catalog-state";
import { ChatModelPickerOption } from "./chat-model-picker-option";
import { ChatModelProviderRail } from "./chat-model-provider-rail";
import { ChatModelRuntimeControl } from "./chat-model-runtime-control";
import type { ModelPicker } from "./model-picker";
import type { ModelPickerOptions } from "./model-picker-types";
import { PickerRowDirective, PickerRowPlaceDirective } from "./picker-row.directive";

/**
 * What the model picker shows below its search: the providers, the models of one of them or all
 * matches, and what there is to say about the catalog, the sign-in and the runtime.
 *
 * Port of ui/src/pages/chat/components/chat-model-picker-panel.tsx.
 */
@Component({
  selector: "app-chat-model-picker-panel",
  imports: [
    ChatModelAccountError,
    ChatModelAccountOption,
    ChatModelAccountSection,
    ChatModelAuthState,
    ChatModelCatalogState,
    ChatModelPickerOption,
    ChatModelProviderRail,
    ChatModelRuntimeControl,
    IconButton,
    IconDirective,
    PickerRowDirective,
    PickerRowPlaceDirective,
    ScrollStateDirective,
    TranslatePipe,
  ],
  templateUrl: "./chat-model-picker-panel.html",
  styleUrls: [
    "./styles/model-options.css",
    "./styles/model-row.css",
    "./styles/provider-heading.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatModelPickerPanel {
  readonly picker = input.required<ModelPicker>();
  readonly options = input.required<ModelPickerOptions>();
  /** Gets the element that scrolls the list. */
  readonly viewport = input.required<WritableSignal<HTMLDivElement | undefined>>();

  private readonly list = viewChild<ElementRef<HTMLDivElement>>("list");
  private readonly shownTab = computed(
    () =>
      this.picker()
        .rail()
        ?.tabs()
        .find((tab) => tab.selected)?.id,
  );
  /** Changes with the provider, which starts the animation of the list again. */
  protected readonly transition = linkedSignal<string | undefined, "a" | "b">({
    source: this.shownTab,
    computation: (tab, previous) =>
      previous?.value === "b" && previous.source !== undefined && tab !== undefined ? "a" : "b",
  });
  protected readonly icons = {
    chevron: iconFor("chevronDown"),
    settings: iconFor("settings"),
  };

  constructor() {
    effect((onCleanup) => {
      const viewport = this.viewport();
      viewport.set(this.list()?.nativeElement);
      onCleanup(() => viewport.set(undefined));
    });
  }
}
