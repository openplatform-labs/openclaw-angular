import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { i18n } from "@ui/i18n/index.ts";
import {
  createGatewayFixture,
  gatewayClient,
  type RequestHandler,
} from "../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../core/gateway/gateway.service";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { overlaySettled, prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { ROUTE_PAGE, type RoutePageSource } from "../../shell/outlet/route-page";
import { LogsPage } from "./logs.page";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const line = (message: string, level = "info") =>
  JSON.stringify({ "1": message, _meta: { logLevelName: level } });
const tail = (cursor: number, lines: string[], extra: Record<string, unknown> = {}) => ({
  cursor,
  lines,
  file: "/tmp/gateway.log",
  size: 0,
  truncated: false,
  reset: false,
  ...extra,
});

const downloads: { name: string; blob: Blob }[] = [];

beforeEach(async () => {
  await i18n.setLocale("en");
  downloads.length = 0;
  let blob = new Blob();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static override createObjectURL(next: Blob) {
        blob = next;
        return "blob:logs";
      }
      static override revokeObjectURL() {}
    },
  );
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push({ name: this.download, blob });
  });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(900);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.classList.contains("log-stream")) return 440;
    return this.classList.contains("log-row") ? 44 : 0;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function mount(request: RequestHandler, patch: Partial<ApplicationGatewaySnapshot> = {}) {
  const source = createGatewayFixture({ client: gatewayClient(request), ...patch });
  let route: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: source.gateway },
      {
        provide: ROUTE_PAGE,
        useValue: {
          location: signal({ pathname: "/logs", search: "", hash: "" }),
          connect: (next: RoutePageSource) => (route = next),
        },
      },
    ],
  });
  const content = document.createElement("main");
  content.className = "content";
  document.body.append(content);
  Object.assign(content, { scrollTop: 40 });
  const fixture = TestBed.createComponent(LogsPage);
  fixture.componentRef.setInput("routeId", "logs");
  const root: HTMLElement = fixture.nativeElement;
  content.append(root);
  root.querySelector<HTMLElement>(".log-stream")!.scrollTo = () => undefined;
  onTestFinished(() => {
    fixture.destroy();
    content.remove();
  });
  const settle = async () => {
    for (let turn = 0; turn < 3; turn++) {
      TestBed.tick();
      await new Promise((resolve) => setTimeout(resolve));
    }
    TestBed.tick();
  };
  await settle();
  return {
    content,
    root,
    settle,
    route: () => route,
    messages: () => [...root.querySelectorAll(".log-message")].map((cell) => cell.textContent),
    carbonButton: (label: string) =>
      [...root.querySelectorAll<HTMLElementTagNameMap["cds-button"]>("cds-button")].find(
        (button) => button.textContent.trim() === label,
      ),
  };
}

const menuRow = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')].find(
    (row) => row.textContent.trim() === name,
  );

it("names the page, shows the rows and the file, and starts at the top", async () => {
  const view = await mount(async () =>
    tail(2, [line("one"), line("two", "error")], { truncated: true }),
  );
  expect([...view.root.querySelectorAll("h1")].map((title) => title.textContent)).toEqual(["Logs"]);
  expect(view.content.scrollTop).toBe(0);
  expect(view.messages()).toEqual(["one", "two"]);
  const footer = view.root.querySelector(".logs-footer")!;
  expect(footer.textContent).toContain("File: /tmp/gateway.log");
  expect(footer.querySelector(".settings-status")?.textContent).toContain("truncated");
  expect(view.route()?.status()).toEqual({ kind: "ready" });
});

it("searches, filters by level and exports what is left", async () => {
  const view = await mount(async () => tail(3, [line("one"), line("two", "error"), line("three")]));
  view.carbonButton("Export visible")!.click();
  expect(downloads[0]?.name).toMatch(/^openclaw-logs-visible-.*\.log$/);
  expect(await downloads[0]?.blob.text()).toBe(
    `${[line("one"), line("two", "error"), line("three")].join("\n")}\n`,
  );

  const levels = view.root.querySelector<HTMLButtonElement>("button.levels")!;
  expect(levels.getAttribute("aria-label")).toBe("Filter");
  levels.click();
  TestBed.tick();
  await overlaySettled();
  menuRow("info")!.click();
  await view.settle();
  // The menu stays open for the next level.
  expect(levels.getAttribute("aria-expanded")).toBe("true");
  expect(menuRow("info")!.getAttribute("aria-checked")).toBe("false");
  expect(levels.getAttribute("aria-label")).toBe("Filter: trace, debug, warn, error, fatal");
  expect(levels.classList).toContain("active");
  expect(view.messages()).toEqual(["two"]);
  view.carbonButton("Export filtered")!.click();
  expect(downloads[1]?.name).toMatch(/^openclaw-logs-filtered-/);
  expect(await downloads[1]?.blob.text()).toBe(`${line("two", "error")}\n`);

  const search = view.root.querySelector("cds-search")!;
  search.dispatchEvent(new CustomEvent("cds-search-input", { detail: { value: "missing" } }));
  await view.settle();
  expect(view.messages()).toEqual([]);
  expect(view.root.querySelector('.log-stream > [role="status"]')?.textContent).toContain(
    "No log entries match these filters.",
  );
  expect(view.carbonButton("Export filtered")!.disabled).toBe(true);
});

it("turns following off and on with the switch", async () => {
  const view = await mount(async () => tail(1, [line("one")]));
  const toggle = view.root.querySelector("cds-toggle")!;
  expect(toggle.toggled).toBe(true);
  view.root.querySelector<HTMLElement>(".follow > span")!.click();
  await view.settle();
  expect(toggle.toggled).toBe(false);
});

it("shows a failure with the rows it had, and reads again on demand", async () => {
  const request = vi
    .fn<RequestHandler>()
    .mockResolvedValueOnce(tail(1, [line("one")]))
    .mockRejectedValueOnce(new Error("disk is gone"))
    .mockResolvedValue(tail(2, [line("fresh")]));
  const view = await mount(request);
  const refresh = view.root.querySelector<HTMLButtonElement>("app-refresh-button button")!;
  expect(refresh.getAttribute("aria-label")).toBe("Refresh");
  refresh.click();
  await view.settle();
  const status = view.root.querySelector(".logs-refresh-status")!;
  expect(status.textContent).toContain("disk is gone");
  expect(view.messages()).toEqual(["one"]);

  await view.route()!.reload?.();
  await view.settle();
  expect(status.textContent.trim()).toBe("");
  expect(view.messages()).toEqual(["fresh"]);
});

it("refuses to refresh without a connection", async () => {
  const view = await mount(async () => tail(1, []), { client: null, phase: "connecting" });
  expect(view.root.querySelector<HTMLButtonElement>("app-refresh-button button")!.disabled).toBe(
    true,
  );
  expect(view.carbonButton("Export visible")!.disabled).toBe(true);
});

it("has refresh and export in a menu on a phone", async () => {
  vi.stubGlobal("matchMedia", (media: string) =>
    Object.assign(new EventTarget(), { media, matches: media.includes("max-width: 640px") }),
  );
  const request = vi.fn<RequestHandler>(async () => tail(1, [line("one")]));
  const view = await mount(request);
  expect(view.root.querySelector("app-refresh-button")).toBeNull();
  const more = view.root.querySelector<HTMLButtonElement>('[aria-label="More actions"]')!;
  more.click();
  TestBed.tick();
  await overlaySettled();
  menuRow("Refresh")!.click();
  await view.settle();
  expect(request).toHaveBeenCalledTimes(2);
  more.click();
  TestBed.tick();
  await overlaySettled();
  menuRow("Export visible")!.click();
  expect(downloads).toHaveLength(1);
});
