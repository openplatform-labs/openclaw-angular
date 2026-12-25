import type { SidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { expect, it, vi } from "vitest";
import {
  prepareJsdomForComposer,
  provideComposerApplication,
} from "../../../chat/composer/shell/testing/composer-page";
import { renderView } from "../../../chat/questions-approvals/testing/view-page";
import { NewSessionAttachmentPanel } from "./attachment-panel";

prepareJsdomForComposer();

const CONTENT: SidebarContent = { kind: "markdown", content: "Notes of the **draft**" };

it("shows an attachment beside the page, and closes when the panel asks for it", async () => {
  provideComposerApplication();
  const closePanel = vi.fn();
  const page = await renderView(NewSessionAttachmentPanel, {
    content: CONTENT,
    closePanel,
    openImage: vi.fn(),
  });
  expect(page.root.getAttribute("role")).toBe("complementary");
  await vi.waitFor(async () => {
    await page.settle();
    expect(page.text(page.root)).toContain("Notes of the draft");
  });
  page.root.firstElementChild!.dispatchEvent(
    new CustomEvent("chat-detail-panel-close", { bubbles: true }),
  );
  expect(closePanel).toHaveBeenCalledOnce();
});
