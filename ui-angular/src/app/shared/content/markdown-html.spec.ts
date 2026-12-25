import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { MarkdownRenderOptions } from "@ui/components/markdown-render-options.ts";
import { toSanitizedMarkdownHtml } from "@ui/components/markdown.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { HighlightedJson, MarkdownHtml } from "./markdown-html";
import { waitForSolid as waitFor } from "./testing/solid-settle";

@Component({
  imports: [HighlightedJson, MarkdownHtml],
  template: `
    <section (click)="outerClicks = outerClicks + 1">
      <article [appMarkdown]="markdown()" [appMarkdownOptions]="options()"></article>
    </section>
    <pre [appHighlightedJson]="json()"></pre>
  `,
})
class Host {
  readonly markdown = signal("Plain **text**");
  readonly options = signal<MarkdownRenderOptions>({});
  readonly json = signal<unknown>({ name: "<img src=x onerror=alert(1)>", count: 2 });
  outerClicks = 0;
}

function create() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return {
    host: fixture.componentInstance,
    article: root.querySelector("article")!,
    pre: root.querySelector("pre")!,
  };
}

it("inserts exactly what the shared renderer sanitized and follows its inputs", async () => {
  const { host, article } = create();
  expect(article.innerHTML).toBe("<p>Plain <strong>text</strong></p>\n");

  const hostile = [
    '<img src=x onerror="alert(1)"> <script>alert(1)</script>',
    "[link](javascript:alert(1)) [ok](https://example.com/a)",
    '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
  ].join("\n\n");
  host.markdown.set(hostile);
  TestBed.tick();
  expect(article.querySelector("script, iframe, [onerror], [srcdoc]")).toBeNull();
  const hrefs = [...article.querySelectorAll("a")].map((link) => link.getAttribute("href"));
  expect(hrefs).toContain("https://example.com/a");
  expect(hrefs.join(" ")).not.toContain("javascript:");
  const expected = document.createElement("div");
  expected.innerHTML = toSanitizedMarkdownHtml(hostile);
  expect(article.innerHTML).toBe(expected.innerHTML);

  host.markdown.set('<progress value="2" max="5"></progress>');
  TestBed.tick();
  expect(article.querySelector("progress")).toBeNull();
  host.options.set({ progressBars: true });
  TestBed.tick();
  expect(article.querySelector("progress")?.getAttribute("value")).toBe("2");
});

it("highlights code once the highlighter has loaded", async () => {
  const { host, article } = create();
  host.markdown.set("```ts\nconst answer = 42;\n```");
  TestBed.tick();
  expect(article.querySelector("code")?.textContent).toContain("const answer = 42;");
  await waitFor(() => expect(article.querySelector(".hljs-keyword")?.textContent).toBe("const"));
});

it("runs code block buttons without telling the elements around it", async () => {
  const writeText = vi.fn(async (_text: string) => undefined);
  const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  onTestFinished(() => {
    if (clipboard) {
      Object.defineProperty(navigator, "clipboard", clipboard);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });
  const { host, article } = create();
  host.markdown.set("Text\n\n```ts\nconst answer = 42;\n```");
  TestBed.tick();
  article.querySelector("p")!.click();
  expect(host.outerClicks).toBe(1);
  article.querySelector<HTMLButtonElement>(".code-block-copy")!.click();
  await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
  expect(writeText.mock.calls[0]![0]).toContain("const answer = 42;");
  expect(host.outerClicks).toBe(1);
});

it("shows JSON as text with highlighting spans only", () => {
  const { host, pre } = create();
  expect(pre.textContent).toBe(JSON.stringify(host.json(), null, 2));
  expect([...pre.querySelectorAll("*")].every((element) => element.localName === "span")).toBe(
    true,
  );
  host.json.set([1]);
  TestBed.tick();
  expect(pre.textContent).toBe("[\n  1\n]");
});
