import { Component, input } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { AttachmentCardHeader } from "./attachment-card-header";
import { AttachmentPreviewChip, type ChipRemoval } from "./attachment-preview-chip";
import { AttachmentRemove } from "./attachment-remove";
import { AttachmentStateCard } from "./attachment-state-card";
import {
  AssistantAttachmentStatusCard,
  OmittedMedia,
  PairingQrNotices,
} from "./attachment-status-card";
import { CompactAttachmentCard } from "./compact-attachment-card";
import { CompactAttachmentFile, type AttachmentFileView } from "./compact-attachment-file";
import { ChatPastedText } from "./pasted-text";
import { eventually, flush, mountView, named, required } from "./testing/attachment-page";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const click = (target: Element) =>
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const withText = (container: Element, text: string) =>
  required(
    [...container.querySelectorAll("*")].findLast(
      (element) => element.textContent?.trim() === text,
    ),
    text,
  );

describe("the row of a file", () => {
  it.each(["document", "audio"] as const)(
    "keeps the download of %s apart from opening, also when its icon leaves",
    (kind) => {
      const onExpand = vi.fn();
      const onDownload = vi.fn();
      const { element } = mountView(CompactAttachmentCard, {
        kind,
        label: "notes.pdf",
        onExpand,
        onDownload,
      });
      const download = named(element, /download/iu);
      const target = required(download.firstElementChild, "the icon");
      download.addEventListener("click", () => target.remove());
      click(target);
      expect(onDownload).toHaveBeenCalledOnce();
      expect(onExpand).not.toHaveBeenCalled();
      click(withText(element, "notes.pdf"));
      expect(onExpand).toHaveBeenCalledOnce();
      click(named(element, /open/iu));
      expect(onExpand).toHaveBeenCalledTimes(2);
    },
  );

  it("updates its link and its name in place", () => {
    const view = mountView(AttachmentCardHeader, {
      kind: "document",
      label: "report.pdf",
      mimeType: "application/pdf",
      sizeBytes: 1024,
      downloadHref: "/report.pdf",
      downloadPending: true,
      downloadPendingFocusable: true,
    });
    const link = required(view.element.querySelector("a"), "the link");
    expect(link.textContent?.trim()).toBe("Download");
    expect(link.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(link.hasAttribute("href")).toBe(false);
    expect(link.getAttribute("aria-disabled")).toBe("true");
    expect(link.tabIndex).toBe(0);
    expect(view.element.textContent).toMatch(/PDF\s*·/u);
    view.set({ downloadPending: false, label: "revised.pdf" });
    expect(view.element.querySelector("a")).toBe(link);
    expect(link.getAttribute("href")).toBe("/report.pdf");
    expect(link.hasAttribute("aria-disabled")).toBe(false);
    expect(link.getAttribute("download")).toBe("revised.pdf");
    expect(view.element.textContent).toContain("revised.pdf");
    expect(view.element.textContent).not.toContain("report.pdf");
  });
});

describe("notices in the place of a file", () => {
  it("offer only what the caller can do", () => {
    const view = mountView(AssistantAttachmentStatusCard, {
      label: "chart.svg",
      badge: "Unavailable",
      reason: "Outside of the allowed folders",
    });
    expect(view.element.querySelector("button, a")).toBeNull();
    const onAllow = vi.fn();
    const onRetry = vi.fn();
    view.set({ onRetry, retryTarget: "chart.svg" });
    named(view.element, "Retry chart.svg").click();
    expect(onRetry).toHaveBeenCalledOnce();
    view.set({ onAllow });
    named(view.element, /allow/iu).click();
    expect(onAllow).toHaveBeenCalledOnce();
    expect(view.element.querySelectorAll("button")).toHaveLength(1);
  });

  it("tell what was left out of a message", () => {
    const omitted = mountView(OmittedMedia, {
      items: [
        { type: "omitted_media", media: { kind: "image", sizeBytes: 3 * 1024 * 1024 } },
        { type: "omitted_media", media: { kind: "image" } },
      ],
    });
    const cards = omitted.element.querySelectorAll(".chat-assistant-attachment-card");
    expect(cards).toHaveLength(2);
    expect(cards[0]?.textContent).toContain("3.0 MB");
    const codes = mountView(PairingQrNotices, { count: 2 });
    expect(codes.element.children).toHaveLength(2);
  });

  it("keep the place of a preview while it loads and when it failed", () => {
    const onRetry = vi.fn();
    const view = mountView(AttachmentStateCard, {
      kind: "document",
      label: "notes.pdf",
      imagePreview: false,
      downloadPending: true,
    });
    const skeleton = () => view.element.querySelector("app-attachment-preview-skeleton");
    expect(skeleton()).not.toBeNull();
    view.set({ downloadPending: false, error: "Could not load", onRetry });
    expect(skeleton()).toBeNull();
    expect(view.element.textContent).toContain("Could not load");
    named(view.element, /retry/iu).click();
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

describe("chips and tiles", () => {
  it("remove once, and not while disabled", () => {
    @Component({
      imports: [AttachmentRemove],
      template: `<app-attachment-remove label="Remove" [disabled]="off()" (click)="removed()" />`,
    })
    class Page {
      readonly off = input(false);
      readonly removed = vi.fn();
    }
    const page = mountView(Page, {});
    const remove = named(page.element, "Remove") as HTMLButtonElement;
    const { removed } = page.fixture.componentInstance;
    remove.click();
    expect(removed).toHaveBeenCalledOnce();
    page.set({ off: true });
    remove.click();
    click(required(remove.firstElementChild, "the icon"));
    expect(removed).toHaveBeenCalledOnce();
  });

  it("name a chip and remove it", () => {
    const onRemove = vi.fn();
    const removal: ChipRemoval = { label: "Remove context", disabled: false, onRemove };
    const view = mountView(AttachmentPreviewChip, {
      icon: iconData.fileText,
      label: "Current page",
      removal,
    });
    named(view.element, "Remove context").click();
    expect(onRemove).toHaveBeenCalledOnce();
    expect(view.element.textContent).toContain("Current page");
  });

  it("show the first picture of a video, and how far it is made smaller", async () => {
    const poster = Promise.withResolvers<string | null>();
    const video: AttachmentFileView = {
      name: "clip.mp4",
      family: "video",
      detail: "MP4 · 2 MB",
      poster: () => poster.promise,
    };
    const view = mountView(CompactAttachmentFile, { file: video });
    const image = () => view.element.querySelector("img");
    expect(image()).toBeNull();
    expect(view.element.textContent).toContain("MP4 · 2 MB");
    poster.resolve("blob:poster");
    await eventually(() => expect(image()?.getAttribute("src")).toBe("blob:poster"));
    view.set({ videoPreparation: { state: "compressing", progress: 0.4 } });
    expect(image()).toBeNull();
    expect(view.element.querySelector("circle[pathLength]")?.getAttribute("stroke-dasharray")).toBe(
      "40 100",
    );
    view.set({ videoPreparation: { state: "error" } });
    expect(view.element.querySelector(".chat-attachment-video__placeholder--error")).not.toBeNull();
  });

  it("open a file from its name and from its tile", () => {
    const onOpen = vi.fn();
    const { element } = mountView(CompactAttachmentFile, {
      file: { name: "notes.txt", family: "text", detail: "TXT" },
      onOpen,
    });
    named(element, "notes.txt").click();
    expect(onOpen).toHaveBeenCalledOnce();
    click(withText(element, "TXT"));
    expect(onOpen).toHaveBeenCalledTimes(2);
  });
});

describe("a pasted text", () => {
  function pendingFetch() {
    const requests: {
      signal: AbortSignal;
      resolve(response: Response): void;
      reject(error: unknown): void;
    }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((_src, init) => {
        const { promise, resolve, reject } = Promise.withResolvers<Response>();
        requests.push({ signal: required(init?.signal, "a signal"), resolve, reject });
        return promise;
      }),
    );
    onTestFinished(() =>
      requests.forEach(({ reject }) => reject(new DOMException("Test finished", "AbortError"))),
    );
    return requests;
  }
  const paste = (inputs: Record<string, unknown>) => {
    const view = mountView(ChatPastedText, inputs);
    const find = () => view.element.querySelector<HTMLElement>(".chat-attachment-thumb");
    return { ...view, find, chip: required(find(), "the chip") };
  };
  const text = (element: Element) => element.textContent?.trim();

  it.each(["src", "sizeBytes", "scope"] as const)(
    "ends its reading when %s changes and with the message",
    async (field) => {
      const requests = pendingFetch();
      const view = paste({ src: "/paste.txt", scope: "first", sizeBytes: 20 });
      const { chip } = view;
      chip.focus();
      view.set({ [field]: { src: "/next.txt", sizeBytes: 30, scope: "second" }[field] });
      expect(requests.map(({ signal }) => signal.aborted)).toEqual([true, false]);
      expect(text(chip)).toBe("Pasted text");
      requests[0]?.resolve(new Response("Outdated excerpt"));
      await flush();
      expect(text(chip)).toBe("Pasted text");
      requests[1]?.resolve(new Response("# Current **excerpt**"));
      await eventually(() => expect(text(chip)).toBe("Current excerpt"));
      expect(view.find()).toBe(chip);
      expect(document.activeElement).toBe(chip);
      const onOpen = vi.fn();
      view.set({ onOpen });
      expect(requests).toHaveLength(2);
      chip.click();
      expect(onOpen).toHaveBeenCalledOnce();
      view.set({ src: "/pending.txt" });
      expect(text(chip)).toBe("Pasted text");
      expect(requests).toHaveLength(3);
      view.remove();
      expect(requests[2]?.signal.aborted).toBe(true);
    },
  );

  it("stays usable without an address and after a failure", async () => {
    const requests = pendingFetch();
    const onOpen = vi.fn();
    const view = paste({ scope: "first", onOpen });
    expect(requests).toHaveLength(0);
    expect(text(view.chip)).toBe("Pasted text");
    view.chip.click();
    view.set({ src: "/unavailable.txt" });
    requests[0]?.reject(new Error("Unavailable excerpt"));
    await flush();
    expect(view.find()).toBe(view.chip);
    expect(text(view.chip)).toBe("Pasted text");
    expect(view.element.querySelector("[role=alert]")).toBeNull();
    view.chip.click();
    expect(onOpen).toHaveBeenCalledTimes(2);
  });
});
