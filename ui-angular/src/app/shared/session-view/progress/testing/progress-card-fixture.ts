import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  signal,
  viewChild,
} from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type { ProgressCard, SessionRunStatus } from "@openclaw/gateway-protocol";
import type { SessionProgressCardRefreshAction } from "@ui/components/session-progress-card.ts";
import type { SessionProgressCardRuntime } from "@ui/lib/session-progress-runtime.ts";
import { TranscriptEndAnchor } from "@ui/pages/chat/components/chat-transcript-end-anchor.ts";
import {
  observeTranscriptOffset,
  TranscriptOffsetState,
} from "@ui/pages/chat/components/chat-transcript-offset-observer.ts";
import { afterEach, beforeEach, vi } from "vitest";
import { Virtualizer } from "@tanstack/virtual-core";
import { prepareJsdomForCarbon } from "../../../carbon/testing/jsdom";
import type { ComposerProgressDisclosureContext } from "../progress-disclosure";
import { SessionProgressCard } from "../session-progress-card";

/** Port of ui/src/components/session-progress-card.test-support.tsx. */

export function observeTranscript(container: HTMLElement, cleanups: Array<() => void>) {
  const thread = container.querySelector<HTMLDivElement>(".chat-thread")!;
  thread.scrollTop = 10_000;
  Object.defineProperties(thread, {
    clientHeight: { value: 200, configurable: true },
    scrollHeight: { value: 20_000, configurable: true },
  });
  const state = new TranscriptOffsetState();
  const owner = {
    state,
    getScrollElement: () => (thread.isConnected ? thread : null),
    hasPrepend: () => false,
    readerMoved() {},
    releaseAnchor() {},
    motionSettled() {},
    endAnchor: new TranscriptEndAnchor(() => {}),
    canFollowEnd: () => true,
    isProgrammaticScroll: () => false,
    cancelScroll() {
      state.scrollCommand = null;
      state.pendingScrollOffset = null;
    },
    onLayoutCorrection() {},
    invalidate() {},
    onOffset() {
      return false;
    },
    onReaderScroll() {},
    onComposerLayout() {},
  };
  const virtualizer = new Virtualizer<HTMLDivElement, HTMLElement>({
    count: 200,
    estimateSize: () => 100,
    initialOffset: thread.scrollTop,
    getScrollElement: owner.getScrollElement,
    observeElementRect: (_, callback) => callback({ width: 800, height: 200 }),
    observeElementOffset: (instance, callback) =>
      observeTranscriptOffset(owner, instance, callback),
    scrollToFn: (offset, { adjustments = 0 }) => {
      thread.scrollTop = offset + adjustments;
    },
    onChange() {},
  });
  const cleanup = virtualizer._didMount();
  virtualizer._willUpdate();
  cleanups.push(cleanup);
  const scroll = (distance: number) => {
    thread.scrollTop -= distance;
    thread.dispatchEvent(new Event("scroll"));
  };
  const wheel = (distance: number, options: WheelEventInit = {}, offsetBeforeInput = false) => {
    if (!options.ctrlKey && offsetBeforeInput) {
      thread.scrollTop -= distance;
    }
    thread.dispatchEvent(new WheelEvent("wheel", { deltaY: -distance, bubbles: true, ...options }));
    if (!options.ctrlKey) {
      scroll(offsetBeforeInput ? 0 : distance);
    }
  };
  return { thread, scroll, wheel };
}

export type Input = {
  card?: ProgressCard | null;
  placement: "board" | "composer" | "details";
  desktopDetails?: boolean;
  sessionStatus?: SessionRunStatus;
  startedAt?: number;
  endedAt?: number;
  hasActiveRun?: boolean;
  runtime?: SessionProgressCardRuntime;
  collapseComposerByDefault?: boolean;
  composerDisclosureContext?: ComposerProgressDisclosureContext;
  refreshAction?: SessionProgressCardRefreshAction;
  onDismiss?: () => void;
  onClearSaved?: () => void;
  transcript?: boolean;
  showTranscript?: boolean;
};

@Component({
  selector: "app-progress-card-fixture",
  imports: [SessionProgressCard],
  template: `
    @let value = input();
    <div [class.chat-main]="value.transcript">
      @if (value.transcript && value.showTranscript !== false) {
        <div #thread class="chat-thread"></div>
      }
      <app-session-progress-card
        [card]="value.card"
        [placement]="value.placement"
        [desktopDetails]="value.desktopDetails ?? false"
        [sessionStatus]="value.sessionStatus"
        [startedAt]="value.startedAt"
        [endedAt]="value.endedAt"
        [hasActiveRun]="value.hasActiveRun"
        [runtime]="value.runtime"
        [collapseComposerByDefault]="value.collapseComposerByDefault ?? false"
        [composerDisclosureContext]="context()"
        [refreshAction]="value.refreshAction"
        [onDismiss]="value.onDismiss"
        [onClearSaved]="value.onClearSaved"
        [presented]="presented()"
      />
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Fixture {
  readonly input = signal<Input>({ placement: "composer" });
  readonly presented = signal(true);
  private readonly thread = viewChild<ElementRef<HTMLElement>>("thread");

  protected context(): ComposerProgressDisclosureContext | undefined {
    const { composerDisclosureContext, transcript } = this.input();
    if (!transcript) {
      return composerDisclosureContext;
    }
    return {
      ...composerDisclosureContext,
      getTranscriptElement:
        composerDisclosureContext?.getTranscriptElement ?? this.getTranscriptElement,
    };
  }

  private readonly getTranscriptElement = () => {
    const thread = this.thread()?.nativeElement;
    return thread?.isConnected ? thread : null;
  };
}

const mounts = new WeakMap<HTMLElement, ComponentFixture<Fixture>>();

export const NOW_MS = Date.UTC(2026, 7, 26, 13, 37);
export const RUN_STARTED_MS = NOW_MS - 3 * 60_000;
export const RUN_ENDED_MS = NOW_MS - 30_000;
export const progressCard: ProgressCard = {
  sessionKey: "agent:main:work",
  revision: 2,
  updatedAt: NOW_MS - 2 * 60_000,
  markdown: '**Focused change**\n\n<progress value="1" max="3"></progress>',
  steps: [
    { step: "Inspect the route", status: "completed" },
    { step: "Wire the checklist", status: "in_progress" },
    { step: "Run focused tests", status: "pending" },
  ],
};

export function flush() {
  TestBed.tick();
}

export function advance(ms: number) {
  vi.advanceTimersByTime(ms);
  flush();
}

export function cardPart(root: ParentNode | null | undefined, name: string) {
  return root?.querySelector<HTMLElement>(`.session-progress-card__${name}`);
}

function renderProgressCard(input: Input | null, container: HTMLElement) {
  let mounted = mounts.get(container);
  if (!input) {
    mounted?.destroy();
    container.replaceChildren();
    mounts.delete(container);
  } else {
    if (!mounted) {
      mounted = TestBed.createComponent(Fixture);
      const root: HTMLElement = mounted.nativeElement;
      // By this id TestBed removes a component when it makes the next one.
      root.removeAttribute("id");
      container.append(root);
      mounts.set(container, mounted);
      mounted.componentInstance.input.set(input);
      mounted.autoDetectChanges();
    }
    mounted.componentInstance.input.set(input);
    flush();
  }
  return {
    setPresented(presented: boolean) {
      mounted?.componentInstance.presented.set(presented);
      flush();
    },
  };
}

export function progressCardFixture() {
  const containers: HTMLDivElement[] = [];
  const transcriptCleanups: Array<() => void> = [];
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW_MS);
    prepareJsdomForCarbon();
  });
  afterEach(() => {
    for (const cleanup of transcriptCleanups.splice(0)) {
      cleanup();
    }
    for (const container of containers.splice(0)) {
      renderProgressCard(null, container);
      container.remove();
    }
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  function createContainer() {
    const container = document.createElement("div");
    document.body.append(container);
    containers.push(container);
    return container;
  }
  function render(input: Partial<Input> | null, container: HTMLElement) {
    return renderProgressCard(
      input && { card: progressCard, placement: "composer", ...input },
      container,
    );
  }
  return {
    transcriptCleanups,
    createContainer,
    render,
    createView(this: void, defaults: Partial<Input> = {}) {
      const container = createContainer();
      return {
        container,
        show: (input: Partial<Input> | null) =>
          render(input && { ...defaults, ...input }, container),
      };
    },
    mountCard(this: void, input: Partial<Input>) {
      const container = createContainer();
      render(input, container);
      return container;
    },
  };
}
