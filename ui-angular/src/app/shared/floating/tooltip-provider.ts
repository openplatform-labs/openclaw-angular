import { DestroyRef, Directive, ElementRef, inject } from "@angular/core";
import { TooltipOwner } from "@ui/components/tooltip-owner.ts";
import { listen } from "@ui/lib/reactive/listener.ts";

const SKIP_DELAY_MS = 300;
const MODIFIERS = new Set(["Alt", "Control", "Meta", "Shift"]);

/**
 * Belongs around the whole app. After one tooltip the next ones open without a delay, and focus
 * opens a tooltip only when it came from the keyboard. TooltipOwner of ui/src finds this element by
 * its name and uses the members below on it.
 */
@Directive({
  selector: "openclaw-tooltip-provider",
  host: { "[style.display]": "'contents'" },
})
export class TooltipProvider {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let input: "keyboard" | "pointer" = "keyboard";
    let timer: ReturnType<typeof setTimeout> | undefined;
    const policy = Object.assign(element, {
      delayed: true,
      focusOpensTooltip: () => input === "keyboard",
      openTooltip: () => {
        clearTimeout(timer);
        policy.delayed = false;
      },
      closeTooltip: () => {
        clearTimeout(timer);
        timer = setTimeout(() => (policy.delayed = true), SKIP_DELAY_MS);
      },
    });
    const stops = [
      listen(
        document,
        "keydown",
        (event) => {
          if (!MODIFIERS.has(event.key)) {
            input = "keyboard";
          }
        },
        true,
      ),
      listen(document, "pointerdown", () => (input = "pointer"), true),
    ];
    inject(DestroyRef).onDestroy(() => {
      stops.forEach((stop) => stop());
      TooltipOwner.closeForProvider(policy);
      clearTimeout(timer);
    });
  }
}
