// Port of ui/src/components/markdown-element-refs-solid.test.ts. The end of the read permission
// case is left out: chat-session-workspace.ts still needs Solid through chat-file-drafts.ts.
import type { SessionWorkspaceStatResult } from "@ui/api/types.ts";
import { PRESENTATION_CHANGED_EVENT, type PresentationValue } from "@ui/lib/presentation.ts";
import { mockDocumentVisibility, restoreMocksAndGlobals } from "@ui/test-helpers/mock-cleanup.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { markdownBlocksRef } from "./markdown-blocks-ref";
import { mountRef, state as pair } from "./testing/markdown-fixture";
import { flush, waitForSolid } from "./testing/solid-settle";

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  // Reports every target as visible, like the ui/src test setup.
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      readonly #targets = new Set<Element>();
      constructor(
        private readonly callback: (
          entries: Pick<IntersectionObserverEntry, "isIntersecting" | "target">[],
        ) => void,
      ) {}
      observe(target: Element) {
        this.#targets.add(target);
        queueMicrotask(() => {
          if (this.#targets.has(target)) {
            this.callback([{ isIntersecting: true, target }]);
          }
        });
      }
      unobserve(target: Element) {
        this.#targets.delete(target);
      }
      disconnect() {
        this.#targets.clear();
      }
    },
  );
});
afterEach(restoreMocksAndGlobals);

it("parks native thread work on hide and releases replaced roots and unmounted owners", async () => {
  const observers: Set<Element>[] = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      private readonly targets = new Set<Element>();
      constructor() {
        observers.push(this.targets);
      }
      observe = (target: Element) => this.targets.add(target);
      unobserve = (target: Element) => this.targets.delete(target);
      disconnect = () => this.targets.clear();
    },
  );
  const notify = (owner: EventTarget, active: boolean) => {
    owner.dispatchEvent(new Event(PRESENTATION_CHANGED_EVENT));
    expectWork(active);
  };
  const expectWork = (active: boolean, target = code) => {
    const observed = observers.flatMap((targets) => [...targets]);
    if (active) {
      expect(observed).toContain(target);
    } else {
      expect(observed).toHaveLength(0);
    }
  };

  const root = document.createElement("div");
  root.className = "chat-thread";
  root.innerHTML = `<div class="chat-text"><div class="code-block-wrapper">
    <div class="code-block-viewport"><code>const answer = 42;</code></div>
    <button class="code-block-expand"></button>
  </div></div>`;
  const code = root.querySelector("code")!;
  const presentationOwner = new EventTarget();
  let visible = true;
  const binding = { owner: presentationOwner, isPresented: () => visible };
  let updatePresentation!: (value: PresentationValue) => void;
  let replaceRoot!: (element: HTMLElement) => void;
  const view = mountRef(() => {
    const [presented, setPresented] = pair<PresentationValue>(binding);
    updatePresentation = (value) => setPresented(value);
    replaceRoot = markdownBlocksRef(presented);
    return replaceRoot;
  }, root);
  const present = async (value: PresentationValue) => {
    updatePresentation(value);
    await waitForSolid(() => expectWork(true));
  };

  try {
    await waitForSolid(() => expectWork(true));

    visible = false;
    notify(presentationOwner, false);
    expect(root.querySelector("code")).toBe(code);

    visible = true;
    presentationOwner.dispatchEvent(new Event(PRESENTATION_CHANGED_EVENT));
    await Promise.resolve();
    expectWork(false);

    await present({ ...binding });
    const nextOwner = new EventTarget();
    let nextVisible = true;
    await present({ owner: nextOwner, isPresented: () => nextVisible });
    visible = false;
    notify(presentationOwner, true);
    nextVisible = false;
    notify(nextOwner, false);
    await present(true);
    notify(nextOwner, true);

    const nextRoot = document.createElement("div");
    nextRoot.className = root.className;
    nextRoot.innerHTML = root.innerHTML;
    root.replaceWith(nextRoot);
    replaceRoot(nextRoot);
    await waitForSolid(() => {
      expect(observers.some((targets) => targets.has(code))).toBe(false);
      expectWork(true, nextRoot.querySelector("code")!);
    });
    view.unmount();
    expectWork(false);
  } finally {
    view.unmount();
  }
});

it.each(["visible", "hidden"] as const)(
  "releases syntax workers on tab hide and resumes only presented Markdown (initially %s)",
  async (initial) => {
    const show = mockDocumentVisibility(initial);
    const workers: TestWorker[] = [];
    class TestWorker extends EventTarget {
      postMessage = vi.fn();
      terminate = vi.fn();
      constructor() {
        super();
        workers.push(this);
      }
    }
    vi.stubGlobal("Worker", TestWorker);
    const root = document.createElement("section");
    root.className = "chat-text";
    root.innerHTML =
      '<div class="code-block-wrapper"><pre class="code-block-viewport"><code data-code-highlight="typescript"></code></pre></div>';
    const code = root.querySelector("code")!;
    const source = "const answer = 42;\n".repeat(400);
    code.textContent = source;
    let present!: (value: boolean) => void;
    const view = mountRef(() => {
      const [presented, setPresented] = pair(true);
      present = setPresented;
      return markdownBlocksRef(presented);
    }, root);
    try {
      if (initial === "visible") {
        await waitForSolid(() => expect(workers).toHaveLength(1));
      } else {
        await waitForSolid(() => expect(root.isConnected).toBe(true));
        expect(workers).toHaveLength(0);
      }
      show("hidden");
      flush();
      for (const worker of workers) {
        expect(worker.terminate).toHaveBeenCalledOnce();
      }
      const previous = workers.length;
      show("visible");
      await waitForSolid(() => expect(workers).toHaveLength(previous + 1));
      expect(workers.at(-1)!.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ source }),
        { transfer: [] },
      );
      expect(root.querySelector("code")).toBe(code);
      expect(code.textContent).toBe(source);

      present(false);
      flush();
      expect(workers.at(-1)!.terminate).toHaveBeenCalledOnce();
      show("hidden");
      show("visible");
      flush();
      expect(workers).toHaveLength(previous + 1);
      view.unmount();
      show("hidden");
      show("visible");
      flush();
      expect(workers).toHaveLength(previous + 1);
    } finally {
      view.unmount();
    }
  },
);

it("rechecks retained file links when read permissions change, ignoring old answers", async () => {
  mockDocumentVisibility();
  const { checkFileLinkAvailability } =
    await import("@ui/pages/chat/components/chat-file-link-availability.ts");
  type Workspace =
    import("@ui/pages/chat/components/chat-session-workspace-types.ts").SessionWorkspaceState;
  type Host =
    import("@ui/pages/chat/components/chat-session-workspace-types.ts").SessionWorkspaceHost;
  const workspace = { sessionKey: "agent:main:main", agentId: "main" } as Workspace;
  let finishOld!: (value: {
    sessionKey: string;
    files: { path: string; status: "missing" }[];
  }) => void;
  const statFiles = vi.fn(async (): Promise<SessionWorkspaceStatResult> => ({
    sessionKey: workspace.sessionKey,
    files: [{ path: "/tmp/report.md", status: "missing" as const }],
  }));
  const state = { sessions: { statFiles } } as unknown as Host;
  const root = document.createElement("div");
  root.innerHTML =
    '<a class="markdown-file-link" href="#" data-file-path="/tmp/report.md"><code>report.md</code></a>';
  let change!: (scope: string) => void;
  const view = mountRef(() => {
    const [scope, setScope] = pair("workspace");
    change = setScope;
    return markdownBlocksRef(
      () => true,
      (links) => {
        void checkFileLinkAvailability(state, workspace, links, scope());
      },
      scope,
    );
  }, root);
  try {
    await waitForSolid(() => expect(root.querySelector("a")).toBeNull());
    statFiles.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOld = resolve;
        }),
    );
    change("guarded");
    await waitForSolid(() => expect(statFiles).toHaveBeenCalledTimes(2));
    statFiles.mockImplementation(async () => ({
      sessionKey: workspace.sessionKey,
      files: [{ path: "/tmp/report.md", status: "file" }],
    }));
    change("full");
    await waitForSolid(() => expect(statFiles).toHaveBeenCalledTimes(3));
    finishOld({
      sessionKey: workspace.sessionKey,
      files: [{ path: "/tmp/report.md", status: "missing" }],
    });
    await Promise.resolve();
    expect(root.querySelector("a")?.textContent).toBe("report.md");
    expect(root.querySelector("a")?.getAttribute("href")).toBe("#");
  } finally {
    view.unmount();
  }
});

it("rechecks only file links when their availability scope changes", async () => {
  const { MarkdownCodeHighlights } = await import("@ui/components/markdown-code-highlight.ts");
  const sync = vi.spyOn(MarkdownCodeHighlights.prototype, "sync").mockImplementation(() => {});
  const root = document.createElement("div");
  root.innerHTML = `<div class="code-block-wrapper"><div class="code-block-viewport"><code data-code-highlight>x</code></div></div><a data-file-path="a">a</a>`;
  const checked = vi.fn();
  let change!: (scope: string) => void;
  const view = mountRef(() => {
    const [scope, setScope] = pair("workspace");
    change = setScope;
    return markdownBlocksRef(() => true, checked, scope);
  }, root);
  await waitForSolid(() => expect(sync).toHaveBeenCalledOnce());
  change("full");
  await waitForSolid(() => expect(checked).toHaveBeenCalledTimes(2));
  expect(sync).toHaveBeenCalledOnce();
  view.unmount();
});
