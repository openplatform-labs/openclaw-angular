import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ARTIFACT_DOWNLOAD_TTL_MS } from "@openclaw/gateway-protocol/artifact-download";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { FilePreviewSource } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { previewOwner } from "../../media/previews/testing/preview-page";
import { createWorkspaceAudio } from "./workspace-audio";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const first = { url: "/api/artifacts/download/audio/first", filename: "sample.mp3" };
const renewed = { ...first, url: "/api/artifacts/download/audio/renewed" };
const refused = (retryable: boolean, retryAfterMs?: number) =>
  new GatewayRequestError({
    code: "UNAVAILABLE",
    message: "Gateway busy",
    retryable,
    ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
  });

function mount(download: FilePreviewSource["download"]) {
  const owner = previewOwner();
  const file = signal<FilePreviewSource | null>({ path: first.filename, download });
  const audio = createWorkspaceAudio(file, { injector: owner.injector });
  TestBed.tick();
  return { ...owner, file, audio };
}

it("keeps the address through its expiry and a failed renewal", async () => {
  // Renewal uses elapsed time, so a wrong clock of this computer does not matter.
  vi.setSystemTime(Date.now() + ARTIFACT_DOWNLOAD_TTL_MS - 1_000);
  const download = vi
    .fn(async (_signal: AbortSignal) => renewed)
    .mockResolvedValueOnce(first)
    .mockRejectedValueOnce(refused(true, 8_000));
  const { audio } = mount(download);
  expect(audio()).toEqual({ status: "loading" });
  await vi.advanceTimersByTimeAsync(0);
  expect(audio()).toEqual({ status: "ready", url: first.url });
  await vi.advanceTimersByTimeAsync(ARTIFACT_DOWNLOAD_TTL_MS - 30_001);
  expect(download).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(download).toHaveBeenCalledTimes(2);
  expect(audio()).toEqual({ status: "ready", url: first.url });
  await vi.advanceTimersByTimeAsync(7_999);
  expect(download).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(audio()).toEqual({ status: "ready", url: renewed.url });
  download.mockRejectedValueOnce(refused(false));
  await vi.advanceTimersByTimeAsync(ARTIFACT_DOWNLOAD_TTL_MS * 2);
  expect(download).toHaveBeenCalledTimes(4);
  expect(audio()).toEqual({ status: "ready", url: renewed.url });
});

it("reports a first request that fails, and a file that is gone", async () => {
  const failure = refused(true);
  const page = mount(async () => {
    throw failure;
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(page.audio()).toEqual({ status: "failed", error: failure });
  page.file.set({ path: "gone.mp3", download: async () => null });
  TestBed.tick();
  await vi.advanceTimersByTimeAsync(0);
  expect(page.audio()).toEqual({ status: "unavailable" });
  page.file.set(null);
  expect(page.audio()).toBeNull();
});

it("does not play an address outside the allowed kinds", async () => {
  const { audio } = mount(async () => ({ url: "javascript:alert(1)", filename: "a.mp3" }));
  await vi.advanceTimersByTimeAsync(0);
  expect(audio()).toEqual({ status: "unavailable" });
});

it("stops renewing when its owner is destroyed", async () => {
  const download = vi.fn(async (_signal: AbortSignal) => first);
  const { close } = mount(download);
  await vi.advanceTimersByTimeAsync(0);
  close();
  expect(download.mock.calls[0]![0].aborted).toBe(true);
  await vi.advanceTimersByTimeAsync(ARTIFACT_DOWNLOAD_TTL_MS * 2);
  expect(download).toHaveBeenCalledOnce();
});
