import { ChangeDetectionStrategy, Component, input, signal } from "@angular/core";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { notifyBrowserAuthRestored } from "@ui/app/browser-http.ts";
import { cancelStaleChunkRecovery } from "@ui/app/stale-chunk-reload.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { lazyComponent, type LazyComponent } from "../../../shared/content-views/lazy-component";
import { ChatImportBoundary } from "./chat-import-boundary";
import { mountIn, query } from "./testing/mount-card";
import { button, flush, settle } from "./testing/settle";

@Component({
  template: `<button type="button" class="loaded">{{ text() }}</button>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Loaded {
  readonly text = input.required<string>();
}

@Component({
  imports: [ChatImportBoundary],
  template: `
    <app-chat-import-boundary
      [source]="source()"
      [inputs]="{ text: text() }"
      [fallback]="placeholder"
    />
    <ng-template #placeholder
      ><p class="placeholder">Loading {{ text() }}</p></ng-template
    >
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly source = input.required<LazyComponent<unknown>>();
  readonly text = input.required<string>();
}

it("keeps the placeholder current, offers a retry and keeps the element afterwards", async () => {
  const first = createDeferred<typeof Loaded>();
  const second = createDeferred<typeof Loaded>();
  const load = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const source = lazyComponent<Loaded>(load);
  const text = signal("before");
  const { container } = mountIn(Host, { source: () => source, text });
  await settle();
  expect(query(container, ".placeholder")?.textContent).toBe("Loading before");
  text.set("now");
  flush();
  expect(query(container, ".placeholder")?.textContent).toBe("Loading now");

  first.reject(new Error("Synthetic row import failure"));
  await settle();
  expect(query(container, ".placeholder")).toBeNull();
  expect(query(container, '[role="alert"]')).not.toBeNull();
  expect(query(container, "button button")).toBeNull();
  button(container, "Retry").click();
  await settle();
  expect(load).toHaveBeenCalledTimes(2);
  expect(query(container, '[role="alert"]')).toBeNull();
  second.resolve(Loaded);
  await settle();
  const loaded = query(container, ".loaded");
  expect(loaded?.textContent).toBe("now");
  text.set("after");
  flush();
  expect(query(container, ".loaded")).toBe(loaded);
  expect(loaded?.textContent).toBe("after");
});

const stale = () => new TypeError("Failed to fetch dynamically imported module: /a.js");

it("loads the code again when the browser is signed in again", async () => {
  const load = vi.fn().mockRejectedValueOnce(stale()).mockResolvedValue(Loaded);
  const source = lazyComponent<Loaded>(load);
  const { container } = mountIn(Host, { source: () => source, text: () => "row" });
  await settle();
  expect(query(container, '[role="alert"]')).not.toBeNull();
  notifyBrowserAuthRestored();
  await settle();
  expect(query(container, ".loaded")?.textContent).toBe("row");
  notifyBrowserAuthRestored();
  expect(load).toHaveBeenCalledTimes(2);
});

it("asks for the new build once and forgets the request when another view is shown", async () => {
  const fetch = vi.fn(() => new Promise<Response>(() => undefined));
  vi.stubGlobal("fetch", fetch);
  onTestFinished(() => {
    cancelStaleChunkRecovery();
    vi.unstubAllGlobals();
  });
  const load = vi.fn().mockRejectedValue(stale());
  const old = lazyComponent<Loaded>(load);
  const other = lazyComponent<Loaded>(() => Promise.resolve(Loaded));
  const source = signal<LazyComponent<unknown>>(old);
  const { container } = mountIn(Host, { source, text: () => "row" });
  await settle();
  const reload = button(container, "Reload");
  reload.click();
  flush();
  expect(reload.getAttribute("aria-busy")).toBe("true");
  reload.click();
  expect(load).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledOnce();
  source.set(other);
  await settle();
  expect(query(container, '[role="alert"]')).toBeNull();
  expect(query(container, ".loaded")?.textContent).toBe("row");
  expect(load).toHaveBeenCalledOnce();
});
