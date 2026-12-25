import {
  ApplicationRef,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { availableLinkReaders } from "@ui/app/link-reader-routing.ts";
import { LINK_READER_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { ShellFrame } from "../../shell/frame/shell-frame";
import { mountFrame } from "../../shell/frame/testing/frame-fixture";
import { ShellLinkReader } from "./shell-link-reader";
import "./testing/page.setup";
import { itemDocument, itemUrl, readerCapabilities } from "./testing/reader-fixture";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

async function mountShellLinkReader(path = "/usage", { mobile = false } = {}) {
  onTestFinished(installDialogPolyfill());
  const read = vi.fn((_params: unknown): unknown => itemDocument(1));
  const page = await mountFrame(path, {
    mobile,
    handlers: {
      "agents.list": () => ({
        defaultId: "main",
        mainKey: "main",
        scope: "per-sender",
        agents: [{ id: "main" }],
      }),
      "plugins.uiDescriptors": () => readerCapabilities,
      "forge.item": read,
    },
  });
  await page.connect();
  page.socket.current().emit("plugins.controlUi.changed", { revision: "readers" });
  await vi.waitFor(() =>
    expect(availableLinkReaders(page.context.gateway.snapshot)).toHaveLength(1),
  );
  const injector = createEnvironmentInjector(
    [{ provide: ShellFrame, useValue: page.frame }],
    TestBed.inject(EnvironmentInjector),
  );
  const reader = createComponent(ShellLinkReader, { environmentInjector: injector });
  const host: HTMLElement = reader.location.nativeElement;
  page.frame.element.append(host);
  TestBed.inject(ApplicationRef).attachView(reader.hostView);
  onTestFinished(() => {
    reader.destroy();
    injector.destroy();
  });
  await page.fixture.whenStable();
  const open = (detail: object) =>
    window.dispatchEvent(
      new CustomEvent(LINK_READER_PANEL_TOGGLE_EVENT, { detail, cancelable: true }),
    );
  return { ...page, host, read, open };
}

it("loads the dock for the first link, which it then reads", async () => {
  const { frame, host, read, open } = await mountShellLinkReader();
  expect(host.querySelector("openclaw-link-reader-panel")).toBeNull();
  const trigger = document.body.appendChild(document.createElement("button"));
  trigger.focus();
  open({ url: itemUrl(1), open: true, trigger });
  await vi.waitFor(() => expect(host.querySelector("h1")?.textContent).toBe("Item 1"), 10_000);
  expect(read).toHaveBeenCalledOnce();
  expect(frame.elements.linkReaderPanel).toBe(host.querySelector("openclaw-link-reader-panel"));
  expect(frame.pendingShellAction).toBeNull();
  expect(host.querySelector("openclaw-modal-dialog")).toBeNull();
  expect(host.hasAttribute("inert")).toBe(false);

  const dock = host.querySelector<HTMLElement>(".link-reader-panel")!;
  expect(dock.getAttribute("role")).toBe("region");
  expect(dock.getAttribute("aria-label")).toBe("Link reader");
  expect(dock.querySelector('[role="separator"]')?.getAttribute("aria-label")).toBe(
    "Resize link reader",
  );
  // The reader can go on with the page beside it.
  expect(document.activeElement).toBe(trigger);

  const content = dock.querySelector<HTMLElement>(".lr-content")!;
  content.focus();
  content.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }),
  );
  await vi.waitFor(() => expect(host.querySelector(".link-reader-panel")).toBeNull());
  expect(document.activeElement).toBe(trigger);
  trigger.remove();
});

it("opens a link of the address form and says what it does not know", async () => {
  const { host, read, open } = await mountShellLinkReader();
  open({ open: true, newTab: true });
  await vi.waitFor(() => expect(host.querySelector(".lr-url")).not.toBeNull(), 10_000);
  const field = host.querySelector<HTMLInputElement>(".lr-url")!;
  await vi.waitFor(() => expect(document.activeElement).toBe(field));
  const commit = (value: string) => {
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.form!.requestSubmit();
  };
  commit("https://nowhere.example/1");
  await vi.waitFor(() => expect(host.querySelector('[role="alert"]')).not.toBeNull());
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(host.querySelector('[role="alert"]')?.id).toBe(field.getAttribute("aria-describedby"));
  expect(read).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(field);
  commit(itemUrl(1));
  await vi.waitFor(() => expect(host.querySelector("h1")?.textContent).toBe("Item 1"));
  expect(document.activeElement).toBe(host.querySelector(".lr-content:not([hidden])"));
});

it("gives the focus back to the refresh button, unless the person went on", async () => {
  const { host, read, open } = await mountShellLinkReader();
  open({ url: itemUrl(1), open: true });
  await vi.waitFor(() => expect(host.querySelector("h1")).not.toBeNull(), 10_000);
  const refresh = host.querySelector<HTMLButtonElement>(".lr-refresh")!;
  const pressAndWait = async () => {
    const answer = Promise.withResolvers<unknown>();
    await vi.waitFor(() => expect(refresh.disabled).toBe(false));
    read.mockReturnValueOnce(answer.promise);
    refresh.focus();
    expect(document.activeElement).toBe(refresh);
    refresh.click();
    await vi.waitFor(() => expect(refresh.disabled).toBe(true));
    expect(document.activeElement).toBe(host.querySelector(".lr-content"));
    return answer;
  };
  const first = await pressAndWait();
  first.resolve(itemDocument(1));
  await vi.waitFor(() => expect(document.activeElement).toBe(refresh));
  const second = await pressAndWait();
  const elsewhere = document.body.appendChild(document.createElement("button"));
  onTestFinished(() => elsewhere.remove());
  elsewhere.focus();
  second.resolve(itemDocument(1));
  await vi.waitFor(() => expect(refresh.disabled).toBe(false));
  expect(document.activeElement).toBe(elsewhere);
});

it("covers the page on a phone, without a resizer", async () => {
  const { host, open } = await mountShellLinkReader("/usage", { mobile: true });
  const trigger = document.body.appendChild(document.createElement("button"));
  trigger.focus();
  open({ url: itemUrl(1), open: true, trigger });
  await vi.waitFor(() => expect(host.querySelector("h1")).not.toBeNull(), 10_000);
  expect(host.querySelector('[role="separator"]')).toBeNull();
  // The page is behind it, so the focus goes along.
  expect(document.activeElement).toBe(host.querySelector(".lr-content"));
  host.querySelector<HTMLButtonElement>('button[aria-label="Close link reader"]')!.click();
  await vi.waitFor(() => expect(host.querySelector(".link-reader-panel")).toBeNull());
  expect(document.activeElement).toBe(trigger);
  trigger.remove();
});

it("leaves the room to the link reader of a chat", async () => {
  const { host, open } = await mountShellLinkReader("/chat");
  open({ url: itemUrl(1), open: true });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(host.querySelector("openclaw-link-reader-panel")).toBeNull();
});
