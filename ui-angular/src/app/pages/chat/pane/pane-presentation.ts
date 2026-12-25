import {
  afterNextRender,
  computed,
  DestroyRef,
  inject,
  Injector,
  signal,
  untracked,
  type Signal,
  type WritableSignal,
} from "@angular/core";
import { listen } from "@ui/lib/reactive/listener.ts";
import { PRESENTATION_CHANGED_EVENT } from "@ui/lib/presentation.ts";
import { CHAT_PANE_LIFECYCLE_CHANGED_EVENT } from "@ui/pages/chat/chat-history-events.ts";
import type { ComposerActivityLayout } from "@ui/pages/chat/components/chat-transcript-layout-owner.ts";

type RegisterElement = (element: HTMLElement) => () => void;

/** What of the pane is on screen, and the elements that its view supplies. */
export interface PanePresentation {
  readonly visuallyPresented: Signal<boolean>;
  readonly documentVisible: Signal<boolean>;
  /** The conversation itself can be seen: presented, not covered, and not behind another panel. */
  readonly conversationPresented: Signal<boolean>;
  setVisuallyPresented(value: boolean): void;
  setConversationVisible(value: boolean): void;
  /** Runs `change`, which sets `presented`, and tells the page what became of it. */
  presentedChanging(change: () => void): void;
  /** Tells the shell that a pane appeared. Call it once the pane answers. */
  announceStart(): void;

  /** Infinity until it is measured. */
  readonly paneWidth: Signal<number>;
  readonly headerElement: Signal<HTMLElement | null>;
  readonly composerShell: Signal<HTMLElement | null>;
  readonly composerFloat: Signal<HTMLElement | null>;
  readonly transcriptAnnouncement: Signal<HTMLElement | null>;
  /** Where the activity above the composer is. The transcript keeps clear of it. */
  readonly activityLayout: Signal<ComposerActivityLayout | null>;
  registerHeaderElement: RegisterElement;
  registerComposerShell: RegisterElement;
  registerComposerFloat: RegisterElement;
  registerTranscriptAnnouncement: RegisterElement;
  /** `detached` takes back the layout of that strip only. */
  setActivityLayout(layout: ComposerActivityLayout, detached?: boolean): void;
  awaitDomCommit(): Promise<boolean>;
}

/** Port of the presentation fields of ui/src/pages/chat/chat-pane-state-owner.ts. */
export function createPanePresentation(options: {
  element: HTMLElement;
  alive: () => boolean;
  presented: Signal<boolean>;
  visuallyPresented: boolean;
}): PanePresentation {
  const { element, alive, presented } = options;
  const injector = inject(Injector);
  const visuallyPresented = signal(options.visuallyPresented);
  const conversationVisible = signal(false);
  const documentVisible = signal(document.visibilityState !== "hidden");
  const paneWidth = signal(Number.POSITIVE_INFINITY);
  const activityLayout = signal<ComposerActivityLayout | null>(null);
  const headerElement = signal<HTMLElement | null>(null);
  const composerShell = signal<HTMLElement | null>(null);
  const composerFloat = signal<HTMLElement | null>(null);
  const transcriptAnnouncement = signal<HTMLElement | null>(null);
  // The shell counts its panes, also when this one is already out of the document.
  const lifecycleRoot = element.closest("openclaw-app-shell") ?? element.parentElement;
  const waiting = new Set<(committed: boolean) => void>();

  const conversationPresented = computed(
    () => presented() && visuallyPresented() && conversationVisible(),
  );
  const change = (update: () => void) =>
    untracked(() => {
      const previous = conversationPresented();
      update();
      if (alive() && previous !== conversationPresented()) {
        element.dispatchEvent(
          new Event(CHAT_PANE_LIFECYCLE_CHANGED_EVENT, { bubbles: true, composed: true }),
        );
      }
    });
  const announce = () => lifecycleRoot?.dispatchEvent(new Event(CHAT_PANE_LIFECYCLE_CHANGED_EVENT));
  const register =
    (target: WritableSignal<HTMLElement | null>): RegisterElement =>
    (next) => {
      target.set(next);
      return () => target.update((current) => (current === next ? null : current));
    };

  const observer = new ResizeObserver((entries) => {
    const width = entries.at(-1)?.contentRect.width;
    if (typeof width === "number" && width > 0) {
      paneWidth.set(width);
    }
  });
  observer.observe(element);
  const stopVisibility = listen(document, "visibilitychange", () =>
    documentVisible.set(document.visibilityState !== "hidden"),
  );
  inject(DestroyRef).onDestroy(() => {
    observer.disconnect();
    stopVisibility();
    conversationVisible.set(false);
    for (const settle of waiting) {
      settle(false);
    }
    waiting.clear();
    announce();
  });

  return {
    visuallyPresented: visuallyPresented.asReadonly(),
    documentVisible: documentVisible.asReadonly(),
    conversationPresented,
    setVisuallyPresented(value) {
      if (value !== untracked(visuallyPresented)) {
        change(() => {
          visuallyPresented.set(value);
          element.dispatchEvent(new Event(PRESENTATION_CHANGED_EVENT));
        });
      }
    },
    setConversationVisible: (value) => change(() => conversationVisible.set(value)),
    presentedChanging: change,
    announceStart: announce,

    paneWidth: paneWidth.asReadonly(),
    headerElement: headerElement.asReadonly(),
    composerShell: composerShell.asReadonly(),
    composerFloat: composerFloat.asReadonly(),
    transcriptAnnouncement: transcriptAnnouncement.asReadonly(),
    activityLayout: activityLayout.asReadonly(),
    registerHeaderElement: register(headerElement),
    registerComposerShell: register(composerShell),
    registerComposerFloat: register(composerFloat),
    registerTranscriptAnnouncement: register(transcriptAnnouncement),
    setActivityLayout(layout, detached = false) {
      const current = untracked(activityLayout);
      if (!detached || current?.strip === layout.strip) {
        activityLayout.set(detached ? null : layout);
      }
    },
    awaitDomCommit: () =>
      new Promise((resolve) => {
        if (!alive()) {
          resolve(false);
          return;
        }
        const settle = (committed: boolean) => {
          waiting.delete(settle);
          resolve(committed);
        };
        waiting.add(settle);
        afterNextRender({ read: () => settle(alive()) }, { injector });
      }),
  };
}
