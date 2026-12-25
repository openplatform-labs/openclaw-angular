import { inputBinding, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ChatDetailsOutputs } from "@ui/pages/chat/components/chat-details-types.ts";
import type { SessionWorkspaceArtifacts } from "@ui/pages/chat/components/chat-session-workspace-types.ts";
import { expect, it, vi } from "vitest";
import { eventually } from "../../media/previews/testing/preview-page";
import { ChatOutputsDesktop, ChatOutputsMobile } from "./chat-outputs-view";
import { mountView } from "./testing/workspace-views";

it.each([
  ["desktop", ChatOutputsDesktop],
  ["mobile", ChatOutputsMobile],
] as const)("keeps the focused row through a failed refresh and a retry (%s)", async (_, view) => {
  const owner: SessionWorkspaceArtifacts = {
    items: [{ id: "report", title: "Report.txt", type: "file", download: { mode: "bytes" } }],
    resolved: true,
    loaded: true,
    loading: false,
    error: null,
  };
  let complete = () => {};
  const retry = vi.fn(() => {
    owner.readResult = new Promise<void>((resolve) => {
      complete = resolve;
    });
    owner.loading = true;
    owner.error = null;
    draw();
  });
  const read = (): Omit<ChatDetailsOutputs, "renderArtifactIcon" | "renderViewAllIcon"> => ({
    artifacts: owner.items,
    artifactRead: owner,
    artifactsError: owner.error,
    dashboard: null,
    dashboardError: null,
    onOpenArtifact() {},
    onRetryArtifacts: retry,
    onViewAll() {},
  });
  const outputs = signal(read());
  function draw() {
    outputs.set(read());
    TestBed.tick();
  }
  const page = mountView<unknown>(view, [inputBinding("outputs", outputs)]);
  TestBed.tick();
  const status = () => page.element.querySelector("[role=status]")?.textContent;
  const row = page.button("Report.txt");
  row.focus();
  retry();
  await eventually(() => expect(status()).toContain("Updating"));
  owner.loading = false;
  owner.error = "Files refresh failed";
  complete();
  draw();
  await eventually(() => expect(status()).toContain("Files refresh failed"));
  expect(page.button("Report.txt")).toBe(row);
  expect(document.activeElement).toBe(row);
  page.button(/^Retry /).click();
  expect(retry).toHaveBeenCalledTimes(2);
  expect(page.button("Report.txt")).toBe(row);
  owner.loading = false;
  complete();
  draw();
  await eventually(() => expect(status()).toBeUndefined());
  expect(page.button("Report.txt")).toBe(row);
  expect(document.activeElement).toBe(row);
});
