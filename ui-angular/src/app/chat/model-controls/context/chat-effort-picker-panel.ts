import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  signal,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { MenuHeading } from "../../../shared/floating/menu-heading";
import { iconFor } from "../../../shared/ui/icons";
import { Switch } from "../../../shared/ui/switch";
import { createEffortMotion, type EffortStep } from "./effort-motion";
import { createEffortPanel, type EffortPickerOptions } from "./effort-picker";

const SPEED_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];

/**
 * The open panel of the effort picker. It exists once for each opening, so a level that was only
 * looked at does not come back.
 *
 * Port of ui/src/pages/chat/components/chat-effort-picker-panel.tsx and
 * chat-access-program-control.tsx.
 */
@Component({
  selector: "app-chat-effort-picker-panel",
  imports: [IconDirective, MenuHeading, Switch, TranslatePipe],
  templateUrl: "./chat-effort-picker-panel.html",
  styleUrls: [
    "../picker/styles/picker-option.css",
    "./styles/effort-panel.css",
    "./styles/effort-slider.css",
    "./styles/speed.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "chat-controls__inline-select-menu chat-controls__effort-menu",
    "[attr.aria-label]": "view().label",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatEffortPickerPanel {
  readonly options = input.required<EffortPickerOptions>();

  private readonly panel = createEffortPanel(this.options);
  protected readonly view = this.panel.view;

  private readonly range = viewChild<ElementRef<HTMLInputElement>>("range");
  private readonly value = viewChild<ElementRef<HTMLElement>>("value");
  private readonly sweep = viewChild<ElementRef<HTMLElement>>("sweep");
  private readonly glow = viewChild<ElementRef<HTMLElement>>("glow");
  private readonly speedButtons = viewChildren<ElementRef<HTMLButtonElement>>("speed");
  private readonly motion = createEffortMotion({
    value: () => this.value()?.nativeElement,
    sweep: () => this.sweep()?.nativeElement,
    glow: () => this.glow()?.nativeElement,
  });
  private dragging = false;
  private pointerCommitted = false;

  protected readonly fill = computed(() => {
    const { effort } = this.view();
    return effort && effort.stops.length > 1 ? effort.position / (effort.stops.length - 1) : 0;
  });
  protected readonly stopValues = computed(() =>
    this.view()
      .effort?.stops.map((stop) => stop.value || "default")
      .join(","),
  );
  /** The selected speed, or the first one that can be selected. */
  protected readonly focusableSpeed = computed(() => {
    const enabled = this.view().speeds.filter((speed) => !speed.disabled);
    return (enabled.find((speed) => speed.selected) ?? enabled[0])?.value;
  });
  private readonly requestedAccess = signal(false);
  protected readonly accessChecked = computed(() => {
    const { access } = this.view();
    return access?.saving ? this.requestedAccess() : access?.checked === true;
  });
  protected readonly toggleAccess = (checked: boolean) => {
    if (this.panel.toggleAccess(checked)) {
      this.requestedAccess.set(checked);
    }
    // The switch follows accessChecked, which goes back when the change fails.
    return false;
  };
  protected readonly icons = {
    fast: iconFor("zap"),
    ultrafast: iconFor("zapDouble"),
    check: iconFor("check"),
  };

  protected pointerDown(): void {
    this.dragging = false;
    this.pointerCommitted = false;
  }

  protected pointerMove(event: PointerEvent): void {
    if (event.buttons) {
      this.dragging = true;
      this.motion.stopValue();
    }
  }

  protected preview(input: HTMLInputElement): void {
    const position = Number(input.value);
    const from = this.step();
    this.panel.preview(position);
    this.motion.change(from, this.step(position), this.dragging);
  }

  protected commit(input: HTMLInputElement): void {
    this.pointerCommitted = true;
    const position = Math.round(Number(input.value));
    const from = this.step();
    this.panel.commit(position);
    input.value = String(position);
    this.motion.change(from, this.step(position), this.dragging);
  }

  /** The level shown for a level that the model does not have is chosen by a click on it. */
  protected click(input: HTMLInputElement): void {
    const { effort } = this.view();
    if (effort?.unanchored && !this.pointerCommitted && Number(input.value) === effort.position) {
      this.commit(input);
    }
  }

  protected keydown(event: KeyboardEvent, input: HTMLInputElement): void {
    this.dragging = false;
    const from = this.step();
    this.panel.keydown(event, getComputedStyle(input).direction === "rtl");
    const position = this.view().effort?.position;
    if (event.defaultPrevented && position !== undefined) {
      input.value = String(position);
      this.motion.change(from, this.step(position), false);
    }
  }

  protected cancel(input: HTMLInputElement, stop = false): void {
    if (stop) {
      this.motion.cancel();
    }
    const from = this.step();
    this.panel.cancelPreview();
    const effort = this.view().effort;
    if (from.ultra && !this.step().ultra) {
      this.motion.fadeUltra();
    }
    input.value = String(effort?.position ?? 0);
  }

  protected chooseOnly(event: Event): void {
    event.stopPropagation();
    this.panel.commit(0);
  }

  protected selectSpeed(event: Event, value: Parameters<typeof this.panel.selectSpeed>[0]): void {
    event.stopPropagation();
    this.panel.selectSpeed(value);
  }

  /** The arrow keys move to the next speed and choose it, as in a radio group. */
  protected moveSpeed(event: KeyboardEvent): void {
    const buttons = this.speedButtons()
      .map((button) => button.nativeElement)
      .filter((button) => !button.disabled);
    if (!SPEED_KEYS.includes(event.key) || buttons.length === 0) {
      return;
    }
    const current = buttons.findIndex((button) => button === document.activeElement);
    const step = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? buttons.length - 1
          : (current + step + buttons.length) % buttons.length;
    event.preventDefault();
    buttons[next]?.focus();
    buttons[next]?.click();
  }

  private step(position?: number): EffortStep {
    const { effort } = this.view();
    const index = position === undefined ? (effort?.index ?? 0) : Math.round(position);
    return { index, ultra: effort?.stops[index]?.value === "ultra" };
  }
}
