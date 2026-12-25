import { inputBinding } from "@angular/core";
import type { TranscriptAttachmentEntry } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { eventually } from "../../media/previews/testing/preview-page";
import { stubViewport } from "../../media/attachments/testing/attachment-page";
import { TranscriptAttachmentRow } from "./transcript-attachment-row";
import { mountView } from "./testing/workspace-views";

prepareJsdomForCarbon();

it.each(["desktop", "mobile"] as const)(
  "names the actions of repeated files after their row (%s)",
  async (presentation) => {
    const viewport = stubViewport();
    const fetched = vi.fn(async (_url: RequestInfo | URL) => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetched);
    onTestFinished(() => void vi.unstubAllGlobals());
    const shown = vi.fn();
    const rows = [1, 2].map((index) => {
      const entry: TranscriptAttachmentEntry = {
        kind: "image",
        key: String(index),
        label: "image.png",
        image: { url: `/api/chat/media/outgoing/main/${index}/full`, fileName: "image.png" },
        occurrence: { index, count: 2 },
        options: {},
        onOpenSidebar: () => {},
        onShowMessage: () => shown(index),
      };
      return mountView(TranscriptAttachmentRow, [
        inputBinding("entry", () => entry),
        inputBinding("presentation", () => presentation),
      ]);
    });
    for (const [at, row] of rows.entries()) {
      const name = `image.png (${at + 1} of 2)`;
      expect(row.element.getAttribute("role")).toBe("listitem");
      expect(row.button(name).title).toBe(name);
      row.button(`Show ${name} in chat`).click();
      expect(shown).toHaveBeenLastCalledWith(at + 1);
    }
    viewport.observations.forEach(({ show }) => show());
    await eventually(() => expect(rows[0]!.query("Retry image.png (1 of 2)")).not.toBeNull());
    const before = fetched.mock.calls.length;
    rows[0]!.button("Retry image.png (1 of 2)").click();
    await eventually(() => expect(fetched.mock.calls.length).toBeGreaterThan(before));
  },
);
