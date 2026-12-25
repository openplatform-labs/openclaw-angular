import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  type ElementRef,
  input,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { Button } from "../../../shared/ui/button";
import { iconFor } from "../../../shared/ui/icons";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { ChatPickerOverlay } from "../picker/chat-picker-overlay";
import { createModelPicker } from "./model-picker";
import { resolveModelPickerTrigger } from "./model-picker-trigger";
import type { ModelPickerOptions } from "./model-picker-types";

const panel = lazyComponent(() =>
  import("./chat-model-picker-panel").then((module) => module.ChatModelPickerPanel),
);

/** The button of the model picker, its overlay and the search. The list loads on opening. */
@Component({
  selector: "app-chat-model-details",
  imports: [Button, ChatImportBoundary, IconDirective, ProviderIcon, TranslatePipe],
  templateUrl: "./chat-model-picker.html",
  styleUrls: [
    "../../../shared/floating/styles/overlay.css",
    "../picker/styles/picker.css",
    "../picker/styles/toolbar.css",
    "./styles/model-trigger.css",
    "./styles/model-menu.css",
    "./styles/model-status.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatModelDetails {
  readonly options = input.required<ModelPickerOptions>();

  private readonly details = viewChild.required<ElementRef<HTMLDetailsElement>>("details");
  private readonly trigger = viewChild.required<ElementRef<HTMLElement>>("trigger");
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>("surface");
  private readonly field = viewChild<ElementRef<HTMLInputElement>>("field");
  /** The scroll container, which the panel reports. */
  private readonly viewport = signal<HTMLDivElement | undefined>(undefined);

  protected readonly picker = createModelPicker(this.options, {
    trigger: () => this.trigger().nativeElement,
    surface: () => this.surface().nativeElement,
    viewport: this.viewport,
  });
  protected readonly overlay = new ChatPickerOverlay({
    details: () => this.details().nativeElement,
    trigger: () => this.trigger().nativeElement,
    surface: () => this.surface().nativeElement,
    placement: "top",
    opening: () => {
      this.picker.setOpen(true);
      return untracked(this.picker.open);
    },
    opened: (open) => this.picker.setOpen(open),
    escape: (event) => this.picker.clearSearchOnEscape(event),
  });

  protected readonly panel = panel;
  protected readonly panelInputs = computed(() => ({
    picker: this.picker,
    options: this.options(),
    viewport: this.viewport,
  }));
  protected readonly icons = {
    chevron: iconFor("chevronUp"),
    search: iconFor("search"),
  };

  constructor() {
    effect((onCleanup) => {
      const field = this.field()?.nativeElement;
      if (field) {
        onCleanup(this.picker.search.register(field));
      }
    });
    // A choice, and the owner of the picker, close and open it too.
    afterRenderEffect(() => {
      const open = this.picker.open();
      untracked(() => {
        if (open === this.overlay.isOpen()) {
          return;
        }
        if (open) {
          this.overlay.open();
        } else {
          this.overlay.close("none");
        }
      });
    });
  }
}

/**
 * The model of a chat: its button, and a panel with the models of all providers, favorites, other
 * agents and accounts. A plain button that opens the model settings while there is no model.
 *
 *     <app-chat-model-picker [options]="controls().model" />
 *
 * Port of ui/src/pages/chat/components/chat-model-picker.tsx.
 */
@Component({
  selector: "app-chat-model-picker",
  imports: [ChatModelDetails],
  template: `
    @if (setup(); as setup) {
      <button
        type="button"
        class="chat-controls__inline-select-trigger chat-controls__model-trigger"
        data-chat-model-setup="true"
        [disabled]="setup.disabled"
        [attr.aria-description]="setup.ariaDescription"
        (click)="options().onModelSetup?.()"
      >
        <span class="chat-controls__inline-select-label">{{ setup.label }}</span>
      </button>
    } @else {
      <app-chat-model-details [options]="options()" />
    }
  `,
  styleUrls: ["../picker/styles/picker.css", "./styles/model-trigger.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatModelPicker {
  readonly options = input.required<ModelPickerOptions>();

  protected readonly setup = computed(() => {
    const trigger = resolveModelPickerTrigger(this.options());
    return trigger.kind === "setup" ? trigger : null;
  });
}
