import { TestBed } from "@angular/core/testing";
import type { GatewayHelloOk } from "@ui/api/gateway.ts";
import { i18n } from "@ui/i18n/index.ts";
import { createGatewayFixture } from "../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../core/gateway/gateway.service";
import { AboutPage } from "./about.page";
import { AboutBuildRow, type AboutBuild } from "./build-row";

const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const BUILT_AT = "2026-07-10T12:34:56.000Z";

const WEB_APP: AboutBuild = {
  version: "2026.7.10",
  commit: COMMIT,
  builtAt: BUILT_AT,
  branch: "feature/build-chip",
  dirty: true,
};

beforeEach(() => i18n.setLocale("en"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const text = (element: Element | null | undefined) =>
  element?.textContent.replace(/\s+/gu, " ").trim();

function mountPage() {
  const store = createGatewayFixture({ phase: "stopped", hello: null });
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: store.gateway }],
  });
  const fixture = TestBed.createComponent(AboutPage);
  fixture.componentRef.setInput("routeId", "about");
  TestBed.tick();
  const host: HTMLElement = fixture.nativeElement;
  return { ...store, host };
}

function mountRow(build: AboutBuild) {
  const fixture = TestBed.createComponent(AboutBuildRow);
  const update = (next: AboutBuild) => {
    fixture.componentRef.setInput("build", next);
    TestBed.tick();
  };
  fixture.componentRef.setInput("heading", "Web app");
  fixture.componentRef.setInput("label", "Web app build details");
  update(build);
  const host: HTMLElement = fixture.nativeElement;
  return {
    host,
    update,
    copy: () => host.querySelector<HTMLButtonElement>("app-copy-button button"),
    facts: () =>
      new Map(
        [
          ...host.querySelectorAll('dl.about-build__facts[aria-label="Web app build details"] dt'),
        ].map((term) => [text(term), term.nextElementSibling!]),
      ),
  };
}

it("follows the build that the gateway reports", () => {
  const { host, publish } = mountPage();
  const publishServer = (server: GatewayHelloOk["server"]) =>
    publish({ phase: "connected", hello: { server } as GatewayHelloOk });
  const gateway = () => host.querySelectorAll(".about-build")[1];
  expect(text(gateway()?.querySelector("dd"))).toBe("Unavailable");
  publishServer({ version: " 2026.10.1 ", commit: "aaaaaaa", builtAt: BUILT_AT });
  TestBed.tick();
  expect(text(gateway()?.querySelector("dd"))).toBe("2026.10.1");
  expect(gateway()?.textContent).toContain("aaaaaaa");
  expect(gateway()?.querySelector(`time[datetime="${BUILT_AT}"]`)).not.toBeNull();
  publishServer({ version: "2026.10.4" });
  TestBed.tick();
  expect(gateway()?.textContent).toContain("2026.10.4");
  expect(gateway()?.textContent).not.toContain("aaaaaaa");
  expect(gateway()?.querySelector("time")).toBeNull();
  publish({ phase: "reconnecting" });
  TestBed.tick();
  expect(gateway()?.textContent).toContain("2026.10.4");
  publish({ phase: "stopped", hello: null });
  TestBed.tick();
  expect(gateway()?.textContent).not.toContain("2026.10.4");
});

it("shows the identity, the links and the license", () => {
  const { host } = mountPage();
  expect(text(host.querySelector(".about-identity__name"))).toBe("OpenClaw");
  expect(host.querySelectorAll(".about-build")).toHaveLength(2);
  const links = [
    ...host.querySelectorAll<HTMLAnchorElement>(
      "nav[aria-label='Community and resources'] a.settings-row--nav",
    ),
  ];
  expect(links.map((link) => link.getAttribute("href"))).toEqual([
    "https://community.openclaw.ai/",
    "https://docs.openclaw.ai",
    "https://docs.openclaw.ai/releases",
    "https://openclaw.ai",
    "https://github.com/openclaw/openclaw",
    "https://openclaw.ai/discord?from=openclaw-app-community",
    "https://x.com/openclaw",
  ]);
  for (const link of links) {
    expect(link.target).toBe("_blank");
    expect(link.rel).toContain("noopener");
    expect(link.rel).toContain("noreferrer");
  }
  expect(text(host.querySelector(".about-footer"))).toContain("MIT License");
});

it("waves once for each poke that comes while Clawd rests", () => {
  vi.useFakeTimers();
  const { host } = mountPage();
  const clawd = host.querySelector<HTMLButtonElement>(".about-identity__clawd")!;
  const waving = () => {
    TestBed.tick();
    return clawd.classList.contains("about-identity__clawd--wave");
  };
  expect(clawd.getAttribute("aria-label")).toBe("Wave hello to Clawd");
  expect(clawd.querySelector("svg.lobster-pet__svg")).not.toBeNull();
  expect(waving()).toBe(false);
  clawd.click();
  expect(waving()).toBe(true);
  vi.advanceTimersByTime(1000);
  clawd.click();
  vi.advanceTimersByTime(400);
  expect(waving()).toBe(false);
});

it("lists the facts of a build and formats its time in the language of the page", async () => {
  const { facts } = mountRow(WEB_APP);
  const shown = facts();
  expect([...shown.keys()]).toEqual(["Version", "Commit", "Branch", "Built"]);
  expect(text(shown.get("Version"))).toBe("2026.7.10");
  expect(shown.get("Commit")?.querySelector("code")).toMatchObject({
    textContent: COMMIT.slice(0, 7),
    title: COMMIT,
    dir: "ltr",
  });
  expect(text(shown.get("Branch"))).toBe("feature/build-chip*");
  const time = shown.get("Built")?.querySelector("time");
  expect(time).toMatchObject({ dateTime: BUILT_AT, title: BUILT_AT, dir: "auto" });
  for (const locale of ["en", "de"] as const) {
    await i18n.setLocale(locale);
    TestBed.tick();
    const stamp = new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
      timeZoneName: "short",
    });
    expect(text(time)).toBe(stamp.format(new Date(BUILT_AT)));
  }
});

it("copies version and full commit, or whichever is known", async () => {
  const writeText = vi.fn(async (_text: string) => {});
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const { copy, update, host } = mountRow(WEB_APP);
  const copied = async (label: string) => {
    writeText.mockClear();
    expect(copy()?.getAttribute("aria-label")).toBe(label);
    copy()?.click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    return writeText.mock.calls[0]?.[0];
  };
  expect(await copied("Copy version and commit")).toBe(`2026.7.10 (${COMMIT})`);
  update({ version: "2026.7.9", commit: null, builtAt: null });
  expect(await copied("Copy version")).toBe("2026.7.9");
  update({ version: null, commit: "abcdef0", builtAt: null });
  expect(await copied("Copy commit")).toBe("abcdef0");
  update({ version: null, commit: null, builtAt: null });
  expect(copy()).toBeNull();
  expect(text(host.querySelector("dl"))).toBe("Version Unavailable");
});

it("leaves out what is not known", () => {
  const { facts, copy } = mountRow({ ...WEB_APP, commit: null, builtAt: null, branch: null });
  expect([...facts().keys()]).toEqual(["Version"]);
  expect(copy()).not.toBeNull();
});
