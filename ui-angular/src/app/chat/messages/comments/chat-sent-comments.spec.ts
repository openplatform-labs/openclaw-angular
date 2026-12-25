import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type {
  AttachmentItem,
  ImageRenderOptions,
} from "@ui/pages/chat/components/chat-message-media.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { AssistantAttachments } from "../../media/attachments/message-attachments";
import {
  eventually,
  file,
  flush,
  managedSource,
  mountView,
  stubFetch,
  stubViewport,
} from "../../media/attachments/testing/attachment-page";
import { SentCommentAttachments } from "./chat-sent-comments";

/**
 * Port of the comments in ui/src/pages/chat/components/chat-message-media-solid.test.tsx,
 * chat-message-attachment-admission.test.ts and chat-message-markdown.test.tsx.
 */
prepareJsdomForPopovers();

@Component({
  selector: "app-test-sent-comments",
  imports: [AssistantAttachments, SentCommentAttachments],
  template: `
    <app-assistant-attachments
      [attachments]="attachments()"
      [options]="options()"
      [inlinePlayback]="false"
      [inlineComments]="inline()"
      [sentComments]="comments"
    />
    <ng-template #comments let-sent>
      <openclaw-chat-sent-comments
        [comments]="sent.comments"
        [inline]="sent.inline"
        [options]="sent.options"
        [resolve]="sent.resolve"
        [fallback]="sent.fallback"
      />
    </ng-template>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SentPage {
  readonly attachments = input.required<AttachmentItem[]>();
  readonly options = input<ImageRenderOptions>({});
  readonly inline = input(true);
}

let viewport: ReturnType<typeof stubViewport>;
beforeEach(() => {
  viewport = stubViewport();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const payload = (text: string, comment = "") =>
  [
    `Selected text:\n${text}`,
    ...(comment ? [`User comment:\n${comment}`] : []),
    `Source session: agent:main:fixture\nSelected text UTF-16 length: ${text.length}\nDOM text UTF-16 range: [0, ${text.length})`,
  ].join("\n\n");
const response = (text: string) => new Response(payload(text));
const commentAt = (url: string, extra: Partial<AttachmentItem["attachment"]> = {}) =>
  file(url, "selection-comment.txt", "text/plain", extra);
const commentOptions: ImageRenderOptions = {
  sessionKey: "agent:main:first",
  authToken: "test-token",
  policyKey: "first-policy",
  connectionEpoch: 1,
  messageSendId: "same-send",
};

function stubResponses(responses: (Response | Promise<Response>)[]) {
  const waiting = [...responses];
  return stubFetch(() => waiting.shift() ?? Response.json({ available: false, retryable: false }));
}

function mountComments(
  attachments: AttachmentItem[],
  inline = true,
  options: ImageRenderOptions = commentOptions,
) {
  const page = mountView(SentPage, { attachments, inline, options });
  document.body.append(page.element);
  onTestFinished(() => page.remove());
  const selected = () =>
    [...page.element.querySelectorAll(".chat-sent-comments-inline__selection")].map(
      (element) => element.textContent,
    );
  const chip = () => page.element.querySelector<HTMLElement>(".chat-selection-annotations__chip");
  return { ...page, selected, chip };
}

describe("sent comments", () => {
  it.each([
    { retirement: "replacement", inline: false },
    { retirement: "removal", inline: true },
  ])(
    "are shown independently, and stale reads end on $retirement (inline: $inline)",
    async ({ retirement, inline }) => {
      const first = Promise.withResolvers<Response>();
      const second = Promise.withResolvers<Response>();
      const fetches = stubResponses([first.promise, second.promise]);
      const comments = ["first", "second"].map((name) =>
        commentAt(`/__openclaw__/fixtures/${retirement}-${name}.txt`),
      );
      const view = mountComments(comments, inline, {});
      if (!inline) {
        await flush();
        expect(fetches).not.toHaveBeenCalled();
        expect(view.chip()?.textContent.trim()).toBe("2 comments");
        view.chip()!.focus();
      }
      await eventually(() => expect(fetches).toHaveBeenCalledTimes(2));
      second.resolve(response("second source"));
      await eventually(() => expect(view.element.textContent).toContain("second source"));
      expect(view.element.textContent).toContain("Loading");
      const selection = view.element.querySelector("blockquote button");
      expect(selection?.textContent).toBe(inline ? "second source" : undefined);
      const { signal } = fetches.mock.calls[0]![1]!;
      view.set({ attachments: comments.slice(), inline });
      await flush();
      expect(view.element.querySelector("blockquote button")).toBe(selection);
      expect(fetches).toHaveBeenCalledTimes(2);
      expect(signal?.aborted).toBe(false);
      if (retirement === "replacement") {
        view.set({ attachments: [] });
      } else {
        view.remove();
      }
      expect(signal?.aborted).toBe(true);
      first.resolve(response("first source"));
      await flush();
      expect(view.element.textContent).not.toContain("first source");
    },
  );

  it.each([
    ["session", { sessionKey: "agent:main:second" }],
    ["auth", { authToken: "replacement-token" }],
    ["policy", { policyKey: "second-policy" }],
    ["connection", { connectionEpoch: 2 }],
    ["send", { messageSendId: "another-send" }],
  ] as const)("clears the previous annotation when %s changes", async (name, changed) => {
    const pending = Promise.withResolvers<Response>();
    const fetches = stubResponses([response("Original passage"), pending.promise]);
    const items = [commentAt(`blob:scope-${name}`)];
    let view = mountComments(items);
    await eventually(() => expect(view.element.textContent).toContain("Original passage"));
    view.remove();
    view = mountComments(items);
    await eventually(() => expect(view.element.textContent).toContain("Original passage"));
    expect(fetches).toHaveBeenCalledTimes(1);
    view.set({ options: { ...commentOptions, ...changed } });
    await eventually(() => expect(fetches).toHaveBeenCalledTimes(2));
    expect(view.element.textContent).not.toContain("Original passage");
    view.remove();
    pending.resolve(response("Replacement passage"));
  });

  it.each(["denied", "oversized"])(
    "clears a retained annotation when its replacement is %s",
    async (reason) => {
      const fetches = stubResponses([response("Original passage")]);
      const url = `blob:annotation-${reason}`;
      const view = mountComments([commentAt(url)]);
      await eventually(() => expect(view.element.textContent).toContain("Original passage"));
      view.set({
        attachments: [
          reason === "denied"
            ? commentAt("media://inbound/denied.txt")
            : commentAt(url, { sizeBytes: 256 * 1024 + 1 }),
        ],
      });
      await flush();
      if (reason === "denied") {
        expect(fetches).toHaveBeenCalledOnce();
        viewport.in(view.element).show();
      }
      await eventually(() =>
        expect(view.element.querySelector("app-message-attachment")).not.toBeNull(),
      );
      expect(view.element.textContent).not.toContain("Original passage");
      expect(fetches).toHaveBeenCalledTimes(reason === "denied" ? 2 : 1);
    },
  );

  it("keep what is read until the saved copy arrives, and clear the old set on removal", async () => {
    const firstRead = Promise.withResolvers<Response>();
    const secondRead = Promise.withResolvers<Response>();
    const fetches = stubResponses([
      response("First passage"),
      response("Second passage"),
      firstRead.promise,
      secondRead.promise,
      new Promise<Response>(() => undefined),
    ]);
    const indexes = [0, 1];
    const view = mountComments(indexes.map((index) => commentAt(`blob:local-comment-${index}`)));
    await eventually(() => expect(view.selected()).toEqual(["First passage", "Second passage"]));
    const canonical = indexes.map((index) =>
      commentAt(`/__openclaw__/fixtures/canonical-comment-${index}.txt`),
    );
    view.set({ attachments: canonical });
    await eventually(() => expect(fetches).toHaveBeenCalledTimes(4));
    expect(view.selected()).toEqual(["First passage", "Second passage"]);
    firstRead.resolve(response("First canonical passage"));
    await eventually(() =>
      expect(view.selected()).toEqual(["First canonical passage", "Second passage"]),
    );
    secondRead.resolve(response("Second canonical passage"));
    await eventually(() =>
      expect(view.selected()).toEqual(["First canonical passage", "Second canonical passage"]),
    );
    view.set({ attachments: canonical.slice(1) });
    expect(view.selected()).toEqual([]);
  });

  it("show the quote and the comment as text only for a message with nothing else", async () => {
    const quote = "<strong>Selected text</strong>\nSecond selected line.";
    const url = `data:text/plain;base64,${btoa(payload(quote, "Keep the full context."))}`;
    const view = mountComments([commentAt(url)], true, {});
    await eventually(() => expect(view.selected()).toEqual([quote]));
    expect(view.element.textContent).toContain("Keep the full context.");
    expect(view.element.querySelector("blockquote strong")).toBeNull();
    view.element.querySelector<HTMLElement>("blockquote button")!.focus();
    await flush();
    expect(view.element.querySelector("blockquote [role=region]")?.textContent).toBe(quote);

    view.set({ attachments: [commentAt(url), file("data:text/plain,File", "notes.txt")] });
    expect(view.chip()).not.toBeNull();
    expect(view.element.querySelector("blockquote")).toBeNull();
    expect(view.element.textContent).not.toContain("Keep the full context.");
  });

  it.each(["viewport", "focus"])(
    "ask for a saved file first through the %s, and keep the chip",
    async (trigger) => {
      const id = crypto.randomUUID();
      const source = managedSource(id);
      const resolveArtifactDownload = vi.fn(async () => ({
        url: `${source}?mediaTicket=managed-text`,
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
      }));
      const fetches = stubFetch(() => response("hello"));
      const view = mountComments([commentAt(source, { artifactId: id })], false, {
        resolveArtifactDownload,
      });
      await flush();
      expect(resolveArtifactDownload).not.toHaveBeenCalled();
      const chip = view.chip()!;
      if (trigger === "viewport") {
        expect(viewport.in(view.element).element).toBe(chip);
        viewport.in(view.element).show();
        await flush();
        expect(resolveArtifactDownload).toHaveBeenCalledOnce();
        expect(fetches).not.toHaveBeenCalled();
      }
      chip.focus();
      await eventually(() =>
        expect(
          view.element.querySelector(".chat-comment-preview__text--selection")?.textContent,
        ).toBe("hello"),
      );
      expect(resolveArtifactDownload).toHaveBeenCalledOnce();
      expect(view.chip()).toBe(chip);
      expect(document.activeElement).toBe(chip);
    },
  );
});
