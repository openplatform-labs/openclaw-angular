import { DOCUMENT, inject } from "@angular/core";
import { registerModelControlsEnglish } from "@ui/i18n/locales/en-model-controls.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { OverlayController } from "../../../shared/floating/overlay-controller";
import { COMPACT_PICKER_QUERY } from "../model/picker-dismissal";

registerEnglishCatalog(registerModelControlsEnglish);

export interface ChatPickerOverlayView {
  readonly details: () => HTMLDetailsElement;
  readonly trigger: () => HTMLElement;
  readonly surface: () => HTMLElement;
  /** Above the trigger. Inside `[data-picker-below]` the picker opens below it. */
  readonly placement?: "top" | "top-end";
  /** Before the panel is rendered for an opening. `false` refuses it. */
  opening?(): boolean | void;
  opened?(open: boolean): void;
  /** True when Escape did something else than close the picker. */
  escape?(event: KeyboardEvent): boolean;
}

let pickers = 0;

/**
 * A `<details>` whose panel is an overlay above the composer. The details element stays the owner
 * of the state for native toggles (find in page, scripts, shortcuts), and follows the overlay when
 * the request is refused.
 *
 *     <details #details (click)="overlay.activate($event)" (toggle)="overlay.toggled()">
 *       <summary #trigger [id]="overlay.triggerId" [attr.aria-controls]="overlay.id"></summary>
 *       <div #surface [id]="overlay.id" popover="manual" class="oc-overlay chat-picker-overlay">
 *         @if (overlay.mounted()) { … }
 *
 * Port of createChatPickerOverlay in ui/src/pages/chat/components/chat-picker-overlay.ts. Create
 * it in an injection context of the component that renders the elements. They have to stay as long
 * as that component, so a picker that can disappear is a component of its own.
 */
export class ChatPickerOverlay {
  readonly id = `chat-picker-${(pickers += 1)}`;
  readonly triggerId = `${this.id}-trigger`;
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly controller = new OverlayController({
    id: () => this.id,
    surface: () => this.view.surface(),
    placement: () => (this.compact() ? "top-end" : this.placement()),
    disabled: () => false,
    transient: () => true,
    options: () => ({
      exclusiveGroup: "menu",
      interactionElements: () => [this.view.details()],
      onEscape: (event) => this.view.escape?.(event) ?? false,
    }),
    beforeShow: (event) => {
      if (this.view.opening?.() === false) {
        event.preventDefault();
      }
    },
    opened: (open) => {
      this.view.details().open = open;
      this.view.opened?.(open);
    },
  });
  readonly isOpen = this.controller.isOpen.asReadonly();
  /** Whether the content of the panel is rendered. */
  readonly mounted = this.controller.mounted.asReadonly();

  constructor(private readonly view: ChatPickerOverlayView) {}

  /** A click inside the details element. Only the one on its trigger counts. */
  activate(event: Event): void {
    const trigger = this.view.trigger();
    if (event.defaultPrevented || !event.composedPath().includes(trigger)) {
      return;
    }
    // The details element must not toggle by itself.
    event.preventDefault();
    if (trigger.getAttribute("aria-disabled") === "true") {
      return;
    }
    if (this.isOpen()) {
      this.close(this.controller.overlay.containsFocus() ? "return" : "none");
    } else {
      this.open();
    }
  }

  /** The `toggle` event of the details element, also after a change of `open` by a script. */
  toggled(): void {
    const { open } = this.view.details();
    if (open === this.isOpen()) {
      return;
    }
    if (open) {
      this.open();
    } else {
      this.close("none");
    }
  }

  open(): boolean {
    const details = this.view.details();
    const trigger = this.view.trigger();
    // A popover inside closed details has no box, so they open first.
    details.open = true;
    const accepted = this.controller.openFrom(trigger, {
      positionAnchor: this.compact()
        ? (details.closest<HTMLElement>(".agent-chat__input") ?? trigger)
        : trigger,
      focus: "none",
    });
    details.open = this.isOpen();
    if (!details.open) {
      this.view.opened?.(false);
    }
    return accepted;
  }

  close(focus: "return" | "none" = "none"): boolean {
    const accepted = this.controller.close(focus);
    this.view.details().open = this.isOpen();
    return accepted;
  }

  private compact(): boolean {
    return this.window?.matchMedia?.(COMPACT_PICKER_QUERY).matches ?? false;
  }

  private placement() {
    const { placement = "top-end" } = this.view;
    if (!this.view.details().closest("[data-picker-below]")) {
      return placement;
    }
    return placement === "top" ? "bottom" : "bottom-end";
  }
}
