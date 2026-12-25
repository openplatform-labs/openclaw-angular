import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import type { PluginCatalogItem } from "@ui/lib/plugins/index.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { createPlugin } from "../state/testing/plugin-fixtures";
import { PluginLifecycle } from "./plugin-lifecycle";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

type Toggle = HTMLElementTagNameMap["cds-toggle"];

beforeEach(() => i18n.setLocale("en"));
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
});

async function mount(
  plugin: Partial<PluginCatalogItem> = {},
  inputs: Record<string, unknown> = {},
) {
  const fixture = TestBed.createComponent(PluginLifecycle);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  const set = async (next: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(next)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const { componentInstance: view } = fixture;
  const actions = {
    enabledChange: vi.fn(),
    uninstall: vi.fn(),
    openSettings: vi.fn(),
    ask: vi.fn(),
    signIn: vi.fn(),
  };
  for (const name of Object.keys(actions) as (keyof typeof actions)[]) {
    view[name].subscribe(actions[name]);
  }
  await set({
    plugin: createPlugin(plugin),
    canMutate: true,
    settingsHref: "/settings/plugins/workboard?view=settings",
    ...inputs,
  });
  return {
    root,
    set,
    ...actions,
    toggle: () => root.querySelector<Toggle>("cds-toggle"),
    status: () => root.querySelector('[role="status"]')?.textContent?.trim(),
    remove: () => root.querySelector<HTMLButtonElement>('button[aria-label^="Uninstall"]'),
  };
}

/** A click as Carbon reports it: the switch has already moved. */
function flip(toggle: Toggle | null) {
  toggle!.toggled = !toggle!.toggled;
  toggle!.dispatchEvent(
    new CustomEvent("cds-toggle-changed", { bubbles: true, detail: { toggled: toggle!.toggled } }),
  );
}

describe("turning a plugin on or off", () => {
  it("asks for the change and waits for the answer", async () => {
    const view = await mount();
    expect(view.status()).toBe("Disabled");
    flip(view.toggle());
    expect(view.enabledChange).toHaveBeenCalledExactlyOnceWith(true);
    expect(view.toggle()?.toggled).toBe(false);
    await view.set({ pending: "enable" });
    expect(view.status()).toBe("Enabling");
    expect(view.root.querySelector("app-switch")?.getAttribute("aria-busy")).toBe("true");
    await view.set({
      pending: undefined,
      plugin: createPlugin({ enabled: true, state: "enabled" }),
    });
    expect(view.status()).toBe("Enabled");
    expect(view.toggle()?.toggled).toBe(true);
  });

  it("does nothing while the plugin needs setup", async () => {
    const view = await mount({ state: "needs-setup" });
    flip(view.toggle());
    expect(view.enabledChange).not.toHaveBeenCalled();
    expect(view.toggle()?.hasAttribute("read-only")).toBe(true);
  });

  it("does nothing without permission and says why", async () => {
    const view = await mount({}, { canMutate: false, blockedReason: "Admin access required." });
    flip(view.toggle());
    expect(view.enabledChange).not.toHaveBeenCalled();
    expect(view.toggle()?.labelText).toBe("Workboard. Admin access required.");
  });
});

describe("uninstalling", () => {
  it("is offered only for plugins that can be removed", async () => {
    expect((await mount()).remove()).toBeNull();
    const view = await mount({ removable: true });
    expect(view.remove()?.getAttribute("aria-label")).toBe("Uninstall Workboard");
    view.remove()?.click();
    expect(view.uninstall).toHaveBeenCalledOnce();
  });

  it("stays reachable when it is blocked, and keeps other changes away", async () => {
    const view = await mount(
      { removable: true },
      { canMutate: false, blockedReason: "Admin access required." },
    );
    expect(view.remove()?.disabled).toBe(false);
    expect(view.remove()?.getAttribute("aria-disabled")).toBe("true");
    view.remove()?.click();
    expect(view.uninstall).not.toHaveBeenCalled();
    await view.set({ canMutate: true, blockedReason: null, pending: "disable" });
    expect(view.remove()?.getAttribute("aria-disabled")).toBe("true");
    view.remove()?.click();
    expect(view.uninstall).not.toHaveBeenCalled();
  });
});

describe("the other actions", () => {
  it("puts the missing account in the place of the switch", async () => {
    const view = await mount({ enabled: true, state: "enabled" }, { signInServer: "docs" });
    expect(view.toggle()).toBeNull();
    const connect = view.root.querySelector<HTMLButtonElement>(
      "button.plugin-catalog-detail__sign-in",
    )!;
    expect(connect.getAttribute("aria-label")).toContain("docs");
    connect.click();
    expect(view.signIn).toHaveBeenCalledExactlyOnceWith("docs");
    await view.set({ plugin: createPlugin() });
    expect(view.toggle()).not.toBeNull();
  });

  it("opens the settings here, and in a new tab with a modifier", async () => {
    const view = await mount();
    const link = view.root.querySelector<HTMLAnchorElement>("a.plugin-catalog-detail__settings")!;
    expect(link.getAttribute("aria-label")).toBe("Settings");
    expect(link.getAttribute("href")).toBe("/settings/plugins/workboard?view=settings");
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(view.openSettings).toHaveBeenCalledOnce();
    const other = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
    link.addEventListener("click", (event) => event.preventDefault(), { once: true });
    link.dispatchEvent(other);
    expect(view.openSettings).toHaveBeenCalledOnce();
  });

  it("asks about the plugin only when that is possible", async () => {
    const view = await mount();
    expect(view.root.querySelector("app-plugin-ask-action")).toBeNull();
    await view.set({ canAsk: true });
    view.root.querySelector<HTMLElement>("app-plugin-ask-action cds-button")!.click();
    expect(view.ask).toHaveBeenCalledOnce();
  });
});
