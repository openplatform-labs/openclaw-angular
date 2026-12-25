import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { iconFor } from "../../../shared/ui/icons";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { ChatPickerOverlay } from "../picker/chat-picker-overlay";
import {
  resolveEffortPicker,
  type EffortPickerOptions,
  type EffortPickerView,
} from "./effort-picker";

const panel = lazyComponent(() =>
  import("./chat-effort-picker-panel").then((module) => module.ChatEffortPickerPanel),
);

/** The button of the effort picker and its overlay. It lives as long as there is a choice. */
@Component({
  selector: "app-chat-effort-details",
  imports: [ChatImportBoundary, IconDirective],
  templateUrl: "./chat-effort-picker.html",
  styleUrls: [
    "../../../shared/floating/styles/overlay.css",
    "../picker/styles/picker.css",
    "../picker/styles/toolbar.css",
    "./styles/effort-trigger.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatEffortDetails {
  readonly options = input.required<EffortPickerOptions>();
  readonly view = input.required<EffortPickerView>();

  private readonly details = viewChild.required<ElementRef<HTMLDetailsElement>>("details");
  private readonly trigger = viewChild.required<ElementRef<HTMLElement>>("trigger");
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>("surface");
  protected readonly overlay = new ChatPickerOverlay({
    details: () => this.details().nativeElement,
    trigger: () => this.trigger().nativeElement,
    surface: () => this.surface().nativeElement,
  });
  /** The level that the session has set itself. */
  protected readonly savedLevel = computed(() => {
    const { selection } = this.options().thinking;
    return selection.source === "override" ? selection.value : "";
  });
  protected readonly panel = panel;
  protected readonly panelInputs = computed(() => ({ options: this.options() }));
  protected readonly gradient = `${this.overlay.id}-gradient`;
  protected readonly gaugePath = "M3.34 17a10 10 0 1 1 17.32 0";
  protected readonly icons = {
    fast: iconFor("zap"),
    ultrafast: iconFor("zapDouble"),
    chevron: iconFor("chevronUp"),
  };
}

/**
 * The effort level of a session, with its speed and access program. Nothing for a model without
 * any of them.
 *
 *     @if (controls.showEffort()) {
 *       <app-chat-effort-picker [options]="controls.effort()" />
 *     }
 *
 * Port of ui/src/pages/chat/components/chat-effort-picker.tsx.
 */
@Component({
  selector: "app-chat-effort-picker",
  imports: [ChatEffortDetails],
  template: `
    @if (view(); as view) {
      <app-chat-effort-details [options]="options()" [view]="view" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatEffortPicker {
  readonly options = input.required<EffortPickerOptions>();
  protected readonly view = computed(() => resolveEffortPicker(this.options()));
}
