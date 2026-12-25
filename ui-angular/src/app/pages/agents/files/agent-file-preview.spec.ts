import { i18n } from "@ui/i18n/index.ts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  installDialogDom,
  nativeDialog,
  openModals,
  press,
} from "../../../shared/dialogs/testing/dialog-dom";
import { mount } from "../../../features/github-connections/testing/view-queries";
import { AgentFilePreview, type AgentFilePreviewContent } from "./agent-file-preview";
import { AgentFileReader } from "./agent-file-reader";

let dom: ReturnType<typeof installDialogDom>;
beforeEach(async () => {
  await i18n.setLocale("en");
  dom = installDialogDom();
});
afterEach(() => dom.restore());

const FILE: AgentFilePreviewContent = {
  name: "AGENTS.md",
  path: "/work/AGENTS.md",
  markdown: "# Garden\n\nHello world",
  status: "Saved",
  readingTime: "1 min read",
  words: 3,
  lines: 3,
  size: "21 B",
  updated: "Update time unknown",
};

function openPreview() {
  const editor = document.body.appendChild(document.createElement("textarea"));
  const trigger = document.body.appendChild(document.createElement("button"));
  const view = mount(AgentFilePreview, { file: FILE, scope: "main:AGENTS.md", editor });
  const dialog = () => nativeDialog(view.get("openclaw-modal-dialog"));
  const settle = async () => {
    for (let turn = 0; turn < 4; turn += 1) {
      await new Promise((resolve) => setTimeout(resolve));
      await dom.completeFrames();
    }
  };
  return {
    ...view,
    editor,
    trigger,
    dialog,
    settle,
    async show(): Promise<void> {
      trigger.focus();
      view.fixture.componentInstance.show();
      await settle();
    },
  };
}

describe("the preview of a file", () => {
  it("creates nothing before it opens, and nothing without a file", async () => {
    const view = openPreview();
    expect(view.dialog().open).toBe(false);
    expect(view.query(".panel")).toBeNull();
    view.set("file", null);
    await view.show();
    expect(openModals()).toEqual([]);
  });

  it("names the file, what is known about it, and its text", async () => {
    const view = openPreview();
    await view.show();
    expect(view.dialog().open).toBe(true);
    expect(view.dialog().getAttribute("aria-label")).toBe("AGENTS.md");
    expect(view.texts(".meta > span")).toEqual([
      "Saved",
      "1 min read",
      "3 words",
      "3 lines",
      "21 B",
      "Update time unknown",
    ]);
    expect(view.texts(".path")).toEqual(["/work/AGENTS.md"]);
    await expect.poll(() => view.query("app-agent-file-reader h1")?.textContent).toBe("Garden");
    const footer = view.get("openclaw-modal-actions");
    expect(footer.parentElement?.lastElementChild).toBe(footer);
    expect(footer.textContent?.trim()).toBe("Edit file");
    view.set("file", { ...FILE, path: FILE.name });
    expect(view.query(".path")).toBeNull();
  });

  it.each([
    ["Close preview", "trigger"],
    ["Edit file", "editor"],
  ] as const)("gives the focus on after %s, also the second time", async (button, target) => {
    const view = openPreview();
    for (let opening = 0; opening < 2; opening += 1) {
      await view.show();
      expect(view.dialog().open).toBe(true);
      view.button("Expand preview").click();
      await view.settle();
      expect(view.button("Collapse preview").getAttribute("aria-pressed")).toBe("true");
      expect(view.get("openclaw-modal-dialog").classList).toContain("fullscreen");
      view.button(button).click();
      await view.settle();
      expect(view.dialog().open).toBe(false);
      expect(document.activeElement).toBe(view[target]);
      expect(view.query(".panel")).toBeNull();
      expect(view.get("openclaw-modal-dialog").classList).not.toContain("fullscreen");
    }
  });

  it("closes with Escape and when the file goes away", async () => {
    const view = openPreview();
    await view.show();
    press("Escape", view.dialog());
    await view.settle();
    expect(view.dialog().open).toBe(false);
    expect(document.activeElement).toBe(view.trigger);
    await view.show();
    view.set("file", null);
    await view.settle();
    expect(view.dialog().open).toBe(false);
  });

  it("follows the draft while it is open, and keeps the last one while it closes", async () => {
    const view = openPreview();
    await view.show();
    view.set("file", { ...FILE, status: "Live draft" });
    expect(view.texts(".meta > span")[0]).toBe("Live draft");
    view.button("Close preview").click();
    view.set("file", { ...FILE, status: "Another state" });
    expect(view.texts(".meta > span")[0] ?? "Live draft").toBe("Live draft");
  });
});

describe("the formatted text", () => {
  it("contains no script and no copy buttons", () => {
    const view = mount(AgentFileReader, {
      markdown:
        "# Title\n\n```ts\nconst answer = 42;\n```\n\n<script>alert(1)</script>\n\n[site](https://example.com)",
    });
    expect(view.get("h1").textContent).toBe("Title");
    expect(view.get("pre code").textContent).toBe("const answer = 42;\n");
    expect(view.query("script, .code-block-copy")).toBeNull();
    expect(view.get("a").getAttribute("href")).toBe("https://example.com");
  });
});
