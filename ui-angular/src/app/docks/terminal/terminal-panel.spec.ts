import { signal } from "@angular/core";
import { terminalIntentQueue } from "@ui/components/terminal/terminal-pending-actions.ts";
import { DialogService } from "../../core/dialogs/dialog.service";
import { provideUiDialogs } from "../../core/dialogs/ui-dialogs";
import { createTerminalOpeningInput } from "./substitutes/terminal-restore-input";
import {
  createGatewayDouble,
  createRendererDouble,
  forgetPanels,
  mountPanel,
} from "./testing/mount-panel";
import { TestBed } from "@angular/core/testing";

beforeEach(forgetPanels);

const chat = { available: true, embedded: true } as const;

describe("the panel on the element of a component", () => {
  it("starts once its element is in the document", async () => {
    const { renderer, created } = createRendererDouble();
    const gateway = createGatewayDouble();
    const parent = document.createElement("div");
    const mounted = vi.fn();
    const { panel, find } = mountPanel(
      { ...chat, client: gateway.client },
      { renderer, parent, mounted },
    );
    TestBed.tick();
    expect(panel.attached()).toBe(false);
    expect(gateway.calls("terminal.open")).toEqual([]);

    document.body.append(parent);
    onTestFinished(() => parent.remove());
    panel.connect();
    expect(panel.attached()).toBe(true);
    expect(mounted).toHaveBeenCalledExactlyOnceWith(panel.element);
    await vi.waitFor(() => expect(panel.element.hostedTabs[0]?.className).toBe("is-live"));
    expect(created).toHaveLength(1);
    expect(find(".tp-viewport")?.contains(created[0]!.options.parent)).toBe(true);
  });

  it("follows the signals that its inputs read", async () => {
    const { renderer } = createRendererDouble();
    const gateway = createGatewayDouble();
    const available = signal(false);
    const { panel, find } = mountPanel(
      {
        embedded: true,
        client: gateway.client,
        get available() {
          return available();
        },
      },
      { renderer },
    );
    await vi.waitFor(() => expect(panel.attached()).toBe(true));
    expect(find(".tp")).toBeNull();
    available.set(true);
    await vi.waitFor(() => expect(find(".tp")).not.toBeNull());
    expect(panel.element.available).toBe(true);
    await vi.waitFor(() => expect(panel.element.hostedTabs[0]?.className).toBe("is-live"));
  });

  it("keeps the agent of a request until its input changes", async () => {
    const { renderer } = createRendererDouble();
    const { client } = createGatewayDouble();
    const agentId = signal("main");
    const { panel, element } = mountPanel(
      {
        client,
        available: true,
        get agentId() {
          return agentId();
        },
      },
      { renderer },
    );
    await vi.waitFor(() => expect(panel.attached()).toBe(true));
    element.handleToggleRequest(new CustomEvent("toggle", { detail: { agentId: "research" } }));
    expect(element.agentId).toBe("research");
    agentId.set("ops");
    expect(element.agentId).toBe("ops");
  });

  it("ends its shells, listeners and registration with the component", async () => {
    const { renderer, created } = createRendererDouble();
    const gateway = createGatewayDouble();
    const unmount = vi.fn();
    const { panel, destroy } = mountPanel(
      { ...chat, client: gateway.client },
      { renderer, mounted: () => unmount },
    );
    await vi.waitFor(() => expect(panel.element.hostedTabs[0]?.className).toBe("is-live"));
    expect(gateway.listeners.size).toBe(1);
    destroy();
    expect(unmount).toHaveBeenCalledOnce();
    expect(created[0]!.emulator.dispose).toHaveBeenCalledOnce();
    expect(gateway.listeners.size).toBe(0);
    // The Gateway keeps the shell, so that the next panel finds it again.
    expect(gateway.calls("terminal.close")).toEqual([]);
  });

  it("stops listening for the pointer when it is destroyed during a drag", async () => {
    const { renderer } = createRendererDouble();
    const { client } = createGatewayDouble();
    const { element, panel, find, destroy } = mountPanel({ client, available: true }, { renderer });
    await vi.waitFor(() => expect(panel.attached()).toBe(true));
    element.toggle();
    await vi.waitFor(() => expect(find(".tp-resizer")).not.toBeNull());
    const listeners = new Set<unknown>();
    const add = vi.spyOn(window, "addEventListener").mockImplementation((...[type, listener]) => {
      if (type.startsWith("pointer")) {
        listeners.add(listener);
      }
    });
    const remove = vi.spyOn(window, "removeEventListener").mockImplementation((...args) => {
      listeners.delete(args[1]);
    });
    onTestFinished(() => {
      add.mockRestore();
      remove.mockRestore();
    });
    find(".tp-resizer")!.setPointerCapture = () => {};
    find(".tp-resizer")!.hasPointerCapture = () => false;
    find(".tp-resizer")!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    expect(listeners.size).toBeGreaterThan(0);
    destroy();
    expect(listeners.size).toBe(0);
    const { style } = document.documentElement;
    expect(style.getPropertyValue("--oc-terminal-reserve-bottom")).toBe("0px");
    expect(style.getPropertyValue("--oc-terminal-reserve-right")).toBe("0px");
  });
});

it("tells why no terminal can be shown, and starts no shell, when the emulator fails", async () => {
  const gateway = createGatewayDouble();
  const { renderer } = createRendererDouble();
  const createTerminal = () => Promise.reject(new Error("No canvas"));
  const { find, panel } = mountPanel(
    { ...chat, client: gateway.client },
    { renderer: { ...renderer, createTerminal } },
  );
  await vi.waitFor(() => expect(find(".tp-error[role=alert]")?.textContent).toContain("No canvas"));
  expect(gateway.calls("terminal.open")).toEqual([]);
  expect(panel.element.hostedTabs).toEqual([]);
  expect(find(".tp-host")).toBeNull();
});

describe("the list of sessions of an embedded panel", () => {
  it("opens first, and stays closed after a terminal was chosen", async () => {
    const { renderer } = createRendererDouble();
    const { client } = createGatewayDouble();
    const themeMode = signal<"dark" | "light">("dark");
    const { find, panel } = mountPanel(
      {
        ...chat,
        client,
        get themeMode() {
          return themeMode();
        },
      },
      { renderer },
    );
    await vi.waitFor(() => expect(find(".tp-session.is-current")).not.toBeNull());
    expect(find(".tp-viewport")?.getAttribute("aria-hidden")).toBe("true");
    find(".tp-session.is-current")!.click();
    await vi.waitFor(() => expect(find(".tp-session-menu")).toBeNull());
    expect(find(".tp-composer input")).not.toBeNull();
    themeMode.set("light");
    TestBed.tick();
    await panel.element.updateComplete;
    expect(find(".tp-session-menu")).toBeNull();
    await vi.waitFor(() => expect(terminalIntentQueue.hasActions).toBe(false));
  });

  it("gives way to a terminal that an agent asked for before the panel was there", async () => {
    const { renderer } = createRendererDouble();
    const { client } = createGatewayDouble();
    await terminalIntentQueue.queue(
      { kind: "restore", agentId: null },
      { deferUntilHostChange: true },
    );
    const { find } = mountPanel({ ...chat, client }, { renderer });
    await vi.waitFor(() => expect(find(".tp-composer input")).not.toBeNull());
    expect(find(".tp-viewport--covered")).toBeNull();
    await vi.waitFor(() => expect(terminalIntentQueue.hasActions).toBe(false));
  });

  it("leaves the focus alone when the person typed while the code of the panel loaded", async () => {
    const { renderer, created } = createRendererDouble();
    const { client } = createGatewayDouble();
    const openingInput = TestBed.runInInjectionContext(createTerminalOpeningInput);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    const { find } = mountPanel(
      { ...chat, client, sessionKey: "agent:main:main", openingInput },
      { renderer },
    );
    await vi.waitFor(() => expect(find(".tp-composer input")).not.toBeNull());
    await vi.waitFor(() => expect(find(".tp-viewport")?.getAttribute("aria-hidden")).toBe("false"));
    expect(created[0]!.emulator.terminal.focus).not.toHaveBeenCalled();
  });
});

it.each([false, true])(
  "closes a running shell on a phone only when confirmed (%s)",
  async (yes) => {
    const { renderer } = createRendererDouble();
    const gateway = createGatewayDouble();
    const confirm = vi.fn(async () => yes);
    TestBed.configureTestingModule({
      providers: [{ provide: DialogService, useValue: { confirm } }, provideUiDialogs()],
    });
    const { element } = mountPanel({ ...chat, mobile: true, client: gateway.client }, { renderer });
    await vi.waitFor(() => expect(element.hostedTabs[0]?.className).toBe("is-live"));
    await element.closeHostedTab(element.activeHostedTabId!);
    expect(confirm).toHaveBeenCalledOnce();
    expect(element.hostedTabs).toHaveLength(yes ? 0 : 1);
    expect(gateway.calls("terminal.close")).toEqual(yes ? [{ sessionId: "session-1" }] : []);
  },
);
