import { Component, signal, type TemplateRef, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createGatewayFixture } from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { mountView } from "../players/testing/player-page";
import { ChatTextAttachment } from "./chat-text-attachment";
import { previewClient, previewDocument } from "./testing/html-preview-fixture";
import { eventually } from "./testing/preview-page";

const ticket = "/__openclaw__/assistant-media?mediaTicket=text-preview";

prepareJsdomForCarbon();

beforeEach(() =>
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  ),
);

afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const stubText = (text: string) => {
  const mock = vi.fn<typeof fetch>(async () => new Response(text));
  vi.stubGlobal("fetch", mock);
  return mock;
};

function open(inputs: Record<string, unknown> = {}) {
  const view = mountView(ChatTextAttachment, {
    src: ticket,
    label: "notes.txt",
    mimeType: "text/plain",
    ...inputs,
  });
  const query = <T extends HTMLElement>(selector: string) =>
    view.element.querySelector<T>(selector);
  return {
    ...view,
    query,
    text: () => query(".sidebar-attachment-preview__text"),
    toggle: () => query<HTMLButtonElement>("button[aria-pressed]"),
    button: (name: string) =>
      [...view.element.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === name,
      ),
  };
}

it("shows a text literally, with its type, size, copy and download", async () => {
  const text = "Pasted notes\n  preserve indentation\n<script>not executable</script>\n";
  stubText(text);
  const page = open({ sizeBytes: 2048 });
  expect(page.query('[role="status"]')).not.toBeNull();
  expect(page.query("app-copy-button")).toBeNull();
  await eventually(() => expect(page.text()?.textContent).toBe(text));
  expect(page.text()?.getAttribute("aria-label")).toBe("notes.txt");
  expect(page.text()?.tabIndex).toBe(0);
  expect(page.query("script, iframe, textarea, h1, table")).toBeNull();
  expect(page.query(".sidebar-file-toolbar__type")?.textContent).toBe("text/plain");
  expect(page.query(".sidebar-file-toolbar__size")?.textContent).toBe("2.0 KB");
  expect(page.query("app-copy-button")).not.toBeNull();
  expect(page.toggle()).toBeNull();
  const link = page.query<HTMLAnchorElement>("a[download]")!;
  expect(link.getAttribute("href")).toBe(ticket);
  expect(link.getAttribute("aria-label")).toBe("Download notes.txt");
  page.set({ mobile: true, mimeType: "" });
  expect(page.query("a[download]")).toBeNull();
  expect(page.query(".sidebar-file-toolbar__type")?.textContent).toBe("txt");
});

it("switches a table to its text", async () => {
  const text = 'Rank,PR,Action\r\n1,188791,"Inspect, then ""rerun"".\nReview"\r\n2,190002,\r\n';
  stubText(text);
  const page = open({ label: "queue.csv", mimeType: "text/csv" });
  await eventually(() => expect(page.query("article table")).not.toBeNull());
  const cells = (row: Element, selector: string) =>
    [...row.querySelectorAll(selector)].map((cell) => cell.textContent);
  expect(cells(page.element, 'th[scope="col"]')).toEqual(["Rank", "PR", "Action"]);
  expect([...page.element.querySelectorAll("tbody tr")].map((row) => cells(row, "td"))).toEqual([
    ["1", "188791", 'Inspect, then "rerun".\nReview'],
    ["2", "190002", ""],
  ]);
  expect(page.toggle()?.getAttribute("aria-pressed")).toBe("false");
  page.toggle()!.click();
  await eventually(() => expect(page.text()?.textContent).toBe(text));
  expect(page.toggle()?.getAttribute("aria-pressed")).toBe("true");
  expect(page.query("article")).toBeNull();
});

it("shows Markdown without its active content, in its direction", async () => {
  stubText(
    "# שלום\n\n<script>alert(1)</script>\n\n[unsafe](javascript:alert(1))\n\n![tracking](https://example.com/tracking.png)\n",
  );
  const page = open({ label: "notes.md" });
  await eventually(() => expect(page.query("article h1")?.textContent).toBe("שלום"));
  const article = page.query("article")!;
  expect(article.getAttribute("dir")).toBe("rtl");
  expect(article.getAttribute("aria-label")).toBe("notes.md");
  expect(article.classList).toContain("sidebar-markdown-reader");
  expect(article.querySelector("script, iframe, img, [onclick], [onerror]")).toBeNull();
  expect(article.querySelector('a[href^="javascript:"]')).toBeNull();
});

it("asks before it opens Files for a link", async () => {
  stubText("[Report](snapshot-2/dependencies.csv?download=1)");
  const onBrowseFiles = vi.fn();
  const page = open({ label: "notes.md", onBrowseFiles });
  await eventually(() => expect(page.query("article a")).not.toBeNull());
  const link = page.query("article a")!;
  // jsdom misreads the nested styles of the alert, and focuses nothing inside it.
  const drawn: unknown[] = [];
  const focus = vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(function (
    this: HTMLElement,
  ) {
    drawn.push(this.closest("cds-callout-notification")?.shadowRoot?.querySelector("slot"));
  });
  link.click();
  TestBed.tick();
  const notice = page.query("app-inline-alert")!;
  expect(notice.getAttribute("role")).toBe("status");
  expect(notice.textContent).toContain("snapshot-2/dependencies.csv");
  await eventually(() => expect(focus.mock.contexts).toEqual([page.button("Browse files")]));
  expect(drawn[0]).toBeInstanceOf(HTMLElement);
  focus.mockRestore();
  page.button("Cancel")!.click();
  TestBed.tick();
  expect(page.query("app-inline-alert")).toBeNull();
  expect(document.activeElement).toBe(link);
  link.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
  );
  TestBed.tick();
  page.button("Browse files")!.click();
  TestBed.tick();
  expect(onBrowseFiles).toHaveBeenCalledOnce();
  expect(page.query("app-inline-alert")).toBeNull();
});

it("keeps the frame of a page while its source is shown", async () => {
  const { gateway } = createGatewayFixture({ client: previewClient(async () => previewDocument) });
  Object.assign(gateway, { connection: { gatewayUrl: "ws://gateway.example:8443" } });
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: gateway }],
  });
  const html = "<h1>Page</h1><script>1</script>";
  stubText(html);
  const page = open({ label: "page.html", mimeType: "text/html" });
  await eventually(() => expect(page.query("iframe")).not.toBeNull());
  const frame = page.query("iframe");
  expect(page.text()?.hidden).toBe(true);
  page.toggle()!.click();
  TestBed.tick();
  expect(page.query(".chat-html-preview")?.hidden).toBe(true);
  expect(page.text()?.hidden).toBe(false);
  expect(page.text()?.textContent).toBe(html);
  expect(page.query("iframe")).toBe(frame);
  page.toggle()!.click();
  TestBed.tick();
  expect(page.query(".chat-html-preview")?.hidden).toBe(false);
  expect(page.query("iframe")).toBe(frame);
});

it("says why a file is not shown and reads it again", async () => {
  const fetchMock = stubText("Recovered text");
  fetchMock.mockRejectedValueOnce(new Error("offline"));
  const page = open();
  await eventually(() => expect(page.button("Retry")).toBeDefined());
  expect(page.query('p[role="status"]')?.textContent).not.toBe("");
  expect(page.text()).toBeNull();
  page.button("Retry")!.click();
  await eventually(() => expect(page.text()?.textContent).toBe("Recovered text"));
  expect(page.button("Retry")).toBeUndefined();
});

@Component({
  imports: [ChatTextAttachment],
  template: `
    <ng-template #more
      ><button id="wrap">{{ label() }}</button></ng-template
    >
    <openclaw-chat-text-attachment label="notes.txt" [actions]="template()" />
  `,
})
class WithActions {
  readonly label = signal("Wrap");
  readonly template = viewChild<TemplateRef<unknown>>("more");
}

it("puts the buttons of its owner into the toolbar, also while there is no address", () => {
  const { element } = mountView(WithActions, {});
  TestBed.tick();
  expect(element.querySelector(".sidebar-file-toolbar__actions #wrap")?.textContent).toBe("Wrap");
  expect(element.querySelector("a[download]")?.hasAttribute("href")).toBe(false);
});
