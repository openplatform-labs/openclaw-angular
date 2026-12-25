import {
  afterRenderEffect,
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { containsComposed, registryFor } from "@ui/components/overlay-registry.ts";
import { isAndroidBrowserPlatform } from "@ui/lib/browser-platform.ts";
import {
  composerInputElement,
  focusComposerInput,
  preserveComposerActionTarget,
} from "@ui/lib/composer-input.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { adjustTextareaHeight } from "@ui/pages/chat/components/chat-composer-dom.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import { createMediaQuery } from "../../../../shared/content/platform";
import type { ComposerEditor } from "../../editor";

/** Where the composer rests as one line until its text gets the focus. */
export const PHONE_COMPOSER_QUERY =
  "(max-width: 640px), (max-width: 932px) and (max-height: 500px) and (orientation: landscape)";

const EDITABLE =
  'textarea:not(:disabled):not([readonly]), input:not(:disabled):not([readonly]):is(:not([type]), [type="text"], [type="search"], [type="email"], [type="url"], [type="tel"], [type="password"], [type="number"]), [contenteditable="true"]';

export type ComposerPhoneProps = Pick<
  ChatComposerProps,
  | "mobileComposer"
  | "mobileKeyboardVisible"
  | "onComposerEditingChange"
  | "getScrollToLatestElement"
> & {
  readonly composerControls?: { readonly controls: { readonly modelPickerOpen?: boolean } };
};

export interface ComposerPhone {
  /** The text is being edited, so the composer shows all of its buttons. */
  readonly editing: Signal<boolean>;
  /** The composer is one line with a few buttons. */
  readonly resting: Signal<boolean>;
  /** A real keyboard moves the focus. */
  readonly keyboardNavigation: Signal<boolean>;
  /** Connects the elements as soon as they are drawn. */
  attach(elements: {
    readonly shell: HTMLElement;
    readonly box: Signal<HTMLElement | null>;
  }): () => void;
}

const reducedMotion = "(prefers-reduced-motion: reduce)";

/**
 * How the composer behaves on a phone: it grows when the text gets the focus and shrinks when the
 * user turns to something else. A tap on a button moves the text away under the finger, so the tap
 * is watched from its start. Call it in the injection context of the composer.
 *
 * Port of ui/src/pages/chat/components/chat-composer-mobile-interaction.tsx.
 */
export function createComposerPhone(options: {
  props: Signal<ComposerPhoneProps>;
  editor: Pick<ComposerEditor, "text"> & {
    readonly options: Pick<ComposerEditor["options"], "scopeKey" | "composer">;
  };
}): ComposerPhone {
  const { props, editor } = options;
  const { scopeKey, composer } = editor.options;
  const phoneLayout = createMediaQuery(PHONE_COMPOSER_QUERY);
  const mobile = computed(() => props().mobileComposer === true);
  const open = linkedSignal({
    source: () => ({ scope: scopeKey(), mobile: mobile() }),
    computation: () => false,
    equal: Object.is,
  });
  const keyboardNavigation = signal(false);
  const editing = computed(() => mobile() && open());
  const elements = signal<{ shell: HTMLElement; box: Signal<HTMLElement | null> } | null>(null);
  const box = () => untracked(() => elements()?.box()) ?? null;

  /** An open menu or dialog that belongs to the composer, or to `owner`, and has the target. */
  const ownedOverlay = (target: Node | null, owner: Element | null = box()): boolean => {
    const shell = untracked(elements)?.shell;
    return (
      shell !== undefined &&
      registryFor(shell.ownerDocument).stack.some((overlay) => {
        if (target && !overlay.contains(target)) {
          return false;
        }
        for (let current: typeof overlay | undefined = overlay; current; current = current.parent) {
          if (containsComposed(owner ?? undefined, current.trigger ?? null)) {
            return true;
          }
        }
        return false;
      })
    );
  };

  let previousHeight: number | undefined;
  let reveals: Animation[] = [];
  const stopReveals = () => {
    reveals.forEach((animation) => animation.cancel());
    reveals = [];
  };
  const change = (next: boolean) => {
    if (untracked(open) !== next) {
      previousHeight = box()?.getBoundingClientRect().height;
      stopReveals();
      open.set(next);
    }
  };

  const reveal = (input: HTMLElement, from: number) => {
    const to = input.getBoundingClientRect().height;
    reveals = [
      input.animate(
        [
          { height: `${from}px`, minHeight: "0px", overflow: "clip" },
          { height: `${to}px`, minHeight: "0px", overflow: "clip" },
        ],
        { duration: 180, easing: "cubic-bezier(0.32, 0.72, 0, 1)" },
      ),
    ];
    const hint = input.querySelector(".agent-chat__composer-placeholder");
    if (hint) {
      reveals.push(
        hint.animate([{ opacity: 0 }, { opacity: 1 }], {
          delay: 180,
          duration: 80,
          fill: "backwards",
          easing: "ease-out",
        }),
      );
    }
  };

  let wasEditing: boolean | undefined;
  afterRenderEffect({
    mixedReadWrite: () => {
      const next = editing();
      if (!elements()) {
        return;
      }
      untracked(() => {
        const previous = wasEditing;
        wasEditing = next;
        if (previous === next) {
          return;
        }
        const { mobileKeyboardVisible, onComposerEditingChange } = props();
        onComposerEditingChange?.(next);
        const { textarea } = composer.element;
        if (textarea && (mobile() || previous === true)) {
          adjustTextareaHeight(textarea);
        }
        const from = previousHeight;
        previousHeight = undefined;
        const input = box();
        if (
          from !== undefined &&
          mobile() &&
          !mobileKeyboardVisible &&
          !keyboardNavigation() &&
          input?.isConnected &&
          !input.ownerDocument.defaultView?.matchMedia(reducedMotion).matches
        ) {
          reveal(input, from);
        }
      });
    },
  });

  const keyboardVisible = computed(() => props().mobileKeyboardVisible);
  let wasKeyboardVisible: boolean | undefined;
  effect(() => {
    const visible = keyboardVisible();
    untracked(() => {
      if (wasKeyboardVisible === true && visible === false && !ownedOverlay(null)) {
        change(false);
      }
      wasKeyboardVisible = visible;
    });
  });

  const observe = (shell: HTMLElement): (() => void) => {
    const document = shell.ownerDocument;
    const isMobile = () => untracked(mobile);
    const textarea = () => composer.element.textarea;
    const insideEditor = (target: Node | null) =>
      containsComposed(box() ?? undefined, target) || ownedOverlay(target);
    const insideComposer = (target: Node | null) =>
      containsComposed(shell, target) ||
      containsComposed(untracked(props).getScrollToLatestElement?.() ?? undefined, target) ||
      ownedOverlay(target, shell);
    const editable = (target: Node | null) => target instanceof Element && target.matches(EDITABLE);
    const isText = (target: EventTarget | undefined) => {
      const field = textarea();
      return Boolean(
        field && target instanceof Node && composerInputElement(field).contains(target),
      );
    };

    let origin: EventTarget | undefined;
    const startedInComposer = () => origin instanceof Node && insideComposer(origin);
    /** The composer grew under the finger, so the tap ends on something else than the text. */
    const missedText = (event: MouseEvent) =>
      isMobile() && isText(origin) && !isText(event.composedPath()[0]) && event.detail > 0;

    let active = true;
    const capture = <K extends keyof DocumentEventMap>(
      type: K,
      handler: (event: DocumentEventMap[K]) => void,
    ) => listen(document, type, handler, true);
    const stops = [
      capture("pointerdown", (event) => {
        const field = textarea();
        const target = event.composedPath()[0];
        if (!isMobile() || (target === field && field?.hidden)) {
          return;
        }
        origin = target;
        keyboardNavigation.set(false);
        if (event.button === 0 && isText(target) && field && !field.disabled && !field.readOnly) {
          focusComposerInput(field, { preventScroll: true });
          change(true);
        }
        if (target instanceof Node) {
          if (!insideComposer(target)) {
            change(false);
          } else if (event.pointerType === "touch" && isAndroidBrowserPlatform()) {
            preserveComposerActionTarget(event);
          }
        }
      }),
      capture("mousedown", (event) => {
        if (missedText(event)) {
          event.preventDefault();
        }
      }),
      capture("click", (event) => {
        if (missedText(event)) {
          event.preventDefault();
          event.stopPropagation();
        }
        origin = undefined;
      }),
      capture("pointercancel", () => {
        origin = undefined;
      }),
      capture("focusin", (event) => {
        const target = event.composedPath()[0];
        if (!isMobile() || !(target instanceof Node)) {
          return;
        }
        keyboardNavigation.set(origin === undefined);
        if (insideEditor(target)) {
          if (editable(target)) {
            change(true);
          }
        } else if (!insideComposer(target) && !startedInComposer()) {
          change(false);
        }
      }),
      capture("focusout", (event) => {
        const next = event.relatedTarget;
        if (
          !next ||
          next === document.body ||
          next === document.documentElement ||
          (next instanceof Node && insideComposer(next))
        ) {
          return;
        }
        queueMicrotask(() => {
          if (
            active &&
            isMobile() &&
            !insideComposer(document.activeElement) &&
            !ownedOverlay(null) &&
            !startedInComposer()
          ) {
            change(false);
          }
        });
      }),
    ];
    const { activeElement } = document;
    if (isMobile() && insideEditor(activeElement) && editable(activeElement)) {
      change(true);
      previousHeight = undefined;
    }
    return () => {
      active = false;
      stops.forEach((stop) => stop());
    };
  };

  let detach: (() => void) | undefined;
  const release = () => {
    if (detach) {
      detach();
      detach = undefined;
      stopReveals();
      wasEditing = undefined;
      untracked(props).onComposerEditingChange?.(false);
    }
  };
  inject(DestroyRef).onDestroy(release);

  return {
    editing,
    resting: computed(
      () =>
        mobile() &&
        phoneLayout() &&
        !open() &&
        !props().composerControls?.controls.modelPickerOpen &&
        !editor.text.shown().trim(),
    ),
    keyboardNavigation: keyboardNavigation.asReadonly(),
    attach(next) {
      release();
      elements.set(next);
      detach = observe(next.shell);
      return () => {
        if (untracked(elements) === next) {
          release();
          elements.set(null);
        }
      };
    },
  };
}
