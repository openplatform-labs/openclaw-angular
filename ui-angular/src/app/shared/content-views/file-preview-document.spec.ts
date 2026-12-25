import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installDialogDom } from "../dialogs/testing/dialog-dom";
import { FilePreviewDocument } from "./file-preview-document";

let dom: ReturnType<typeof installDialogDom>;

beforeEach(async () => {
  dom = installDialogDom();
  await i18n.setLocale("en");
});
afterEach(() => dom.restore());

async function show(path: string, content: string, inputs: Record<string, unknown> = {}) {
  const fixture = TestBed.createComponent(FilePreviewDocument);
  for (const [name, value] of Object.entries({ path, content, ...inputs })) {
    fixture.componentRef.setInput(name, value);
  }
  const host = fixture.nativeElement as HTMLElement;
  document.body.append(host);
  await fixture.whenStable();
  await vi.dynamicImportSettled();
  await fixture.whenStable();
  return { fixture, host };
}

describe("File preview document", () => {
  it.each([
    ["\uFEFF---\r\nname: x\r\n---\r\nBody", "Body", "name: x"],
    ["---\n---\nBody", "Body", "---"],
    ["---\nname: x\nBody", "name: x", "\uFEFF"],
  ])("shows the text below the front matter of %j", async (content, shown, hidden) => {
    const { host } = await show("SKILL.md", content);
    expect(host.textContent).toContain(shown);
    expect(host.textContent).not.toContain(hidden);
  });

  it("shows other files as text in blocks", async () => {
    const lines = Array.from({ length: 65 }, (_, index) => `<b>${index}</b>`);
    const { host } = await show("data.html", lines.join("\n"));
    expect(Array.from(host.querySelectorAll("pre"), (block) => block.textContent)).toEqual([
      lines.slice(0, 64).join("\n"),
      lines[64],
    ]);
    expect(host.querySelector("b")).toBeNull();
    const notes = await show("NOTES.MD", "# Title");
    expect(notes.host.querySelector("h1")?.textContent).toContain("Title");
    expect(notes.host.querySelector("pre")).toBeNull();
  });

  it("removes scripts and does not load images from other hosts", async () => {
    const { host } = await show(
      "SOUL.md",
      "---\ntitle: Hidden\n---\n# Title\n\n<script>alert(1)</script>\n\n![x](https://tracker.test/p.png)",
    );
    expect(host.textContent).toContain("Title");
    expect(host.textContent).not.toContain("Hidden");
    expect(host.querySelector("script")).toBeNull();
    expect(host.innerHTML).not.toContain("<script");
    expect(host.innerHTML).not.toMatch(/<img[^>]+src="https:\/\/tracker/u);
  });

  it("hands out the file that a relative link names, only where links are followed", async () => {
    const content = "[Next](../USER.md) and [site](https://example.com/x.md)";
    const plain = await show("docs/guide.md", content);
    expect(plain.host.querySelector('a[href*="USER.md"]')).toBeNull();

    const { fixture, host } = await show("docs/guide.md", content, { relativeLinks: true });
    const links: string[] = [];
    fixture.componentInstance.fileLink.subscribe((path) => links.push(path));
    const click = (selector: string) => {
      const event = new MouseEvent("click", { bubbles: true, cancelable: true });
      const link = host.querySelector(selector)!;
      link.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(click('a[href*="USER.md"]')).toBe(true);
    expect(links).toEqual(["USER.md"]);
    click('a[href^="https://example.com"]');
    expect(links).toEqual(["USER.md"]);
  });
});
