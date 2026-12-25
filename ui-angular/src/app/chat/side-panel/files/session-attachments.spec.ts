import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type {
  TranscriptAttachmentEntry,
  TranscriptAttachments,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import type { SessionWorkspaceArtifacts } from "@ui/pages/chat/components/chat-session-workspace-types.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { eventually } from "../../media/previews/testing/preview-page";
import { createChatOutputs, outputNameParts, type ChatOutputsInput } from "./chat-outputs";
import {
  createTranscriptAttachmentsView,
  describeTranscriptAttachment,
} from "./transcript-attachments";

const image = (url: string, patch: Partial<TranscriptAttachmentEntry> = {}) =>
  ({
    kind: "image",
    key: url,
    label: "image.png",
    image: { url, fileName: "image.png" },
    options: {},
    onOpenSidebar: () => {},
    ...patch,
  }) as TranscriptAttachmentEntry;

const attachments = (patch: Partial<TranscriptAttachments> = {}): TranscriptAttachments => {
  const value: TranscriptAttachments = {
    pairingQrExpirations: [],
    refresh: () => value,
    entries: [],
    coverage: "complete",
    loading: false,
    omittedMedia: false,
    ...patch,
  };
  return value;
};

describe("attachments of the conversation", () => {
  it("name the actions of repeated files after their row", () => {
    const showMessage = vi.fn();
    const [first, second] = [1, 2].map((index) =>
      describeTranscriptAttachment(
        image(`/${index}.png`, { occurrence: { index, count: 2 }, onShowMessage: showMessage }),
      ),
    );
    expect(first).toMatchObject({
      name: "image.png (1 of 2)",
      parts: { stem: "image", extension: ".png" },
      position: "1 of 2",
      image: true,
      mimeType: "image/png",
      captioned: true,
    });
    expect(second!.commands.retryLabel).toBe("Retry image.png (2 of 2)");
    second!.commands.showMessage!.run();
    expect(showMessage).toHaveBeenCalledOnce();
    const unnamed = describeTranscriptAttachment(
      image("data:image/png;base64,AA==", { image: { url: "data:image/png;base64,AA==" } }),
    );
    expect(unnamed).toMatchObject({ captioned: false, position: null, name: "image.png" });
    expect(unnamed.commands.showMessage).toBeNull();
  });

  it("say when the list is incomplete", () => {
    const source = signal<TranscriptAttachments | null>(null);
    const view = createTranscriptAttachmentsView(source, () => "", {
      injector: createPageInjector(),
    });
    const notice = (patch: Partial<TranscriptAttachments>) => {
      source.set(attachments(patch));
      return view.notice();
    };
    expect(view.notice()).toBeNull();
    expect(notice({})).toBeNull();
    expect(notice({ error: "History failed", loading: true })).toEqual({
      message: "History failed",
      error: true,
    });
    const messages = [
      notice({ loading: true }),
      notice({ coverage: "unknown" }),
      notice({ coverage: "partial" }),
    ].map((value) => value?.message);
    expect(new Set(messages).size).toBe(3);
    expect(notice({ omittedMedia: true })?.message).toBe(messages[2]);
  });

  describe("with a pairing code", () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it("are read again when it expires, but only while they are shown", async () => {
      const mediaOwner = {};
      const refresh = vi.fn(() => attachments({ entries: [image("/expired.png")] }));
      const code = (key: string) =>
        attachments({
          mediaOwner,
          refresh,
          entries: [image("/code.png")],
          pairingQrExpirations: [{ messageKey: key, nextPairingQrExpiresAt: Date.now() + 1_000 }],
        });
      const source = signal<TranscriptAttachments | null>(code("shown"));
      const view = createTranscriptAttachmentsView(source, () => "", {
        injector: createPageInjector(),
      });
      TestBed.tick();
      expect(view.entries().map(({ key }) => key)).toEqual(["/code.png"]);
      await vi.advanceTimersByTimeAsync(1_500);
      TestBed.tick();
      expect(view.entries().map(({ key }) => key)).toEqual(["/expired.png"]);
      expect(refresh).toHaveBeenCalled();

      refresh.mockClear();
      source.set(code("hidden"));
      TestBed.tick();
      source.set(null);
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(1_500);
      TestBed.tick();
      expect(view.entries()).toEqual([]);
      expect(refresh).not.toHaveBeenCalled();
    });
  });

  it("match a query", () => {
    const query = signal("");
    const view = createTranscriptAttachmentsView(
      () => attachments({ entries: [image("/a.png"), image("/b.png", { label: "Plan.pdf" })] }),
      query,
      { injector: createPageInjector() },
    );
    expect(view.entries()).toHaveLength(2);
    query.set("plan");
    expect(view.entries().map(({ label }) => label)).toEqual(["Plan.pdf"]);
  });
});

describe("outputs of a session", () => {
  const artifact = (id: string) => ({
    id,
    title: `${id}.txt`,
    type: "file",
    download: { mode: "bytes" as const },
  });
  const readOwner = (): SessionWorkspaceArtifacts => ({
    items: [artifact("Report")],
    resolved: true,
    loaded: true,
    loading: false,
    error: null,
  });
  const input = (patch: Partial<ChatOutputsInput> = {}): ChatOutputsInput => ({
    artifacts: [artifact("Report")],
    artifactsError: null,
    dashboard: null,
    dashboardError: null,
    onOpenArtifact: vi.fn(),
    ...patch,
  });

  it.each(["desktop", "mobile"] as const)(
    "keep their rows through a failed refresh and a retry (%s)",
    async (presentation) => {
      const owner = readOwner();
      let complete = () => {};
      const retry = vi.fn(() => {
        const read = Promise.withResolvers<void>();
        complete = () => read.resolve();
        Object.assign(owner, { readResult: read.promise, loading: true, error: null });
        draw();
      });
      const read = () =>
        input({
          artifacts: owner.items,
          artifactRead: owner,
          artifactsError: owner.error,
          onRetryArtifacts: retry,
          onViewAll: () => {},
        });
      const source = signal(read());
      const draw = () => source.set(read());
      const outputs = createChatOutputs(source, {
        injector: createPageInjector(),
        presentation: () => presentation,
      });
      TestBed.tick();
      const names = () => outputs.files().map(({ name }) => name);
      expect(names()).toEqual(["Report.txt"]);
      retry();
      TestBed.tick();
      expect(outputs.filesStatus()).toMatchObject({
        kind: "pending",
        message: expect.stringContaining("Updating"),
      });
      expect(names()).toEqual(["Report.txt"]);
      Object.assign(owner, { loading: false, error: "Files refresh failed" });
      complete();
      draw();
      await eventually(() =>
        expect(outputs.filesStatus()).toMatchObject({
          kind: "failed",
          message: "Files refresh failed",
        }),
      );
      expect(names()).toEqual(["Report.txt"]);
      const failed = outputs.filesStatus();
      if (failed?.kind !== "failed") {
        throw new Error("Expected a failure");
      }
      failed.retry!();
      TestBed.tick();
      expect(retry).toHaveBeenCalledTimes(2);
      expect(names()).toEqual(["Report.txt"]);
      owner.loading = false;
      complete();
      draw();
      await eventually(() => expect(outputs.filesStatus()).toBeNull());
      expect(names()).toEqual(["Report.txt"]);
    },
  );

  it("start with a placeholder in another session", async () => {
    const first = readOwner();
    const source = signal(input({ artifactRead: first }));
    const outputs = createChatOutputs(source, { injector: createPageInjector() });
    TestBed.tick();
    expect(outputs.files()).toHaveLength(1);
    const pending = Promise.withResolvers<void>();
    source.set(input({ artifactRead: { ...readOwner(), readResult: pending.promise } }));
    TestBed.tick();
    expect(outputs.files()).toEqual([]);
    expect(outputs.filesStatus()?.kind).toBe("pending");
    pending.resolve();
    await eventually(() => expect(outputs.files()).toHaveLength(1));
  });

  it("show at most four rows on the desktop and all of them on the phone", () => {
    const onViewAll = vi.fn();
    const onOpen = vi.fn();
    const onOpenArtifact = vi.fn();
    const presentation = signal<"desktop" | "mobile">("desktop");
    const source = signal(
      input({
        artifacts: ["a", "b", "c", "d", "e"].map(artifact),
        dashboard: { title: "Sales", onOpen },
        onOpenArtifact,
        onViewAll,
      }),
    );
    const outputs = createChatOutputs(source, { injector: createPageInjector(), presentation });
    expect(outputs.files().map(({ name }) => name)).toEqual(["a.txt", "b.txt", "c.txt"]);
    outputs.viewAll()!.open();
    outputs.dashboard()!.open();
    outputs.files()[1]!.open();
    expect(onViewAll).toHaveBeenCalledOnce();
    expect(onOpen).toHaveBeenCalledOnce();
    expect(onOpenArtifact).toHaveBeenCalledExactlyOnceWith("b");
    presentation.set("mobile");
    expect(outputs.files()).toHaveLength(5);
    expect(outputs.viewAll()).toBeNull();
    source.set(input({ artifacts: [] }));
    expect(outputs.empty()).not.toBeNull();
    expect(outputs.visible()).toBe(true);
    presentation.set("desktop");
    expect(outputs.empty()).toBeNull();
    expect(outputs.visible()).toBe(false);
  });

  it("report the dashboard on its own", () => {
    const onRetryDashboard = vi.fn();
    const source = signal(input({ dashboard: undefined }));
    const outputs = createChatOutputs(source, { injector: createPageInjector() });
    expect(outputs.dashboardStatus()?.kind).toBe("pending");
    source.set(input({ dashboardError: "Board offline", onRetryDashboard }));
    const failed = outputs.dashboardStatus();
    expect(failed).toMatchObject({ kind: "failed", message: "Board offline" });
    expect(outputs.filesStatus()).toBeNull();
    if (failed?.kind === "failed") {
      failed.retry!();
    }
    expect(onRetryDashboard).toHaveBeenCalledOnce();
  });

  it("cut a long name so that its end stays whole", () => {
    const name = "quarterly-report-for-the-board.xlsx";
    const { head, tail } = outputNameParts(name);
    expect(head + tail).toBe(name);
    expect(tail).toBe("he-board.xlsx");
    const family = "👨‍👩‍👧‍👦";
    const split = outputNameParts(`${family.repeat(3)}.md`);
    expect(split.head.length % family.length).toBe(0);
    expect(outputNameParts("a.md")).toEqual({ head: "", tail: "a.md" });
  });
});
