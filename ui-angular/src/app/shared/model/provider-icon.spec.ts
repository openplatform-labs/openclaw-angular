import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { setAvatarGatewayOrigin } from "@ui/lib/identity-avatar-context.ts";
import {
  beginModelCatalogRead,
  clearModelCatalogCache,
  type ModelCatalogClient,
  publishModelCatalogResult,
} from "@ui/lib/model-catalog-cache.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import {
  createGatewayRequestMock,
  createTestGatewayClient,
} from "@ui/test-helpers/gateway-client.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { type Page, renderPage } from "../floating/testing/fixture";
import { ProviderFallbackIcon } from "./provider-artwork";
import { ProviderIcon } from "./provider-icon";
import type { ProviderPresentation } from "./provider-presentation";

@Component({
  imports: [ProviderFallbackIcon, ProviderIcon],
  template: `
    @if (shown()) {
      <app-provider-icon
        id="icon"
        [provider]="provider()"
        [family]="family()"
        [presentation]="presentation()"
        [size]="28"
      />
    }
    @if (second()) {
      <app-provider-icon [provider]="provider()" [presentation]="presentation()" />
    }
    <app-provider-fallback-icon id="letter" label="   " />
  `,
})
class Host {
  readonly provider = signal("google");
  readonly family = signal<string | undefined>(undefined);
  readonly presentation = signal<ProviderPresentation | null | undefined>(undefined);
  readonly shown = signal(true);
  readonly second = signal(false);
}

const asset = (name: string): ProviderPresentation => ({
  providerName: "Workstation",
  providerIcon: { source: "asset", url: `/__openclaw__/provider-icon/${name}` },
});

let page: Page<Host>;
const icon = () => page.get("#icon");
const brand = () => icon().querySelector<HTMLElement>("[data-provider-icon]");
const pictures = () => [...page.root.querySelectorAll("img")];

async function show(provider: string, presentation?: ProviderPresentation | null): Promise<void> {
  page.host.provider.set(provider);
  page.host.presentation.set(presentation);
  await page.settle();
}

describe("ProviderIcon", () => {
  beforeEach(async () => {
    let pictureCount = 0;
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:picture-${++pictureCount}`);
    vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);
    page = await renderPage(Host);
  });
  afterEach(async () => {
    page.fixture.destroy();
    setAvatarGatewayOrigin(null);
    await new Promise((resolve) => setTimeout(resolve));
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("follows the provider through brands, aliases and letters", async () => {
    expect(brand()!.dataset["providerIcon"]).toBe("gemini");
    expect(brand()!.style.getPropertyValue("--provider-icon-url")).toContain(
      "ProviderIcon-gemini.svg",
    );
    expect(icon().getAttribute("aria-hidden")).toBe("true");
    expect([icon().style.width, icon().style.height]).toEqual(["28px", "28px"]);

    await show("👩‍💻 Studio");
    expect(brand()).toBeNull();
    expect(icon().textContent).toBe("👩‍💻");

    await show("acp-copilot");
    expect(brand()!.dataset["providerIcon"]).toBe("copilot");
    expect(icon().textContent).toBe("");
    expect(page.get("#letter").textContent).toBe("?");
  });

  it("shows the maker of the model only for a provider without an icon", async () => {
    page.host.family.set("anthropic");
    await show("cliproxy");
    expect(brand()!.dataset["providerIcon"]).toBe("claude");
    await show("openai");
    expect(brand()!.dataset["providerIcon"]).toBe("codex");
    page.host.family.set("unknown-lab");
    await show("cliproxy");
    expect(icon().textContent).toBe("C");
  });

  it("prefers a configured symbol, and keeps the brand for an unknown one", async () => {
    await show("openai", { providerIcon: { source: "builtin", name: "server" } });
    await vi.waitFor(() => expect(icon().querySelector("svg")).not.toBeNull());
    expect(brand()).toBeNull();
    await show("openai", { providerIcon: { source: "builtin", name: "not-an-icon" } });
    expect(icon().querySelector("svg")).toBeNull();
    expect(brand()!.dataset["providerIcon"]).toBe("codex");
  });

  it("loads a configured picture, and shows the letter of its name when it is broken", async () => {
    const revoke = vi.mocked(URL.revokeObjectURL);
    const fetch = vi.fn().mockResolvedValue(new Response(new Blob(["image"])));
    vi.stubGlobal("fetch", fetch);
    await show("rtx-pro-workstation", asset("workstation?v=opaque"));
    await vi.waitFor(() => expect(pictures()).toHaveLength(1));
    expect(fetch.mock.calls[0]?.[0]).toContain("/__openclaw__/provider-icon/workstation?v=opaque");
    const { src } = pictures()[0]!;
    pictures()[0]!.dispatchEvent(new Event("error"));
    await page.settle();
    expect(pictures()).toHaveLength(0);
    expect(icon().textContent.trim()).toBe("W");
    await vi.waitFor(() => expect(revoke).toHaveBeenCalledWith(src));
  });

  it("shares one picture between icons until the last one is gone", async () => {
    const fetch = vi.fn(() => Promise.resolve(new Response(new Blob(["image"]))));
    vi.stubGlobal("fetch", fetch);
    const revoke = vi.mocked(URL.revokeObjectURL);
    page.host.second.set(true);
    await show("example", asset("shared"));
    await vi.waitFor(() => expect(pictures()).toHaveLength(2));
    const { src } = pictures()[0]!;
    page.host.second.set(false);
    await page.settle();
    page.host.second.set(true);
    await vi.waitFor(() => expect(pictures().map((picture) => picture.src)).toEqual([src, src]));
    expect(fetch).toHaveBeenCalledOnce();
    expect(revoke).not.toHaveBeenCalled();
    page.host.shown.set(false);
    page.host.second.set(false);
    await vi.waitFor(() => expect(revoke).toHaveBeenCalledWith(src));
  });

  it("loads the picture again for another sign-in", async () => {
    const fetch = vi.fn((_url: string, _init: RequestInit) =>
      Promise.resolve(new Response(new Blob(["image"]))),
    );
    vi.stubGlobal("fetch", fetch);
    setAvatarGatewayOrigin("https://gateway.example", ["first-account"], "", "first");
    await show("example", asset("shared"));
    await vi.waitFor(() => expect(pictures()).toHaveLength(1));
    const { src } = pictures()[0]!;
    setAvatarGatewayOrigin("https://other.example", ["second-account"], "", "second");
    await vi.waitFor(() => {
      expect(pictures()).toHaveLength(1);
      expect(pictures()[0]!.src).not.toBe(src);
    });
    expect(
      fetch.mock.calls.map(([url, init]) => [url, new Headers(init.headers).get("Authorization")]),
    ).toEqual([
      ["https://gateway.example/__openclaw__/provider-icon/shared", "Bearer first-account"],
      ["https://other.example/__openclaw__/provider-icon/shared", "Bearer second-account"],
    ]);
  });

  it("keeps the brand when the configured picture cannot be loaded", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetch);
    await show("openai", asset("missing"));
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    await page.settle();
    expect(brand()!.dataset["providerIcon"]).toBe("codex");
    expect(pictures()).toHaveLength(0);
  });
});

describe("ProviderIcon with a model catalog", () => {
  it("follows the names of the current connection, unless the owner has one", async () => {
    const first = createTestGatewayClient(createGatewayRequestMock());
    const second = createTestGatewayClient(createGatewayRequestMock());
    const source = createApplicationGateway(createApplicationGatewaySnapshot({ client: first }));
    TestBed.configureTestingModule({
      providers: [{ provide: APPLICATION_CONTEXT, useValue: { gateway: source.gateway } }],
    });
    page = await renderPage(Host);
    const letter = async () => {
      await page.settle();
      return icon().textContent.trim();
    };
    const publish = (client: ModelCatalogClient, providerName: string, refresh = false) =>
      publishModelCatalogResult(
        beginModelCatalogRead(client, {}),
        { refresh },
        {
          models: [{ id: "local", name: "Local model", provider: "workstation" }],
          providerPresentations: { workstation: { providerName } },
        },
      );
    page.host.provider.set("workstation");
    expect(await letter()).toBe("W");
    publish(first, "Alpha");
    expect(await letter()).toBe("A");
    publish(second, "Bravo");
    publish(first, "Renamed", true);
    expect(await letter()).toBe("R");
    source.publish(createApplicationGatewaySnapshot({ client: second }));
    expect(await letter()).toBe("B");
    publish(first, "Stale", true);
    expect(await letter()).toBe("B");
    page.host.presentation.set(null);
    expect(await letter()).toBe("W");
    page.host.presentation.set(undefined);
    clearModelCatalogCache(second);
    expect(await letter()).toBe("W");
    page.fixture.destroy();
  });
});
