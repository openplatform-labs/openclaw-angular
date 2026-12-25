import { DestroyRef, inject, untracked } from "@angular/core";
import { animateDetailsSection } from "@ui/components/details-section-motion.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { createLayoutMeasurement } from "../../../shell/sidebar/sessions/layout-measurement";

/** Lets a new part of the details grow into its place. Returns the function that ends it. */
export function animateDetailsDesktopEntrance(shell: HTMLElement): () => void {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const { height } = shell.getBoundingClientRect();
  shell.style.overflow = "clip";
  const animation = shell.animate(
    reduced.matches
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [
          { height: "0px", opacity: 0 },
          { height: `${height}px`, opacity: 1 },
        ],
    {
      duration: reduced.matches ? 100 : 200,
      easing: getComputedStyle(shell).getPropertyValue("--ease-out").trim() || "ease-out",
    },
  );
  const finish = () => {
    animation.cancel();
    shell.style.overflow = "";
  };
  animation.onfinish = finish;
  const stopMotion = listen(reduced, "change", finish);
  const stopFocus = listen(shell, "focusin", finish);
  return () => {
    finish();
    stopMotion();
    stopFocus();
  };
}

export type DetailsRevealState = {
  readonly expanded: boolean;
  readonly presented: boolean;
  /** The content may change its height while it is open, and the section follows gently. */
  readonly animateContentResize: boolean;
};

export type DetailsReveal = {
  /** Before the change that a click makes: the keyboard opens and closes at once. */
  prepareClick(event: MouseEvent): void;
  finishOnFocus(): void;
};

/**
 * Opens and closes a section of the desktop details with a change of height. The `open` of the
 * `<details>` and the styles of the body belong to it.
 */
export function createDetailsDesktopReveal(
  read: () => DetailsRevealState,
  elements: {
    readonly disclosure: () => HTMLDetailsElement;
    readonly body: () => HTMLElement;
    readonly content: () => HTMLElement;
  },
  onMotionChange?: (active: boolean) => void,
): DetailsReveal {
  let animation: Animation | undefined;
  let keyboard = false;
  let destination: number | undefined;
  let presentation: DetailsRevealState | undefined;

  const show = (body: HTMLElement, expanded: boolean) => {
    body.style.opacity = expanded ? "1" : "0";
    body.style.marginTop = expanded ? "2px" : "0px";
  };
  const finish = () => {
    const body = elements.body();
    animation?.cancel();
    animation = undefined;
    onMotionChange?.(false);
    elements.disclosure().open = presentation?.expanded ?? false;
    const retainHeight =
      presentation?.expanded &&
      presentation.presented &&
      (presentation.animateContentResize || destination === 0);
    const height = retainHeight ? destination : undefined;
    body.style.height = height === undefined ? "" : `${height}px`;
    body.style.overflow = retainHeight ? "hidden" : "";
    show(body, presentation?.expanded ?? false);
  };

  createLayoutMeasurement(
    read,
    (current) => {
      const disclosure = elements.disclosure();
      const body = elements.body();
      const content = elements.content();
      const previous = presentation;
      presentation = current;
      const { expanded, presented } = current;
      const resizingContent =
        expanded &&
        presented &&
        (current.animateContentResize || destination === 0 || animation !== undefined);
      if (!previous || presented !== previous.presented || !presented || keyboard) {
        keyboard = false;
        if (resizingContent) {
          disclosure.open = true;
          destination = content.getBoundingClientRect().height;
        } else {
          destination = undefined;
        }
        return finish;
      }
      if (expanded === previous.expanded && !resizingContent) {
        return undefined;
      }
      const from = disclosure.open
        ? !animation && expanded === previous.expanded
          ? (destination ?? body.getBoundingClientRect().height)
          : body.getBoundingClientRect().height
        : 0;
      const style = getComputedStyle(body);
      const fromOpacity = disclosure.open ? style.opacity : "0";
      const fromMargin = disclosure.open ? style.marginTop : "0px";
      if (expanded) {
        disclosure.open = true;
      }
      const to = expanded ? content.getBoundingClientRect().height : 0;
      if (expanded === previous.expanded && to === destination) {
        return undefined;
      }
      destination = to;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (resizingContent && expanded === previous.expanded && reduced) {
        return finish;
      }
      return () => {
        animation?.cancel();
        disclosure.open = true;
        body.style.height = `${to}px`;
        body.style.overflow = "hidden";
        show(body, expanded);
        onMotionChange?.(true);
        const reveal = animateDetailsSection(body, {
          from: { height: from, opacity: fromOpacity, marginTop: fromMargin },
          height: to,
          expanded,
          reduced,
        });
        animation = reveal;
        reveal.onfinish = () => {
          if (animation === reveal) {
            finish();
          }
        };
      };
    },
    { targets: () => [untracked(elements.content)], sync: true },
  );
  inject(DestroyRef).onDestroy(() => animation?.cancel());

  return {
    prepareClick: (event) => {
      keyboard = event.detail === 0;
    },
    finishOnFocus: () => {
      if (!presentation?.animateContentResize) {
        return;
      }
      if (presentation.expanded && presentation.presented) {
        destination = elements.content().getBoundingClientRect().height;
      }
      finish();
    },
  };
}
