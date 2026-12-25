import type { Provider } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { SessionsDiffResult } from "@openclaw/gateway-protocol";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { beforeEach, onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import { stubResize } from "../../files/testing/layout";
import { flush, waitFor } from "../../../tools/cards/testing/settle";
import type { SessionDiffProps } from "../session-diff-model";
import { SessionDiffPanel } from "../session-diff-panel";

export { flush, waitFor } from "../../../tools/cards/testing/settle";

export const PREFERENCES_KEY = "openclaw.control.sessionDiff.v1";

/** What jsdom lacks. Call it once at the top of a spec. */
export function prepareDiffPage(): void {
  prepareJsdomForCarbon();
  prepareJsdomForPopovers();
  beforeEach(() => {
    stubResize();
    // In tests ui/src only uses a storage that a test put there.
    vi.stubGlobal("localStorage", createStorageMock());
  });
}

/** Test support only. A review without a gateway, as its owner draws it before anything is known. */
export function mountPanel(initial: Partial<SessionDiffProps> = {}, providers: Provider[] = []) {
  TestBed.configureTestingModule({ providers });
  const fixture = TestBed.createComponent(SessionDiffPanel);
  const panel: HTMLElement = fixture.nativeElement;
  const update = (patch: Partial<SessionDiffProps>) => {
    for (const [name, value] of Object.entries(patch)) {
      fixture.componentRef.setInput(name, value);
    }
    flush();
  };
  update({
    owner: null,
    execNode: null,
    loader: null,
    loadFileText: null,
    openFile: null,
    revealFile: null,
    ...initial,
  });
  document.body.append(panel);
  fixture.autoDetectChanges();
  let isOpen = true;
  const unmount = () => {
    if (isOpen) {
      isOpen = false;
      fixture.destroy();
      panel.remove();
    }
  };
  onTestFinished(unmount);

  const find = (selector: string) => panel.querySelector<HTMLElement>(selector);
  const get = (selector: string): HTMLElement => {
    const element = find(selector);
    if (!element) {
      throw new Error(`Nothing matches ${selector}.`);
    }
    return element;
  };
  const click = (selector: string) => {
    get(selector).click();
    flush();
  };
  return {
    panel,
    update,
    unmount,
    find,
    get,
    click,
    all: (selector: string) => [...panel.querySelectorAll<HTMLElement>(selector)],
    /** Waits until no read runs. */
    settled: () =>
      waitFor(() => {
        if (get(".session-diff").getAttribute("aria-busy") !== "false") {
          throw new Error("The review still loads.");
        }
      }),
    /** Opens a menu and presses one of its rows. */
    async choose(trigger: string, value: string): Promise<void> {
      click(trigger);
      const row = `.session-diff-menu__surface button[data-value="${value}"]`;
      await waitFor(() => void get(row));
      click(row);
    },
  };
}

export type DiffPage = ReturnType<typeof mountPanel>;

export function result(branch: string): SessionsDiffResult {
  return {
    sessionKey: "agent:main:test",
    branch,
    baseRef: "main",
    files: [],
    additions: 0,
    deletions: 0,
  };
}

export const SNAPSHOT_PATCH = [
  "--- a/example.txt",
  "+++ b/example.txt",
  "@@ -3 +3 @@",
  "-before",
  "+snapshot line",
].join("\n");

export const FRESH_PATCH = [
  "--- a/example.txt",
  "+++ b/example.txt",
  "@@ -1,3 +1,3 @@",
  " fresh gap edit",
  " context",
  "-before",
  "+fresh snapshot line",
].join("\n");

export function fileResult(patch: string, path = "example.txt"): SessionsDiffResult {
  return {
    sessionKey: "agent:main:test",
    branch: "feature/test",
    baseRef: "main",
    files: [{ path, status: "modified", additions: 1, deletions: 1, patch }],
    additions: 1,
    deletions: 1,
  };
}

export function namedFileResult(paths: readonly string[]): SessionsDiffResult {
  return {
    ...fileResult(SNAPSHOT_PATCH),
    files: paths.flatMap((path) => fileResult(SNAPSHOT_PATCH, path).files),
    additions: paths.length,
    deletions: paths.length,
  };
}

/** For a test that controls the time: draws, lets it pass, and draws what came of it. */
export async function advance(ms: number): Promise<void> {
  flush();
  await vi.advanceTimersByTimeAsync(ms);
  flush();
  await vi.advanceTimersByTimeAsync(0);
  flush();
}
