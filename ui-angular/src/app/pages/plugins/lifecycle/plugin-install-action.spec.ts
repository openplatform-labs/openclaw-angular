import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import type { PluginInstallProgress } from "@ui/pages/plugins/install-progress.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { focused, renderPage } from "../../../shared/floating/testing/fixture";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { PluginInstallAction, type PluginInstallActionHandle } from "./plugin-install-action";

prepareJsdomForPopovers();

const running: PluginInstallProgress = {
  startedAt: Date.now() - 5_000,
  activities: [
    { activityId: "1", stage: "download", status: "completed" },
    { activityId: "2", stage: "dependencies", status: "started" },
  ],
};
const failure = {
  title: "Installation saved",
  recovery: "Check the plugin before you try again.",
  detail: "Error: download failed",
};
const stopped: PluginInstallProgress = { ...running, finishedAt: Date.now(), failure };
const retryable: PluginInstallProgress = {
  ...stopped,
  retry: { kind: "install", request: { source: "clawhub", packageName: "calendar" } },
};
const reloadable: PluginInstallProgress = {
  ...stopped,
  retry: { kind: "reload", pluginId: "calendar" },
};

@Component({
  imports: [PluginInstallAction],
  template: `
    <app-plugin-install-action
      pluginName="Calendar"
      [progress]="progress()"
      [busy]="busy()"
      [disabled]="disabled()"
      [rowRetry]="rowRetry()"
      [register]="register"
      (install)="install()"
      (retry)="retry()"
    />
    <button id="elsewhere" type="button">Elsewhere</button>
  `,
})
class Host {
  readonly progress = signal<PluginInstallProgress | undefined>(undefined);
  readonly busy = signal(false);
  readonly disabled = signal(false);
  readonly rowRetry = signal(false);
  readonly install = vi.fn();
  readonly retry = vi.fn();
  readonly unregister = vi.fn();
  handle: PluginInstallActionHandle | undefined;
  readonly register = (handle: PluginInstallActionHandle) => {
    this.handle = handle;
    return this.unregister;
  };
}

beforeEach(() => i18n.setLocale("en"));
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
});

async function mount(state: Partial<Record<"busy" | "disabled" | "rowRetry", boolean>> = {}) {
  const page = await renderPage(Host);
  const action = page.root.querySelector("app-plugin-install-action")!;
  const button = action.querySelector<HTMLButtonElement>("button.action")!;
  for (const [name, value] of Object.entries(state)) {
    page.host[name as keyof typeof state].set(value);
  }
  await page.settle();
  return {
    ...page,
    action,
    button,
    text: () => button.textContent?.trim(),
    details: () => action.querySelector<HTMLElement>("app-plugin-install-progress"),
    async show(progress: PluginInstallProgress | undefined, busy = false) {
      page.host.progress.set(progress);
      page.host.busy.set(busy);
      await page.settle();
    },
    async mouse(type: "mouseenter" | "mouseleave") {
      action.dispatchEvent(new MouseEvent(type));
      await page.settle();
    },
    async click(target: HTMLElement = button) {
      target.click();
      await page.settle();
    },
  };
}

describe("before and during an installation", () => {
  it("installs once and names the plugin", async () => {
    const view = await mount();
    expect(view.text()).toBe("Install");
    expect(view.button.getAttribute("aria-label")).toBe("Install Calendar");
    expect(view.button.getAttribute("aria-expanded")).toBeNull();
    await view.click();
    expect(view.host.install).toHaveBeenCalledOnce();
    view.host.disabled.set(true);
    await view.settle();
    expect(view.button.disabled).toBe(true);
  });

  it("stays the same button and shows the steps after a click", async () => {
    const view = await mount({ disabled: true });
    await view.show(running, true);
    expect(view.root.querySelector("button.action")).toBe(view.button);
    expect(view.text()).toBe("Installing…");
    expect(view.button.disabled).toBe(false);
    expect(view.button.getAttribute("aria-busy")).toBe("true");
    expect(view.button.getAttribute("aria-expanded")).toBe("false");
    await view.click();
    expect(view.host.install).not.toHaveBeenCalled();
    expect(view.button.getAttribute("aria-expanded")).toBe("true");
    const steps = [...view.details()!.querySelectorAll("li")];
    expect(steps.map((step) => step.dataset["status"])).toEqual(["completed", "started"]);
    expect(view.details()!.getAttribute("role")).toBe("status");
    await view.mouse("mouseleave");
    expect(view.button.getAttribute("aria-expanded")).toBe("true");
    await view.click();
    expect(view.button.getAttribute("aria-expanded")).toBe("false");
  });

  it("shows the steps while the mouse or the focus is there", async () => {
    const view = await mount();
    await view.show(running);
    await view.mouse("mouseenter");
    expect(view.action.hasAttribute("data-open")).toBe(true);
    await view.mouse("mouseleave");
    expect(view.action.hasAttribute("data-open")).toBe(false);
    view.button.focus();
    await view.settle();
    expect(view.action.hasAttribute("data-open")).toBe(true);
    view.get("#elsewhere").focus();
    await view.settle();
    expect(view.action.hasAttribute("data-open")).toBe(false);
  });

  it("lets the page close the steps before Escape leaves it", async () => {
    const view = await mount();
    await view.show(running);
    view.button.focus();
    await view.click();
    expect(view.host.handle?.open).toBe(true);
    view.host.handle?.dismiss();
    await view.settle();
    expect(view.host.handle?.open).toBe(false);
    expect(focused()).toBe(view.button);
    view.fixture.destroy();
    expect(view.host.unregister).toHaveBeenCalledOnce();
  });
});

describe("after a failure", () => {
  it("shows why and what to do when nothing can be repeated", async () => {
    const view = await mount();
    await view.show(stopped);
    expect(view.text()).toBe("View status");
    expect(view.button.getAttribute("aria-label")).toBe("View status of Calendar installation");
    await view.click();
    expect(view.host.install).not.toHaveBeenCalled();
    const text = view.details()!.textContent;
    expect(text).toContain(failure.title);
    expect(text).toContain(failure.recovery);
    expect(view.details()!.querySelector("details")?.textContent).toContain(failure.detail);
    expect(view.details()!.querySelectorAll('li[data-status="failed"]')).toHaveLength(1);
  });

  it("repeats an installation on the page of the plugin", async () => {
    const view = await mount();
    await view.show(retryable);
    expect(view.text()).toBe("Retry install");
    await view.click();
    expect(view.host.install).toHaveBeenCalledOnce();
    expect(view.host.retry).not.toHaveBeenCalled();
  });

  it("does not offer to install again what is already saved", async () => {
    const view = await mount();
    await view.show(reloadable);
    expect(view.text()).toBe("View status");
  });

  it("repeats either step from a list and keeps the details one tap away", async () => {
    const view = await mount({ rowRetry: true });
    await view.show(reloadable);
    expect(view.text()).toBe("Retry");
    await view.click();
    expect(view.host.retry).toHaveBeenCalledOnce();
    expect(view.host.install).not.toHaveBeenCalled();
    const details = view.action.querySelector<HTMLElement>("button.touch-details")!;
    await view.click(details);
    expect(details.getAttribute("aria-expanded")).toBe("true");
    expect(view.details()!.querySelector("details")).toBeNull();
    expect(view.details()!.textContent).toContain(failure.detail);
    view.host.disabled.set(true);
    await view.settle();
    expect(view.button.disabled).toBe(true);
  });
});
