import { TestBed } from "@angular/core/testing";
import type { FileReaderDownload } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { afterEach, expect, it, vi } from "vitest";
import { toastRecorder } from "../../../pages/chat/composer-state/testing/composer-page";
import { mountView } from "../players/testing/player-page";
import { FileDownloadButton } from "./file-download-button";
import { eventually } from "./testing/preview-page";

const saved = { url: "/api/artifacts/download/connection/ticket", filename: "report.md" };

afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

function open(inputs: Record<string, unknown> = {}) {
  const bytes = Promise.withResolvers<FileReaderDownload | null>();
  const download = vi.fn((_signal: AbortSignal) => bytes.promise);
  const save = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  const view = mountView(FileDownloadButton, { scopeKey: "reader", download, ...inputs });
  return { ...view, bytes, download, save, button: view.element.querySelector("button")! };
}

it("shows its progress, ignores a second click and can try again", async () => {
  const toasts = toastRecorder();
  const page = open({ showLabel: true });
  page.download.mockReturnValueOnce(page.bytes.promise).mockResolvedValue(saved);
  expect(page.button.getAttribute("aria-label")).toBe("Download file");
  expect(page.button.textContent).toContain("Download");
  page.button.click();
  page.button.click();
  TestBed.tick();
  expect(page.button.disabled).toBe(true);
  expect(page.button.getAttribute("aria-label")).toBe("Downloading…");
  expect(page.button.textContent).toContain("Downloading…");
  expect(page.download).toHaveBeenCalledOnce();
  page.bytes.reject(new Error("Download unavailable"));
  await eventually(() => expect(page.button.disabled).toBe(false));
  expect(toasts()).toEqual([
    expect.objectContaining({
      severity: "error",
      message: expect.stringContaining("Download unavailable"),
    }),
  ]);
  expect(page.save).not.toHaveBeenCalled();
  page.button.click();
  await eventually(() => expect(page.save).toHaveBeenCalledOnce());
});

it("does not open the row around it", async () => {
  const outside = vi.fn();
  const release = vi.fn();
  const page = open({ onDownloadStart: () => release, buttonClass: "session-row__download" });
  page.element.addEventListener("click", outside);
  expect(page.button.classList).toContain("session-row__download");
  page.button.click();
  expect(outside).not.toHaveBeenCalled();
  expect(page.download).toHaveBeenCalledOnce();
  page.remove();
  expect(page.download.mock.calls[0]?.[0].aborted).toBe(true);
  expect(release).toHaveBeenCalledOnce();
  page.bytes.resolve(saved);
  await page.bytes.promise;
  expect(page.save).not.toHaveBeenCalled();
});

it("does not save a file of an earlier connection", async () => {
  const page = open();
  page.button.click();
  TestBed.tick();
  expect(page.button.getAttribute("aria-busy")).toBe("true");
  page.set({ scopeKey: "reader:2" });
  page.bytes.resolve(saved);
  await eventually(() => expect(page.button.disabled).toBe(false));
  expect(page.save).not.toHaveBeenCalled();
});

it("can be disabled", () => {
  const page = open({ disabled: true });
  expect(page.button.disabled).toBe(true);
  page.button.click();
  expect(page.download).not.toHaveBeenCalled();
});
