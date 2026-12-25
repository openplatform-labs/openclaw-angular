/**
 * Port of ui/src/components/link-reader-title-tooltip.test.ts, with the titles and the providers of
 * the application. The original also holds back the module of the hovercard, which it replaces.
 */
import { Component, inject, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { linkReaderHovercardBootstrap } from "@ui/components/link-reader-hovercard-registration.ts";
import { toSanitizedMarkdownHtml } from "@ui/components/markdown.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { TEST_LINK_READER } from "@ui/test-helpers/link-reader.ts";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { TitleTooltips } from "../../../shared/floating/title-tooltips";
import { TooltipProvider } from "../../../shared/floating/tooltip-provider";
import { drawInMicrotasks } from "../testing/draw-in-microtasks";
import "../testing/page.setup";
import { LinkHovercardProvider } from "./link-hovercard-provider";

prepareJsdomForPopovers();

const href = "https://github.com/openclaw/openclaw/issues/99815";
const response = {
  url: href,
  comments: 2,
  createdAt: "2026-07-05T08:00:00Z",
  kind: "issue",
  login: "octocat",
  number: 99815,
  owner: "openclaw",
  repo: "openclaw",
  state: "open",
  title: "Preview ready",
  updatedAt: "2026-07-05T09:55:00Z",
};

@Component({
  imports: [LinkHovercardProvider, TooltipProvider],
  template: `
    <openclaw-tooltip-provider>
      <openclaw-link-reader-hovercard-provider [client]="client()" [readers]="readers" />
    </openclaw-tooltip-provider>
  `,
})
class Page {
  readonly titles = inject(TitleTooltips);
  readonly client = signal(createTestGatewayClient(() => Promise.resolve(response)));
  readonly readers = [TEST_LINK_READER];
}

let page: Page;
let provider: HTMLElement;
beforeAll(() => linkReaderHovercardBootstrap.define());
beforeEach(() => {
  vi.useFakeTimers();
  drawInMicrotasks();
  const fixture = TestBed.createComponent(Page);
  fixture.autoDetectChanges();
  document.body.append(fixture.nativeElement);
  page = fixture.componentInstance;
  page.titles.start();
  provider = fixture.nativeElement.querySelector("openclaw-link-reader-hovercard-provider");
});
afterEach(() => {
  page.titles.end();
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  vi.useRealTimers();
});

function connect(request: (...args: unknown[]) => Promise<unknown>) {
  const client = createTestGatewayClient(request);
  vi.spyOn(client, "connected", "get").mockReturnValue(true);
  page.client.set(client);
  TestBed.tick();
}
const card = () => document.querySelector<HTMLElement>(".link-reader-hovercard");
const tooltips = () =>
  [...document.querySelectorAll<HTMLElement>('[role="tooltip"]')]
    .filter((element) => element.matches(":popover-open"))
    .map((element) => element.textContent?.trim());
const pointer = (target: Element, type: string, relatedTarget?: EventTarget) =>
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, composed: true, relatedTarget }));

it("keeps titles away from links that show a preview, through failure, recovery and release", async () => {
  const first = Promise.withResolvers<unknown>();
  const second = Promise.withResolvers<unknown>();
  const request = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  connect(request);
  const anchor = document.createElement("a");
  Object.assign(anchor, { href, title: href, textContent: "#99815" });
  provider.append(anchor);
  const noPopupAria = () => {
    for (const name of ["aria-haspopup", "aria-expanded", "aria-controls"]) {
      expect(anchor.hasAttribute(name)).toBe(false);
    }
  };

  anchor.focus();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(request).toHaveBeenCalledTimes(1);
  expect(anchor.title).toBe("");
  expect(tooltips()).toEqual([]);
  expect(card()).toBeNull();
  noPopupAria();
  const failure = "GitHub API rate limit exceeded (HTTP 403). Wait 120 seconds and retry.";
  first.reject(new GatewayRequestError({ code: "UNAVAILABLE", message: failure }));
  await vi.advanceTimersByTimeAsync(0);
  expect(card()?.textContent).toContain(failure);
  anchor.dispatchEvent(new MouseEvent("pointerleave", { composed: true }));
  anchor.blur();
  expect(anchor.title).toBe(href);
  anchor.focus();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(request).toHaveBeenCalledTimes(1);
  expect(card()?.textContent).toContain(failure);
  expect(anchor.getAttribute("aria-controls")).toBe(card()?.id);
  expect(anchor.getAttribute("aria-expanded")).toBe("true");
  expect(tooltips()).toEqual([]);

  const icon = document.createElement("a");
  Object.assign(icon, { href: `${href}#issuecomment-12`, title: "Issue details" });
  provider.append(icon);
  icon.focus();
  expect(icon.title).toBe("");
  expect(icon.getAttribute("aria-label")).toBe("Issue details");
  icon.title = "Updated issue details";
  await vi.advanceTimersByTimeAsync(0);
  expect(icon.title).toBe("");
  expect(icon.getAttribute("aria-label")).toBe("Updated issue details");
  icon.blur();
  expect(icon.title).toBe("Updated issue details");
  expect(icon.hasAttribute("aria-label")).toBe(false);
  expect(tooltips()).toEqual([]);

  for (const [url, inside] of [
    ["https://example.com/item", true],
    ["https://github.com/openclaw/openclaw", true],
    [href, false],
  ] as const) {
    const control = document.createElement("a");
    Object.assign(control, { href: url, title: "Ordinary hint", textContent: "Ordinary link" });
    (inside ? provider : document.body).append(control);
    control.focus();
    await vi.advanceTimersByTimeAsync(400);
    expect(tooltips()).toEqual(["Ordinary hint"]);
    control.blur();
    await vi.advanceTimersByTimeAsync(400);
    expect(control.title).toBe("Ordinary hint");
  }
  expect(request).toHaveBeenCalledTimes(1);

  await vi.advanceTimersByTimeAsync(30_000);
  anchor.focus();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(request).toHaveBeenCalledTimes(2);
  expect(tooltips()).toEqual([]);
  noPopupAria();
  second.resolve(response);
  await vi.advanceTimersByTimeAsync(0);
  expect(card()?.textContent).toContain("Preview ready");
  expect(anchor.getAttribute("aria-expanded")).toBe("true");
  expect(anchor.title).toBe("");
  anchor.blur();
  await vi.advanceTimersByTimeAsync(200);
  expect(anchor.title).toBe(href);
});

it("keeps rendered links free of native titles across closing and coming back", async () => {
  connect(() => Promise.resolve(response));
  provider.innerHTML = toSanitizedMarkdownHtml(
    `[the **related** issue](${href} "${href}")\n\n[Documentation](https://example.com "Read the documentation")`,
  );
  const anchor = provider.querySelector<HTMLAnchorElement>(`a[href="${href}"]`)!;
  const child = anchor.querySelector("strong")!;
  const noNativeTitle = () => expect(anchor.hasAttribute("title")).toBe(false);
  noNativeTitle();
  pointer(anchor, "pointerover");
  await vi.advanceTimersByTimeAsync(1_000);
  anchor.focus();
  await vi.advanceTimersByTimeAsync(0);
  expect(card()?.textContent).toContain("Preview ready");
  noNativeTitle();
  pointer(anchor, "pointerout", child);
  pointer(child, "pointerover", anchor);
  await vi.advanceTimersByTimeAsync(200);
  expect(card()).not.toBeNull();
  anchor.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await vi.advanceTimersByTimeAsync(200);
  expect(card()).toBeNull();
  noNativeTitle();
  pointer(child, "pointerout", document.body);
  pointer(anchor, "pointerleave", document.body);
  anchor.blur();
  await vi.advanceTimersByTimeAsync(200);
  pointer(child, "pointerover", document.body);
  await vi.advanceTimersByTimeAsync(300);
  expect(card()).not.toBeNull();
  noNativeTitle();

  const ordinary = provider.querySelector<HTMLAnchorElement>('a[href="https://example.com"]')!;
  pointer(child, "pointerout", ordinary);
  pointer(anchor, "pointerleave", ordinary);
  ordinary.focus();
  await vi.advanceTimersByTimeAsync(400);
  expect(tooltips()).toEqual(["Read the documentation"]);
  ordinary.blur();
  expect(ordinary.title).toBe("Read the documentation");
});
