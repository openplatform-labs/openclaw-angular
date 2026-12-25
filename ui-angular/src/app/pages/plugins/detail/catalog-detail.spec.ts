import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import type { PluginDiscoveryDetailResult } from "@ui/lib/plugins/index.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import { createDiscoveryDetail, createPlugin } from "../state/testing/plugin-fixtures";
import { PluginCatalogDetail } from "./catalog-detail";
import { PluginMetadata } from "./metadata";
import { pluginPublisher, PluginPublisher } from "./publisher";
import { drawPluginView, openPluginPage } from "./testing/mount-plugin-view";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

beforeEach(() => i18n.setLocale("en"));
afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

const remote = () =>
  createDiscoveryDetail(createPlugin({ installed: false, state: "not-installed" }));

/** The page of a plugin of the catalog, with the behaviour of catalog-detail.test.tsx. */
async function mount(
  result: PluginDiscoveryDetailResult = remote(),
  options: Partial<Parameters<typeof openPluginPage>[0]> & {
    read?: () => unknown;
    icons?: Record<string, string>;
  } = {},
) {
  const opened = openPluginPage({
    url: "/plugins/ch_example",
    surface: "discovery",
    ...options,
    answers: { "plugins.catalog.get": options.read ?? (() => result), ...options.answers },
  });
  if (options.icons) {
    opened.page.setState({ catalogIconUrls: options.icons });
  }
  const { host } = drawPluginView(PluginCatalogDetail, opened);
  const all = <T extends Element = HTMLElement>(selector: string) => [
    ...host.querySelectorAll<T>(selector),
  ];
  return {
    ...opened,
    all,
    host,
    query: <T extends Element = HTMLElement>(selector: string) => host.querySelector<T>(selector),
    ready: () =>
      waitForSettled(() =>
        expect(host.querySelector("app-plugin-content-capabilities")).not.toBeNull(),
      ),
    rows: () => all<HTMLButtonElement>(".plugin-capabilities button"),
  };
}

function rich(): PluginDiscoveryDetailResult {
  const result = remote();
  Object.assign(result.plugin.catalog, {
    name: "Media Studio",
    summary: "Create videos.",
    imageUrl: "https://example.com/icon.png",
    official: true,
  });
  Object.assign(result.detail, {
    contracts: {
      videoGenerationProviders: ["heygen", "heygen-alias"],
      gatewayMethodDispatch: ["internal-dispatch"],
      tools: ["render_status"],
    },
    uiCapabilities: ["link-reader", "widget"],
    skills: [{ name: "video-guide" }],
    mcpServers: ["media-server"],
    mcpServerDetails: [
      { name: "media-server", url: "https://mcp.example.com/media", auth: "oauth" },
    ],
  });
  return result;
}

describe("the page of a plugin in the catalog", () => {
  it("draws what the package contains in order", async () => {
    const page = await mount(rich(), {
      icons: { "https://example.com/icon.png": "blob:package-icon" },
    });
    await page.ready();
    const open = vi.spyOn(page.page.skillPreview, "openMcpServer");
    expect(page.all(".plugin-capabilities h2").map((heading) => heading.textContent)).toEqual([
      "Capabilities",
      "Extensions",
      "Skills",
      "Tools",
      "Apps",
    ]);
    expect(page.host.textContent).not.toMatch(/internal-dispatch|heygen-alias/);
    expect(page.host.textContent).not.toContain("https://mcp.example.com/media");
    expect(page.query(".plugin-catalog-detail__icon .plugins-tile--white")).not.toBeNull();
    const app = page.rows().at(-1)!;
    expect(app.textContent).toContain("Media Studio");
    expect(app.textContent).toContain("Create videos.");
    expect(app.querySelector("img")?.src).toBe("blob:package-icon");
    app.click();
    expect(open).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ name: "media-server", url: "https://mcp.example.com/media" }),
    );
  });

  it("shows the server icon when the picture of the package fails", async () => {
    const page = await mount(rich(), {
      icons: { "https://example.com/icon.png": "blob:package-icon" },
    });
    await page.ready();
    const icon = page.rows().at(-1)!.querySelector(".plugin-capability__icon")!;
    icon.querySelector("img")!.dispatchEvent(new Event("error"));
    flush();
    expect(icon.querySelector("img")).toBeNull();
    expect(icon.querySelector("svg")).not.toBeNull();
  });

  it("names several servers by themselves, without the picture of the publisher", async () => {
    const result = remote();
    result.detail.author = {
      handle: "acme",
      official: true,
      imageUrl: "https://example.com/publisher.png",
    };
    result.detail.mcpServers = ["example", "example-finance"];
    const page = await mount(result, {
      icons: { "https://example.com/publisher.png": "blob:publisher" },
    });
    await page.ready();
    const open = vi.spyOn(page.page.skillPreview, "openMcpServer");
    const names = page.rows().map((row) => row.querySelector(".settings-row__title")?.textContent);
    expect(names).toEqual(["example", "example-finance"]);
    expect(page.rows()[1]!.querySelector("img")).toBeNull();
    page.rows()[1]!.click();
    expect(open.mock.lastCall?.[0]).toMatchObject({ name: "example-finance", app: undefined });
  });

  it("installs from the button and says why it cannot", async () => {
    const allowed = await mount();
    await allowed.ready();
    const start = vi.spyOn(allowed.detail.install, "start").mockReturnValue(undefined);
    const button = (host: Element) =>
      host.querySelector<HTMLButtonElement>("app-plugin-install-action button")!;
    expect(button(allowed.host).textContent?.trim()).toBe("Install");
    // Allowed once the list of installed plugins is known.
    await waitForSettled(() => expect(button(allowed.host).disabled).toBe(false));
    button(allowed.host).click();
    expect(start).toHaveBeenCalledExactlyOnceWith(allowed.page.read().catalogDetail!.result);

    const blocked = await mount(remote(), { scopes: ["operator.read"] });
    await blocked.ready();
    await waitForSettled(() => expect(blocked.page.read().result).toBeTruthy());
    const refused = vi.spyOn(blocked.detail.install, "start");
    expect(button(blocked.host).disabled).toBe(true);
    button(blocked.host).click();
    expect(refused).not.toHaveBeenCalled();
    const action = blocked.query("app-plugin-install-action")!;
    expect(action.tabIndex).toBe(0);
    expect(action.getAttribute("aria-label")).toBe("Install");
  });

  it("keeps its controls when the same plugin arrives with more content", async () => {
    const page = await mount();
    await page.ready();
    const button = page.query("app-plugin-install-action button")!;
    const entry = page.page.read().catalogDetail!;
    const result = entry.result!;
    page.page.setState({
      catalogDetail: {
        ...entry,
        result: { ...result, detail: { ...result.detail, readme: "Updated content" } },
      },
    });
    flush();
    expect(page.query(".plugin-catalog-detail--loading")).toBeNull();
    expect(page.query("app-plugin-install-action button")).toBe(button);
  });

  it("loads, fails and loads again", async () => {
    const answers = [Promise.withResolvers<unknown>(), Promise.withResolvers<unknown>()];
    let reads = 0;
    const page = await mount(remote(), { read: () => answers[reads++]!.promise });
    await waitForSettled(() =>
      expect(page.query('.plugin-catalog-detail--loading[aria-busy="true"]')).not.toBeNull(),
    );
    expect(page.query(".plugin-catalog-detail--loading")!.getAttribute("aria-label")).toBeTruthy();
    answers[0]!.reject(new Error("Catalog read failed"));
    await waitForSettled(() =>
      expect(page.query("app-plugin-retry-error")?.textContent).toContain("Catalog read failed"),
    );
    page.query<HTMLElement>("app-retry-action *")!.click();
    answers[1]!.resolve(remote());
    await page.ready();
    expect(page.query("app-plugin-retry-error")).toBeNull();
  });

  it("says that the catalog needs a connection", async () => {
    const page = await mount(remote(), { connected: false });
    expect(page.host.textContent).toContain("Reconnect to browse plugins from ClawHub.");
  });
});

describe("facts about a package", () => {
  const draw = (component: Parameters<typeof drawPluginView>[0], inputs: Record<string, unknown>) =>
    drawPluginView(component, openPluginPage({ url: "/plugins" }), inputs).host;

  it("links a short repository name and the documentation separately", () => {
    const result = createDiscoveryDetail();
    const repository = "https://github.com/Acme/plugin";
    const documentation = `${repository}/blob/main/docs/setup.md`;
    result.detail.repositoryUrl = "Acme/plugin";
    result.detail.documentationUrl = documentation;
    const links = [...draw(PluginMetadata, { result }).querySelectorAll<HTMLAnchorElement>("dd a")];
    expect(links.map((link) => link.getAttribute("href"))).toEqual([repository, documentation]);
    expect(links.every((link) => link.rel === "noopener noreferrer")).toBe(true);
  });

  it("keeps the end of a long name instead of all of it", () => {
    const result = createDiscoveryDetail();
    const name = "a-plugin-with-a-very-long-repository-name";
    result.detail.repositoryUrl = `acme/${name}`;
    const text = draw(PluginMetadata, { result }).querySelector<HTMLElement>(
      "app-middle-truncated",
    )!;
    expect(text.title).toBe(`acme/${name}`);
    expect(text.style.getPropertyValue("hyphenate-character")).not.toContain("a-plugin");
  });

  it("does not link an address with a password or another protocol", () => {
    const result = createDiscoveryDetail();
    result.detail.repositoryUrl = "https://user:secret@example.com/plugin";
    result.detail.documentationUrl = "javascript:alert(1)";
    expect(draw(PluginMetadata, { result }).querySelector("dd a")).toBeNull();
  });

  it.each([
    ["clean", 3],
    ["review", 2],
    ["malicious", 1],
    ["unknown", 0],
  ] as const)("shows a %s audit with %i bars and its page", (verdict, bars) => {
    const auditUrl = "https://clawhub.ai/acme/plugins/demo/security-audit?version=1.0";
    const result = createDiscoveryDetail();
    result.detail.security = { status: verdict, verdict, auditUrl };
    const host = draw(PluginMetadata, { result });
    expect(host.querySelectorAll(".is-filled")).toHaveLength(bars);
    expect(host.querySelector("a")?.getAttribute("href")).toBe(auditUrl);
  });

  it("keeps an audit status that it does not know", () => {
    const result = createDiscoveryDetail();
    result.detail.security = {
      status: "custom-status",
      verdict: "custom-status",
      auditUrl: "https://example.com/audit",
    };
    const verdict = draw(PluginMetadata, { result }).querySelector(
      ".plugin-catalog-detail__security-verdict",
    );
    expect(verdict?.textContent?.trim()).toBe("custom-status");
  });

  it("marks a publisher as official only when the catalog says so", () => {
    const result = createDiscoveryDetail();
    result.plugin.catalog.official = true;
    result.detail.author = { handle: "acme", displayName: "Acme" };
    const publisher = (...input: Parameters<typeof pluginPublisher>) =>
      draw(PluginPublisher, { publisher: pluginPublisher(...input) });
    expect(publisher(undefined).textContent?.trim()).toBe("");
    expect(publisher(undefined, "Local publisher").textContent).toContain("Local publisher");
    const community = publisher(result);
    expect(community.querySelector('a[href="https://clawhub.ai/acme"]')).not.toBeNull();
    expect(community.querySelector('[aria-label="Official"]')).toBeNull();
    result.detail.author.official = true;
    expect(publisher(result).querySelector('[aria-label="Official"]')).not.toBeNull();
  });
});
