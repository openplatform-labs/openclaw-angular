import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  signal,
  type WritableSignal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type {
  ControlUiReplacement,
  ControlUiSurfaceProps,
} from "@openclaw-src/plugin-sdk/control-ui.ts";
import {
  composerProps,
  createInertViewHost,
  createViewRuntime,
  recordReplacement,
  replacement,
} from "@ui/plugins/control-ui-view.test-support.ts";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { TranscriptRowContext } from "../../../chat/transcript/engine/transcript-row-context";
import { flush, settle, waitFor } from "../../../chat/tools/cards/testing/settle";
import { provideContext } from "../testing/plugin-host";
import { PluginSurface } from "./plugin-surface";
import { PluginView } from "./plugin-view";

const label = signal("First");
const clicks = vi.fn();
const created = vi.fn();
const destroyed = vi.fn();

@Component({
  selector: "app-builtin",
  template: `<button class="builtin-action" (click)="click()">{{ label() }}</button>
    <input class="builtin-input" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Builtin {
  protected readonly label = label;
  protected readonly click = clicks;

  constructor() {
    created();
    inject(DestroyRef).onDestroy(destroyed);
  }
}

@Component({
  imports: [Builtin, PluginSurface, PluginView],
  template: `
    <ng-template
      [appPluginSurface]="surface"
      [surfaceProps]="props()"
      [companion]="companion"
      [presented]="presented()"
      [enabled]="enabled()"
      [retained]="retained"
      [replacementRef]="replacementRef"
    >
      <app-builtin />
      @if (page()) {
        <openclaw-plugin-view kind="pages" contributionKey="example/projects" />
      }
    </ng-template>
    <ng-template #companion><span class="companion">Companion</span></ng-template>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  static setup: { surface: "workspace" | "composer"; retained: boolean } = {
    surface: "workspace",
    retained: false,
  };
  readonly surface = Host.setup.surface;
  readonly retained = Host.setup.retained;
  readonly props = signal<ControlUiSurfaceProps["workspace" | "composer"]>(
    this.surface === "composer"
      ? composerProps()
      : { sessionKey: "main", agentId: "main", routeId: "chat" },
  );
  readonly presented = signal(true);
  readonly enabled = signal(true);
  readonly page = signal(false);
  readonly unused = input<string>();
  readonly release = vi.fn();
  readonly replacementRef = vi.fn((_element: HTMLElement) => this.release);
}

function mountSurface(
  initial?: ControlUiReplacement,
  setup: Partial<typeof Host.setup> = {},
  content: WritableSignal<boolean> = signal(true),
) {
  Host.setup = { surface: "workspace", retained: false, ...setup };
  const runtime = createViewRuntime(initial, { pluginId: "example" });
  provideContext(runtime.context, [
    { provide: TranscriptRowContext, useValue: { presented: content } },
  ]);
  const fixture = TestBed.createComponent(Host);
  const host = fixture.nativeElement as HTMLElement;
  document.body.append(host);
  onTestFinished(() => fixture.destroy());
  flush();
  return { ...runtime, host, page: fixture.componentInstance, destroy: () => fixture.destroy() };
}

afterEach(() => {
  document.body.replaceChildren();
  label.set("First");
  vi.clearAllMocks();
});

const builtin = (host: HTMLElement) => host.querySelector<HTMLButtonElement>(".builtin-action");
const pluginView = (host: HTMLElement) => host.querySelector<HTMLElement>("openclaw-plugin-view");

describe("a place that a plugin can replace", () => {
  it("keeps the built-in content alive through delegation and recovery", async () => {
    const source = mountSurface();
    const { host, page } = source;
    expect(pluginView(host)).toBeNull();
    builtin(host)!.click();
    expect(clicks).toHaveBeenCalledOnce();

    let fail = false;
    source.select(
      replacement("workspace", (container, context) => {
        context.mountDefault(container);
        return {
          update() {
            if (fail) {
              throw new Error("Replacement failed");
            }
          },
        };
      }),
    );
    await waitFor(() => expect(host.querySelector("[data-plugin-view-root]")).not.toBeNull());
    await settle();
    expect(host.querySelectorAll(".builtin-action")).toHaveLength(1);
    expect(page.replacementRef).toHaveBeenCalledExactlyOnceWith(pluginView(host));
    expect(page.release).not.toHaveBeenCalled();
    expect(host.querySelector(".companion")).toBeNull();
    const delegated = builtin(host)!;
    expect(delegated.closest("[data-plugin-view-root]")).not.toBeNull();
    label.set("Second");
    flush();
    expect(builtin(host)).toBe(delegated);
    expect(delegated.textContent).toBe("Second");
    delegated.click();
    expect(clicks).toHaveBeenCalledTimes(2);

    fail = true;
    source.invalidate();
    await settle();
    expect(host.querySelector("[role=alert]")?.textContent).toContain("Replacement failed");
    expect(host.querySelectorAll(".builtin-action")).toHaveLength(1);
    expect(builtin(host)?.textContent).toBe("Second");
    expect(host.querySelector(".companion")).toBeNull();
    expect(source.reportError).toHaveBeenCalledOnce();

    source.select();
    await settle();
    expect(pluginView(host)).toBeNull();
    expect(page.release).toHaveBeenCalledOnce();
    builtin(host)!.click();
    expect(clicks).toHaveBeenCalledTimes(3);
    source.destroy();
    expect(page.release).toHaveBeenCalledOnce();
    expect(destroyed).toHaveBeenCalledTimes(created.mock.calls.length);
    expect(source.listeners.size).toBe(0);
  });

  it("never makes the built-in content of a place that is drawn while it is replaced", async () => {
    const { view, mount } = recordReplacement("composer", "Plugin composer");
    const first = mountSurface(view, { surface: "composer" });
    await waitFor(() => expect(mount).toHaveBeenCalledOnce());
    expect(first.host.textContent).toContain("Plugin composer");
    // With the code here, the replacement is there with the first drawing.
    const again = TestBed.createComponent(Host);
    onTestFinished(() => again.destroy());
    again.detectChanges();
    expect(pluginView(again.nativeElement as HTMLElement)).not.toBeNull();
    expect(created).not.toHaveBeenCalled();
  });

  it("restores our controls when a replacement stops showing the built-in content", async () => {
    let stopDefault: (() => void) | undefined;
    const toolbar = document.createElement("button");
    const status = document.createElement("output");
    const clicked = vi.fn();
    toolbar.addEventListener("click", clicked);
    const { host } = mountSurface(
      replacement("composer", (container, context) => {
        container.append(toolbar);
        stopDefault = context.mountDefault(container);
        container.append(status);
        return { dispose: () => stopDefault?.() };
      }),
      { surface: "composer" },
    );
    await waitFor(() => expect(host.querySelector("[data-plugin-view-root]")).not.toBeNull());
    await settle();
    expect(host.querySelector("openclaw-plugin-view[data-plugin-composer]")).not.toBeNull();
    expect(host.querySelectorAll(".builtin-action")).toHaveLength(1);
    expect(host.querySelector(".companion")).toBeNull();
    const order = [toolbar, builtin(host)!, status];
    expect([...host.querySelectorAll("button, output")]).toEqual(order);
    stopDefault?.();
    await settle();
    expect(host.querySelector(".companion")).not.toBeNull();
    expect(builtin(host)).toBeNull();
    expect(toolbar.isConnected && status.isConnected).toBe(true);
    toolbar.click();
    expect(clicked).toHaveBeenCalledOnce();
  });

  it("recovers the composer after a failed mount publishes an error", async () => {
    const healthy = replacement("composer", (container) => {
      container.textContent = "Healthy composer";
    });
    const { host, select, reportError, invalidate, page } = mountSurface(healthy, {
      surface: "composer",
    });
    reportError.mockImplementation(invalidate);
    await waitFor(() => expect(host.textContent).toContain("Healthy composer"));
    const failure = new Error("Composer failed");
    select(
      replacement("composer", () => {
        throw failure;
      }),
    );
    await settle();
    expect(host.querySelectorAll(".builtin-action")).toHaveLength(1);
    expect(host.querySelector(".companion")).toBeNull();
    expect(reportError).toHaveBeenCalledWith("example", failure);
    expect(host.querySelector("[role=alert]")?.textContent).toContain(failure.message);
    const field = host.querySelector<HTMLInputElement>(".builtin-input")!;
    field.value = "Unsent input";
    field.focus();
    page.props.set(composerProps());
    await settle();
    expect(host.querySelector(".builtin-input")).toBe(field);
    expect(field.value).toBe("Unsent input");
    expect(document.activeElement).toBe(field);
    select(healthy);
    await settle();
    expect(host.textContent).toContain("Healthy composer");
    expect(builtin(host)).toBeNull();
    expect(host.querySelector(".companion")).not.toBeNull();
    expect(host.querySelector("[role=alert]")).toBeNull();
  });

  it.each(["surface", "content"])(
    "parks the selection while the %s is hidden and keeps the mounted view",
    async (presentation) => {
      const content = signal(true);
      const { host, page, listeners, select } = mountSurface(undefined, {}, content);
      const presented = presentation === "surface" ? page.presented : content;
      const shown = builtin(host);
      const { contexts, dispose, mount, view } = recordReplacement(
        "workspace",
        "Retained plugin state",
        true,
      );
      presented.set(false);
      flush();
      expect(listeners.size).toBe(0);
      select(view);
      await settle();
      expect(mount).not.toHaveBeenCalled();
      expect(builtin(host)).toBe(shown);

      presented.set(true);
      await waitFor(() => expect(mount).toHaveBeenCalledOnce());
      const root = host.querySelector("[data-plugin-view-root]");
      presented.set(false);
      await waitFor(() => expect(contexts.at(-1)?.presented).toBe(false));
      expect(host.querySelector("[data-plugin-view-root]")).toBe(root);
      expect(root?.textContent).toBe("Retained plugin state");
      expect(dispose).not.toHaveBeenCalled();
      presented.set(true);
      await waitFor(() => expect(contexts.at(-1)?.presented).toBe(true));
      expect(mount).toHaveBeenCalledOnce();
    },
  );

  it("shows its own content while it is off", async () => {
    const record = recordReplacement("workspace", "Plugin workspace");
    const { host, page, select } = mountSurface();
    page.enabled.set(false);
    select(record.view);
    await settle();
    expect(builtin(host)).not.toBeNull();
    expect(record.mount).not.toHaveBeenCalled();
    page.enabled.set(true);
    await waitFor(() => expect(record.mount).toHaveBeenCalledOnce());
    page.enabled.set(false);
    await settle();
    expect(record.dispose).toHaveBeenCalledOnce();
    expect(builtin(host)).not.toBeNull();
  });

  it("moves the one instance of retained content into a replacement and back", async () => {
    let target: HTMLElement | undefined;
    const { host, select, destroy } = mountSurface(undefined, { retained: true });
    const kept = builtin(host)!;
    host.querySelector<HTMLInputElement>("input")!.value = "Typed";
    let show: (() => () => void) | undefined;
    select(
      replacement("workspace", (container, context) => {
        target = container;
        show = () => context.mountDefault(container);
      }),
    );
    await waitFor(() => expect(target).toBeDefined());
    expect(kept.isConnected).toBe(false);
    const stop = show!();
    expect(target!.contains(kept)).toBe(true);
    expect(host.querySelector(".companion")).toBeNull();
    label.set("Moved");
    flush();
    expect(kept.textContent).toBe("Moved");
    stop();
    expect(kept.isConnected).toBe(false);
    show!();
    select();
    await settle();
    expect(builtin(host)).toBe(kept);
    expect(host.querySelector("input")?.value).toBe("Typed");
    expect(created).toHaveBeenCalledOnce();
    destroy();
    expect(destroyed).toHaveBeenCalledOnce();
  });

  it("mounts a page inside the content that a replacement shows later", async () => {
    const source = mountSurface();
    const page = recordReplacement("workspace", "Projects page");
    const { signal: alive } = new AbortController();
    const host = createInertViewHost(alive);
    Object.assign(source.context.plugins, {
      registrations: () => [{ key: "example/projects", value: page.view, host, signal: alive }],
    });
    source.select(
      replacement("workspace", (container, context) => {
        source.page.page.set(true);
        queueMicrotask(() => context.mountDefault(container));
      }),
    );
    await waitFor(() => expect(source.host.textContent).toContain("Projects page"));
    const pageView = page.roots[0]!.closest("openclaw-plugin-view")!;
    pageView.parentNode!.insertBefore(pageView, pageView.nextSibling);
    await settle();
    expect(page.mount).toHaveBeenCalledOnce();
    expect(page.dispose).not.toHaveBeenCalled();
  });
});
