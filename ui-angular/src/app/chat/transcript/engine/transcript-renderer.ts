import {
  ApplicationRef,
  computed,
  createComponent,
  createEnvironmentInjector,
  DestroyRef,
  EnvironmentInjector,
  inject,
  Injector,
  runInInjectionContext,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import type { VirtualItem } from "@tanstack/virtual-core";
import type { MarkdownPrewarmMode } from "@ui/components/markdown.ts";
import { createIdleImport } from "@ui/lib/idle-import.ts";
import { PRESENTATION_CHANGED_EVENT, type PresentationBinding } from "@ui/lib/presentation.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import type {
  TranscriptLayoutProps,
  TranscriptRow,
} from "@ui/pages/chat/components/chat-transcript-layout.ts";
import { transcriptArraysEqual } from "@ui/pages/chat/components/chat-transcript-memo.ts";
import { GuardedTranscriptItem } from "@ui/pages/chat/components/chat-transcript-render-guard.ts";
import type { createTranscriptRowPrewarmer } from "@ui/pages/chat/components/chat-transcript-row-prewarm.ts";
import type { AfterCommitEffect } from "@ui/pages/chat/render-lifecycle.ts";
import { yieldChatTask } from "@ui/pages/chat/yield-chat-task.ts";
import { sameScope } from "../../../core/adapters/owner-context";
import {
  createAngularRenderLifecycle,
  type AngularRenderLifecycle,
} from "../../../pages/chat/platform/render-lifecycle";
import type { TranscriptFrame, TranscriptRowLayout, TranscriptRowModel } from "./transcript-frame";
import { TRANSCRIPT_FRAME, TranscriptFrameComponent } from "./transcript-frame.component";
import type { TranscriptHeaderView, TranscriptRowView } from "./transcript-props";

type PrewarmModule = { createTranscriptRowPrewarmer: typeof createTranscriptRowPrewarmer };
/** Null when the module cannot be loaded; undefined while nothing asked for it. */
let prewarmModule: PrewarmModule | null | undefined;
const prewarmImport = createIdleImport<PrewarmModule>(
  () => import("@ui/pages/chat/components/chat-transcript-row-prewarm.ts"),
  (loaded) => {
    prewarmModule = loaded;
  },
);

/** What a row holds: a guarded view with the values it shows, or the view itself. */
type RowContent = GuardedTranscriptItem | TranscriptRowView | null | undefined;

const sameContent = (before: RowContent, next: RowContent) =>
  before instanceof GuardedTranscriptItem && next instanceof GuardedTranscriptItem
    ? transcriptArraysEqual(before.dependencies, next.dependencies)
    : Object.is(before, next);

const sameLayout = (before: TranscriptRowLayout, next: TranscriptRowLayout) => {
  const { style, ...rest } = before;
  const { style: nextStyle, ...nextRest } = next;
  return sameScope(rest, nextRest) && sameScope(style, nextStyle);
};

/** Reads one snapshot of the engine as signals, one model per row. */
function createTranscriptFrame(
  snapshot: Signal<TranscriptLayoutProps>,
  presented: Signal<boolean>,
  hooks: Pick<TranscriptFrame, "messageElements" | "columnRef" | "onDisconnect" | "onRemove">,
): TranscriptFrame {
  const virtualItems = computed(() => {
    const items = new Map<string, VirtualItem>();
    for (const item of snapshot().virtualizer.getVirtualItems()) {
      items.set(String(item.key), item);
    }
    return items;
  });
  const scrollMargin = () => snapshot().virtualizer.options.scrollMargin;
  const geometry = computed(() => {
    const active = snapshot().activeRowKeys;
    const gaps = new Map<string, number>();
    let first: VirtualItem | undefined;
    let previous: VirtualItem | undefined;
    for (const [key, item] of virtualItems()) {
      if (previous && item.index > previous.index + 1) {
        gaps.set(key, item.start - previous.end);
      }
      if (active.has(key)) {
        first ??= item;
        previous = item;
      }
    }
    return { first, gaps, blockStart: first?.start ?? scrollMargin() };
  });
  const getItemContent = computed(() => snapshot().getContent);

  const createRow = (key: string, initial: VirtualItem): TranscriptRowModel => {
    // A row that has just left is still read until its element is gone.
    let last = initial;
    const item = computed(() => (last = virtualItems().get(key) ?? last));
    const row = computed(() => {
      const current = snapshot().rows[item().index];
      return current?.key === key ? current : undefined;
    });
    const layout = computed(
      (): TranscriptRowLayout => {
        const { index, start, end, size } = item();
        const { first, gaps, blockStart } = geometry();
        const current = snapshot();
        const active = current.activeRowKeys.has(key);
        const forecast = current.forecastRowKeys?.has(key) === true;
        const preparing = key === current.preparingRowKey || forecast;
        const painted = forecast && !current.unsettledRowKeys?.has(key);
        const before = forecast && index < (first?.index ?? 0);
        const streaming = row()?.streaming === true;
        const gap = gaps.get(key) ?? 0;
        const rendered = active || preparing;
        return {
          index,
          size,
          active,
          preparing,
          streaming,
          compactActivity: row()?.compactActivity === true,
          gap,
          style: {
            minHeight: rendered
              ? `var(--chat-virtual-row-minimum, ${current.layout.rowMinimum(index)}px)`
              : "0",
            height: rendered ? null : "0",
            position: active ? null : "absolute",
            top:
              active || (painted && first)
                ? null
                : before
                  ? "auto"
                  : painted
                    ? `${start - blockStart}px`
                    : "0",
            bottom: !active && before ? `calc(100% + ${blockStart - end}px)` : null,
            marginTop: !active && painted && gap > 0 ? `${gap}px` : null,
            opacity: active || painted ? null : "0",
            clip: !active && painted && !before ? `rect(0, auto, ${size}px, auto)` : null,
            contentVisibility: preparing || streaming ? "visible" : active ? null : "hidden",
          },
        };
      },
      { equal: sameLayout },
    );
    let shown: RowContent;
    const content = computed(
      (): RowContent => {
        const current = row();
        if (current) {
          // Rows of the pane itself can change with every snapshot, messages only with a new list.
          const read = current.kind === "content" ? snapshot().getContent : getItemContent();
          shown = read(item().index);
        }
        return shown;
      },
      { equal: sameContent },
    );
    return {
      key,
      layout,
      view: computed(() => {
        const value = content();
        // SAFETY: Only the transcript projection creates guarded items, always with a row view.
        const view = value instanceof GuardedTranscriptItem ? value.native : value;
        return (view as TranscriptRowView | null | undefined) ?? undefined;
      }),
      presented: computed(() => presented() && (layout().active || layout().preparing)),
      elementRef: untracked(snapshot).measureRowRefFor(key),
    };
  };

  let models = new Map<string, TranscriptRowModel>();
  const rows = computed(
    () => {
      const next = new Map<string, TranscriptRowModel>();
      for (const [key, item] of virtualItems()) {
        next.set(key, models.get(key) ?? createRow(key, item));
      }
      models = next;
      return [...next.values()];
    },
    { equal: transcriptArraysEqual },
  );

  return {
    headerHeight: computed(() => snapshot().headerHeight),
    header: computed(() => (snapshot().header as TranscriptHeaderView | null) ?? undefined),
    blockTop: computed(() => geometry().blockStart - scrollMargin()),
    rows,
    presented,
    applicationContext: computed(() => snapshot().applicationContext),
    messageElements: hooks.messageElements,
    columnRef: hooks.columnRef,
    onDisconnect: hooks.onDisconnect,
    onRemove: hooks.onRemove,
  };
}

/**
 * Substitute for ui/src/pages/chat/components/chat-transcript-layout-solid.tsx. The unchanged
 * virtualizer host decides which rows exist and where; this renders them with Angular and tells
 * the host when a render is on the page. Needs the injection context of the pane.
 */
export class ChatTranscriptRenderer {
  readonly #injector = inject(Injector);
  #contentSource?: {
    rows: readonly TranscriptRow[];
    renderer: unknown;
    getContent: TranscriptLayoutProps["getContent"];
  };
  #prewarming?: ReturnType<typeof createTranscriptRowPrewarmer>;
  #element?: HTMLDivElement;
  #column?: HTMLDivElement;
  readonly #accepted = signal<TranscriptLayoutProps | undefined>(undefined);
  #committed?: TranscriptLayoutProps;
  readonly #presented = signal(false);
  #lifecycle?: AngularRenderLifecycle<TranscriptLayoutProps>;
  #disposeRoot?: () => void;
  #binding?: PresentationBinding;
  #stopPresentation?: () => void;
  #commitQueued = false;
  readonly #layoutEffects = new Set<() => void>();
  readonly #disconnecting = new Set<() => void>();
  #frame?: TranscriptFrame;
  readonly #removing = new Map<string, Set<() => void>>();

  contentFor<T>(
    rows: readonly TranscriptRow<T>[],
    renderer: (row: TranscriptRow<T>) => unknown,
  ): (index: number) => unknown {
    if (this.#contentSource?.rows !== rows || this.#contentSource.renderer !== renderer) {
      this.#prewarming = undefined;
      this.#contentSource = { rows, renderer, getContent: (index) => renderer(rows[index]!) };
    }
    return this.#contentSource.getContent;
  }

  /** True when it did work, false when nothing is left, undefined while the code is loading. */
  prewarmRow(index: number, mode: MarkdownPrewarmMode = "cold-fragment"): boolean | undefined {
    const source = this.#contentSource;
    const row = source?.rows[index];
    if (!source || !row || prewarmModule === null) {
      return false;
    }
    if (!prewarmModule) {
      void prewarmImport.load().catch(() => {
        prewarmModule = null;
      });
      return undefined;
    }
    this.#prewarming ??= prewarmModule.createTranscriptRowPrewarmer();
    const prewarm = this.#prewarming;
    return untracked(() => prewarm(row, source.getContent(index), mode));
  }

  get columnElement(): HTMLDivElement | undefined {
    return this.#column;
  }

  isPresented(): boolean {
    const presented = untracked(this.#accepted)?.presented ?? false;
    return (
      this.#element?.isConnected === true &&
      (typeof presented === "boolean" ? presented : presented.isPresented())
    );
  }

  connect(): void {
    this.#publishPresentation();
  }

  disconnect(isConnected: () => boolean): void {
    for (const release of [...this.#disconnecting]) {
      release();
    }
    queueMicrotask(() => {
      if (!isConnected()) {
        this.dispose();
      }
    });
  }

  afterCommit(effect: AfterCommitEffect, onCancel?: () => void): () => void {
    if (!this.#lifecycle) {
      onCancel?.();
      return () => {};
    }
    return this.#lifecycle.afterCommit(effect, onCancel);
  }

  syncInitialPosition(): void {
    const accepted = untracked(this.#accepted);
    if (this.#element && accepted) {
      this.#element.style.visibility = accepted.initialPositionPending() ? "hidden" : "";
    }
  }

  queueAfterCommit(effect: () => void, yieldToBrowser = false): void {
    if (!this.#lifecycle || this.#layoutEffects.has(effect)) {
      return;
    }
    this.#layoutEffects.add(effect);
    const release = () => {
      this.#layoutEffects.delete(effect);
    };
    const run = () => {
      release();
      if (this.isPresented()) {
        effect();
      }
    };
    this.#lifecycle.afterCommit((done) => {
      if (!yieldToBrowser) {
        queueMicrotask(run);
        return undefined;
      }
      let pending = true;
      void yieldChatTask().then(() => {
        if (!pending) {
          return;
        }
        pending = false;
        run();
        done();
      });
      return () => {
        if (pending) {
          pending = false;
          release();
        }
      };
    }, release);
  }

  /** Reports the next render to the virtualizer host, once per accepted snapshot. */
  commit(): void {
    const lifecycle = this.#lifecycle;
    if (!lifecycle || this.#commitQueued || untracked(this.#accepted) === this.#committed) {
      return;
    }
    this.#commitQueued = true;
    lifecycle.afterCommit(
      () => {
        this.#commitQueued = false;
        if (!this.#element || !this.#lifecycle) {
          return;
        }
        const current = lifecycle.snapshot();
        this.#committed = current;
        this.syncInitialPosition();
        current.layout.commitRange(
          this.#element,
          current.virtualizer.getTotalSize() + current.headerHeight,
        );
        current.onCommit();
      },
      () => {
        this.#commitQueued = false;
      },
    );
  }

  /** Accepts a snapshot. Call it from an effect or an event: it writes signals. */
  render(next: TranscriptLayoutProps): HTMLDivElement {
    return untracked(() => this.#render(next));
  }

  dispose(): void {
    this.#stopPresentation?.();
    this.#stopPresentation = undefined;
    this.#binding = undefined;
    const disposeRoot = this.#disposeRoot;
    this.#disposeRoot = undefined;
    this.#lifecycle = undefined;
    this.#frame = undefined;
    this.#releaseRemovedRows();
    disposeRoot?.();
    this.#accepted.set(undefined);
    this.#contentSource = undefined;
    this.#prewarming = undefined;
    this.#committed = undefined;
    this.#commitQueued = false;
    this.#presented.set(false);
    this.#layoutEffects.clear();
    this.#disconnecting.clear();
    this.#element = undefined;
    this.#column = undefined;
  }

  readonly #publishPresentation = () => {
    if (this.#disposeRoot) {
      this.#presented.set(this.isPresented());
      this.#releaseRemovedRows();
    }
  };

  /** Call it when the rows may have changed, before Angular renders them. */
  #releaseRemovedRows(): void {
    if (this.#removing.size === 0) {
      return;
    }
    const kept = new Set(untracked(() => this.#frame?.rows())?.map(({ key }) => key));
    for (const [key, releases] of [...this.#removing]) {
      if (!kept.has(key)) {
        this.#removing.delete(key);
        for (const release of releases) {
          release();
        }
      }
    }
  }

  #render(next: TranscriptLayoutProps): HTMLDivElement {
    this.#accepted.set(next);
    const binding = typeof next.presented === "boolean" ? undefined : next.presented;
    if (binding?.owner !== this.#binding?.owner) {
      this.#stopPresentation?.();
      this.#stopPresentation =
        binding && listen(binding.owner, PRESENTATION_CHANGED_EVENT, this.#publishPresentation);
    }
    this.#binding = binding;
    let element = this.#element;
    if (element) {
      next.layout.commitRange(element, next.virtualizer.getTotalSize() + next.headerHeight);
      this.#publishPresentation();
    } else {
      element = document.createElement("div");
      element.className = "chat-thread-inner chat-thread-inner--virtual";
      element.style.visibility = next.initialPositionPending() ? "hidden" : "";
      this.#element = element;
      this.#disposeRoot = this.#mount(element, next);
    }
    this.commit();
    next.scrollElementRef(element);
    return element;
  }

  #mount(element: HTMLDivElement, initial: TranscriptLayoutProps): () => void {
    // No closure below may use `initial`: it would keep the first rows for as long as the session.
    const { messageElements } = initial;
    let last = initial;
    const read = () => (last = this.#accepted() ?? last);
    // The rows live until the engine drops them, which can be later than the pane that shows them.
    const frame: { value?: TranscriptFrame } = {};
    const root = createEnvironmentInjector(
      [{ provide: TRANSCRIPT_FRAME, useFactory: () => frame.value }],
      this.#injector.get(EnvironmentInjector),
      "chat transcript",
    );
    return runInInjectionContext(root, () => {
      const presented = () => this.#presented() && this.isPresented();
      const lifecycle = createAngularRenderLifecycle({ host: this, presented, read });
      this.#lifecycle = lifecycle;
      frame.value = createTranscriptFrame(lifecycle.snapshot, computed(presented), {
        messageElements,
        columnRef: (column) => {
          this.#column = column;
        },
        onDisconnect: (release) => {
          this.#disconnecting.add(release);
          return () => void this.#disconnecting.delete(release);
        },
        onRemove: (key, release) => {
          const releases = this.#removing.get(key) ?? new Set();
          this.#removing.set(key, releases.add(release));
          return () => {
            releases.delete(release);
            if (releases.size === 0 && this.#removing.get(key) === releases) {
              this.#removing.delete(key);
            }
          };
        },
      });
      this.#frame = frame.value;
      const stopCapture = listen(
        element,
        "click",
        (event: Event) => lifecycle.snapshot().captureInteractionResize(event),
        true,
      );
      const application = root.get(ApplicationRef);
      const view = createComponent(TranscriptFrameComponent, {
        environmentInjector: root,
        elementInjector: this.#injector,
        hostElement: element,
      });
      application.attachView(view.hostView);
      root.get(DestroyRef).onDestroy(stopCapture);
      return () => {
        view.destroy();
        root.destroy();
      };
    });
  }
}
