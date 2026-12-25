import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ControlUiBuildInfo } from "@ui/build-info.ts";
import { focused, press, renderPage, wait } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { Menu, type MenuEntry } from "../floating/menu";
import { MenuTrigger } from "../floating/menu-trigger.directive";
import { BuildLabel } from "./build-label";

prepareJsdomForPopovers();

const build: ControlUiBuildInfo = {
  version: "2026.12.4",
  commit: "0123456789abcdef0123456789abcdef01234567",
  commitAt: "2026-12-20T12:00:00.000Z",
  builtAt: "2026-12-20T12:30:00.000Z",
  branch: "größe",
  dirty: false,
  release: false,
  buildId: "spec",
};

@Component({
  imports: [BuildLabel],
  template: `
    @if (shown()) {
      <app-build-label
        basePath="/openclaw"
        variant="settings"
        [build]="build()"
        [gatewayVersion]="gateway()"
        (navigate)="opened = opened + 1"
      />
    }
  `,
})
class Host {
  readonly shown = signal(true);
  readonly build = signal(build);
  readonly gateway = signal<string | null>("2026.12.3");
  opened = 0;
}

@Component({
  imports: [BuildLabel, Menu, MenuTrigger],
  template: `
    <button type="button" id="open" [appMenuTrigger]="menu">Open</button>
    <app-menu
      #menu
      label="Identity"
      [items]="entries(about)"
      (itemSelect)="$event.preventDefault(); chosen.push($event.detail.id)"
    />
    <ng-template #about><app-build-label variant="identity" [build]="build" /></ng-template>
  `,
})
class MenuPage {
  readonly build = build;
  readonly chosen: string[] = [];
  entries(content: Extract<MenuEntry, { kind: "content" }>["content"]): MenuEntry[] {
    return [
      { id: "settings", label: "Settings" },
      { kind: "content", id: "about", content },
    ];
  }
}

const link = (root: ParentNode) => root.querySelector<HTMLAnchorElement>("app-build-label a");
const card = () => document.querySelector<HTMLElement>("app-build-commit-copy")?.closest(".card");
const text = (element: Element | null | undefined) =>
  element?.textContent.replaceAll(/\s+/gu, " ").trim();

async function openCard(root: ParentNode) {
  link(root)!.focus();
  await vi.waitFor(() => expect(card()).toBeTruthy(), { timeout: 2_000 });
}

afterEach(() => {
  vi.useRealTimers();
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  Reflect.deleteProperty(navigator, "clipboard");
});

it("names the build in a link to the About page", async () => {
  const { root, host, settle } = await renderPage(Host);
  expect(link(root)!.getAttribute("href")).toBe("/openclaw/settings/about");
  expect(link(root)!.getAttribute("aria-label")).toBeTruthy();
  expect(text(link(root))).toContain("2026.12.4");
  expect([...root.querySelectorAll(".symbol")].map((part) => text(part))).toContain("ö");
  link(root)!.click();
  expect(host.opened).toBe(1);
  link(root)!.addEventListener("click", (event) => event.preventDefault());
  link(root)!.dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true }),
  );
  expect(host.opened).toBe(1);
  await settle();
});

it("shows nothing for a build without a name", async () => {
  const { root, host, settle } = await renderPage(Host);
  host.gateway.set(null);
  host.build.set({ ...build, version: null, commit: null, branch: null } as ControlUiBuildInfo);
  await settle();
  expect(link(root)).toBeNull();
});

it("tells the commit, the time and the gateway in its card", async () => {
  const { root, host, settle } = await renderPage(Host);
  await openCard(root);
  expect(text(card()?.querySelector("strong"))).toBe("v2026.12.4");
  const values = () => [...card()!.querySelectorAll("dd")].map((value) => text(value));
  expect(values()[0]).toBe("0123456789ab");
  expect(values()[1]).toMatch(/Dec 20, 2026.*12:30 UTC/u);
  expect(values()[2]).toContain("2026.12.3");
  host.gateway.set(null);
  await settle();
  expect(values()[2]).toBe("Unavailable");
});

it("copies the commit, confirms it for a moment, and says when that failed", async () => {
  const writeText = vi.fn(async (_text: string) => undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const { root, settle } = await renderPage(Host);
  await openCard(root);
  const button = card()!.querySelector("button")!;
  expect(button.getAttribute("aria-label")).toBe("Copy full commit hash");
  button.click();
  await vi.waitFor(() => expect(button.dataset["copied"]).toBe("1"));
  expect(button.getAttribute("aria-label")).toBe("Commit hash copied");
  expect(writeText).toHaveBeenCalledExactlyOnceWith("0123456789ab");
  await wait(1_000);
  expect(button.dataset["copied"]).toBe("1");
  await vi.waitFor(() => expect(button.dataset["copied"]).toBeUndefined(), { timeout: 2_000 });
  document.execCommand = () => false;
  writeText.mockRejectedValueOnce(new Error("denied"));
  button.click();
  await vi.waitFor(() => expect(button.dataset["copied"]).toBe("0"));
  expect(button.getAttribute("aria-label")).toBe("Couldn’t copy. Try again.");
  await settle();
});

it("neither falls back nor reports once it is gone", async () => {
  let refuse = (_error: Error): void => undefined;
  const writeText = () => new Promise<void>((_resolve, reject) => (refuse = reject));
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const fallback = vi.fn(() => true);
  document.execCommand = fallback;
  const { root, host, settle } = await renderPage(Host);
  await openCard(root);
  const button = card()!.querySelector("button")!;
  button.click();
  host.shown.set(false);
  await settle();
  refuse(new Error("denied"));
  await settle();
  expect(fallback).not.toHaveBeenCalled();
  expect(button.dataset["copied"]).toBeUndefined();
});

it("is a row of the menu around it", async () => {
  const { host, get, settle } = await renderPage(MenuPage);
  get("#open").click();
  await settle();
  press("End");
  expect(focused()).toBe(link(document));
  expect(focused()!.getAttribute("role")).toBe("menuitem");
  press("Enter");
  expect(host.chosen).toEqual(["command:about"]);
});
