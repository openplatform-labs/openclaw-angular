import {
  computed,
  createEnvironmentInjector,
  DestroyRef,
  effect,
  EnvironmentInjector,
  inject,
  runInInjectionContext,
  signal,
  untracked,
  type Signal,
  type WritableSignal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { GatewayStatusProps } from "@ui/components/gateway-status.ts";
import type { SessionChatRouteData } from "@ui/pages/chat/session-route-data.ts";
import { registerChatPane, registerUnboundPane } from "@ui/pages/chat/chat-pane-elements.ts";
import { findPane } from "@ui/pages/chat/split-layout.ts";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { ChatSnapshotCache } from "../../platform";
import type { ChatPageColumn, ChatPagePane, ChatPageSnapshot } from "../chat-page-snapshot";
import { createChatPageState } from "../chat-page-state";
import { createDropPreview } from "../drop-preview";
import { createChatPaneSession } from "../pane-session";
import { createPendingSession } from "../pending-session";

/**
 * Test support only. The element that the original tests of ui/src/pages/chat/chat-page.tsx mount,
 * drawn from createChatPageState with plain DOM calls. It has the structure and hooks of
 * chat-page-pane-render.tsx, and no component of the application.
 */
class ChatPageElement extends HTMLElement {
  context: ApplicationContext | undefined;
  readonly #data = signal<SessionChatRouteData | undefined>(undefined);
  readonly #presented = signal(true);
  readonly #navDrawerOpen = signal(false);
  readonly #gatewayStatus = signal<GatewayStatusProps | null>(null);
  #injector: EnvironmentInjector | undefined;
  #splitAvailable: (() => boolean) | undefined;

  get data() {
    return untracked(this.#data);
  }
  set data(value) {
    this.#data.set(value);
  }
  get presented() {
    return untracked(this.#presented);
  }
  set presented(value) {
    this.#presented.set(value);
  }
  get navDrawerOpen() {
    return untracked(this.#navDrawerOpen);
  }
  set navDrawerOpen(value) {
    this.#navDrawerOpen.set(value);
  }
  get gatewayStatus() {
    return untracked(this.#gatewayStatus);
  }
  set gatewayStatus(value) {
    this.#gatewayStatus.set(value);
  }
  get sessionSplitAvailable() {
    return this.#splitAvailable?.() ?? false;
  }
  get updateComplete(): Promise<boolean> {
    return Promise.resolve().then(() => {
      if (this.#injector) {
        TestBed.tick();
      }
      return true;
    });
  }

  connectedCallback() {
    const { context } = this;
    if (this.#injector) {
      return;
    }
    if (!context) {
      throw new Error("Give the page its context before you insert it.");
    }
    this.#injector = createPageInjector([
      ChatSnapshotCache,
      { provide: APPLICATION_CONTEXT, useValue: context },
    ]);
    runInInjectionContext(this.#injector, () => {
      const { snapshot, indicator, sessionSplitAvailable } = createChatPageState(
        this,
        {
          data: this.#data,
          presented: this.#presented,
          navDrawerOpen: this.#navDrawerOpen,
          gatewayStatus: this.#gatewayStatus,
        },
        context,
      );
      this.#splitAvailable = sessionSplitAvailable;
      const container = element("div", "chat-split-view__drop-container");
      this.append(container);
      drawSplitView(container, snapshot);
      const preview = createDropPreview(
        computed(() => (this.#data()?.creation?.admitted === false ? null : indicator())),
        signal(container),
      );
      const overlay = element("div", "chat-split-view__drop-indicator");
      effect(() => {
        const rect = preview();
        if (rect) {
          overlay.classList.toggle(
            "chat-split-view__drop-indicator--center",
            rect.zone === "center",
          );
          // jsdom 31 shortens "translate(0px, 0px)", unlike the version that ui/src tests with.
          Object.defineProperty(overlay.style, "transform", {
            configurable: true,
            value: `translate(${rect.left}px, ${rect.top}px)`,
          });
          overlay.style.width = `${rect.width}px`;
          overlay.style.height = `${rect.height}px`;
          container.append(overlay);
        } else {
          overlay.remove();
        }
      });
    });
  }

  disconnectedCallback() {
    queueMicrotask(() => {
      if (!this.isConnected) {
        this.#injector?.destroy();
        this.#injector = undefined;
        this.#splitAvailable = undefined;
        this.replaceChildren();
      }
    });
  }
}

function element(tag: string, className = ""): HTMLElement {
  return Object.assign(document.createElement(tag), { className });
}

/** Puts `children` into `parent` in this order, and moves only those that are out of place. */
function place(parent: HTMLElement, children: readonly HTMLElement[]) {
  for (const child of [...parent.children]) {
    if (!children.includes(child as HTMLElement)) {
      child.remove();
    }
  }
  children.forEach((child, index) => {
    if (parent.children[index] !== child) {
      parent.insertBefore(child, parent.children[index] ?? null);
    }
  });
}

/** One view for each key, as `@for (item of items; track key)` keeps them. For an effect. */
function keyedViews<T, V>(key: (item: T) => string, create: (value: Signal<T>) => V) {
  const parent = inject(EnvironmentInjector);
  const views = new Map<
    string,
    { value: WritableSignal<T>; injector: EnvironmentInjector; view: V }
  >();
  inject(DestroyRef).onDestroy(() => {
    for (const { injector } of views.values()) {
      injector.destroy();
    }
  });
  return (items: readonly T[]): V[] =>
    untracked(() => {
      const keys = new Set(items.map(key));
      for (const [known, { injector }] of views) {
        if (!keys.has(known)) {
          views.delete(known);
          injector.destroy();
        }
      }
      return items.map((item) => {
        const known = views.get(key(item));
        if (known) {
          known.value.set(item);
          return known.view;
        }
        const value = signal(item);
        const injector = createEnvironmentInjector([], parent);
        const view = runInInjectionContext(injector, () => create(value));
        views.set(key(item), { value, injector, view });
        return view;
      });
    });
}

function drawDivider(
  orientation: "horizontal" | "vertical",
  ratio: Signal<number | undefined>,
  onResize: (ratio: number) => void,
  onResizeEnd: () => void,
): HTMLElement {
  const divider = element("resizable-divider");
  divider.tabIndex = 0;
  Object.assign(divider, { orientation });
  effect(() => {
    Object.assign(divider, { splitRatio: ratio() });
  });
  divider.addEventListener("resize", (event) => {
    if (event instanceof CustomEvent) {
      const { splitRatio } = event.detail as { splitRatio: number };
      onResize(splitRatio);
    }
  });
  divider.addEventListener("resize-end", onResizeEnd);
  return divider;
}

function drawSplitView(container: HTMLElement, snapshot: Signal<ChatPageSnapshot>) {
  const view = element("div", "chat-split-view");
  container.append(view);
  const columns = keyedViews(
    ({ column }: { column: ChatPageColumn; index: number }) => column.id,
    (entry) => drawColumn(entry, snapshot),
  );
  effect(() => {
    const { layout, options, columns: drawn } = snapshot();
    const { narrow, splitMode, presented } = options.pane;
    view.classList.toggle("chat-split-view--narrow", narrow);
    view.classList.toggle(
      "chat-split-view--active-cell",
      splitMode && presented && findPane(layout, layout.activePaneId) !== null,
    );
    const parts = columns(drawn.map((column, index) => ({ column, index })));
    place(
      view,
      parts.flatMap(({ column, divider }, index) =>
        !narrow && drawn[index]?.dividerRatio !== undefined ? [column, divider] : [column],
      ),
    );
  });
}

function drawColumn(
  entry: Signal<{ column: ChatPageColumn; index: number }>,
  snapshot: Signal<ChatPageSnapshot>,
) {
  const column = element("div", "chat-split-view__column");
  const cells = keyedViews(
    ({ cell }: { cell: ChatPageColumn["cells"][number]; index: number }) => cell.options.pane.id,
    (value) => ({
      cell: drawCell(computed(() => value().cell.options)),
      divider: drawDivider(
        "horizontal",
        computed(() => value().cell.dividerRatio),
        (ratio) =>
          untracked(snapshot).options.onResizePanes(
            untracked(entry).column.id,
            untracked(value).index,
            ratio,
          ),
        () => untracked(snapshot).options.onResizeEnd(),
      ),
    }),
  );
  effect(() => {
    const { weight, cells: drawn, holdsActivePane } = entry().column;
    const { narrow } = snapshot().options.pane;
    column.classList.toggle("chat-split-view__column--narrow-hidden", narrow && !holdsActivePane);
    column.style.flex = `${narrow ? 1 : weight} 1 0`;
    const parts = cells(drawn.map((cell, index) => ({ cell, index })));
    place(
      column,
      parts.flatMap(({ cell, divider }, index) =>
        !narrow && drawn[index]?.dividerRatio !== undefined ? [cell, divider] : [cell],
      ),
    );
  });
  return {
    column,
    divider: drawDivider(
      "vertical",
      computed(() => entry().column.dividerRatio),
      (ratio) => untracked(snapshot).options.onResizeColumns(untracked(entry).index, ratio),
      () => untracked(snapshot).options.onResizeEnd(),
    ),
  };
}

function drawCell(options: Signal<ChatPagePane>): HTMLElement {
  const cell = element("div", "chat-split-view__cell");
  const cache = element("div", "chat-pane-cache");
  cell.append(cache);
  const focus = () => {
    const { onFocusPane, pane } = untracked(options);
    onFocusPane(pane.id);
  };
  cell.addEventListener("pointerdown", focus);
  cell.addEventListener("focusin", focus);
  effect(() => {
    const { splitMode, active, narrow, weight } = options();
    cell.classList.toggle("chat-split-view__cell--active", splitMode && active);
    cell.classList.toggle("chat-split-view__cell--narrow-hidden", narrow && !active);
    cell.toggleAttribute("aria-current", splitMode && active);
    if (splitMode && active) {
      cell.setAttribute("aria-current", "true");
    }
    cell.style.flex = `${narrow ? 1 : weight} 1 0`;
  });
  const unbound = keyedViews(
    (paneId: string) => paneId,
    (paneId) => {
      const region = element("div", "chat-split-view__unbound");
      region.tabIndex = 0;
      region.dataset["unboundPaneId"] = untracked(paneId);
      inject(DestroyRef).onDestroy(registerUnboundPane(region));
      return region;
    },
  );
  const sessions = keyedViews(
    (sessionKey: string) => sessionKey,
    (sessionKey) => drawSession(options, sessionKey),
  );
  effect(() => {
    const { unbound: isUnbound, pane, sessionSlots } = options();
    const keys = isUnbound ? [] : sessionSlots.flatMap((key) => (key === undefined ? [] : [key]));
    place(cache, [
      ...unbound(isUnbound ? [pane.id] : []),
      // A slot has one element at any time, whose parent of `display: contents` keeps its place.
      ...sessions(keys),
    ]);
  });
  return cell;
}

function drawSession(options: Signal<ChatPagePane>, sessionKey: Signal<string>): HTMLElement {
  const session = createChatPaneSession(options, sessionKey);
  const slot = element("div");
  slot.style.display = "contents";
  const views = keyedViews(
    (kind: "pane" | "creation") => kind,
    (kind) => {
      const drawn =
        untracked(kind) === "pane"
          ? drawPane(session)
          : drawCreation(createPendingSession(sessionKey));
      effect(() => {
        for (const [name, on] of Object.entries(session.classes())) {
          drawn.classList.toggle(name, on);
        }
        drawn.setAttribute("aria-hidden", String(!session.presented()));
        drawn.toggleAttribute("inert", !session.presented());
      });
      return drawn;
    },
  );
  effect(() => {
    place(slot, views([session.pending() ? "creation" : "pane"]));
  });
  return slot;
}

function drawPane(session: ReturnType<typeof createChatPaneSession>): HTMLElement {
  const pane = element("openclaw-chat-pane", "chat-pane-cache__pane");
  inject(DestroyRef).onDestroy(registerChatPane(pane));
  const known: Record<string, unknown> = {};
  effect(() => {
    pane.dataset["mcpAppOwnerKey"] = session.mcpAppOwnerKey();
    // As an input binding: only what changed is written.
    for (const [name, value] of Object.entries(session.inputs())) {
      if (!(name in known) || !Object.is(known[name], value)) {
        known[name] = value;
        Reflect.set(pane, name, value);
      }
    }
  });
  return pane;
}

function drawCreation({ view }: ReturnType<typeof createPendingSession>): HTMLElement {
  const creation = element("openclaw-pending-session-create", "chat-pane-cache__pane");
  const title = element("span", "chat-pane__session-title");
  const thread = element("div", "chat-thread-inner");
  const indicator = element("div", "chat-working-indicator");
  const message = element("div", "chat-group user");
  const error = element("p");
  const action = document.createElement("button");
  action.addEventListener("click", () => untracked(view).error?.action?.run());
  effect(() => {
    const { title: name, statusLabel, message: prompt, error: failure } = view();
    title.textContent = name;
    indicator.textContent = statusLabel;
    if (typeof prompt?.timestamp === "number") {
      indicator.textContent += ` ${Math.round((Date.now() - prompt.timestamp) / 1000)}s`;
    }
    message.textContent = JSON.stringify(prompt?.content ?? "");
    error.textContent = failure?.message ?? "";
    action.textContent = failure?.action?.label ?? "";
    action.disabled = failure?.action?.disabled ?? true;
    place(thread, [
      ...(prompt ? [message] : []),
      ...(failure ? [error] : [indicator]),
      ...(failure?.action ? [action] : []),
    ]);
  });
  creation.append(title, thread);
  return creation;
}

customElements.define("openclaw-chat-page", ChatPageElement);
