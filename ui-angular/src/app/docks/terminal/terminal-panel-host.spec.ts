import { TestBed } from "@angular/core/testing";
import { REGISTER_PANEL_HOST } from "../../chat/side-panel/region/panel-host";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { findButton, mountHost, settled } from "./testing/mount-host";
import { createGatewayDouble, createRendererDouble, forgetPanels } from "./testing/mount-panel";

prepareJsdomForCarbon();
beforeEach(forgetPanels);

const label = (element: Element | null) => element?.getAttribute("aria-label");
const labels = (parent: ParentNode | null) =>
  [...(parent?.querySelectorAll("button[aria-label]") ?? [])].map(label);
const outside = () => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));

describe("a dock", () => {
  it("shows nothing until it opens, then its tabs, its terminal and its buttons", async () => {
    const { element, find, live, created } = mountHost();
    await settled();
    expect(find(".tp")).toBeNull();
    expect(element.hasAttribute("embedded")).toBe(false);
    expect(element.hasAttribute("data-sidebar-panel-host")).toBe(false);

    await live();
    const panel = find("app-dock-panel.tp")!;
    expect(panel.classList).toContain("tp--bottom");
    expect(label(panel)).toBe("Terminal");
    const tab = find('[role="tab"]')!;
    const viewport = find(".tp-viewport")!;
    expect(tab.getAttribute("aria-controls")).toBe(viewport.id);
    expect(viewport.getAttribute("aria-labelledby")).toBe(tab.id);
    expect(viewport.contains(created[0]!.options.parent)).toBe(true);
    expect(labels(find(".tp-actions"))).toEqual([
      "Add files to terminal",
      "Dock to right",
      "Hide terminal",
    ]);
    expect(label(find('[role="separator"]'))).toBe("Resize terminal panel");
  });

  it("opens, chooses and closes shells through its tabs", async () => {
    const { element, find, button, gateway, live } = mountHost();
    await live();
    const viewport = find(".tp-viewport");
    button("New terminal session").click();
    await vi.waitFor(() => expect(element.hostedTabs).toHaveLength(2));
    await vi.waitFor(() => expect(element.hostedTabs[1]?.className).toBe("is-live"));
    await settled();
    const tabs = element.querySelectorAll<HTMLElement>('[role="tab"]');
    expect([...tabs].map((tab) => tab.getAttribute("aria-selected"))).toEqual(["false", "true"]);
    tabs[0]!.click();
    await settled();
    expect(element.activeHostedTabId).toBe(element.hostedTabs[0]!.id);
    expect(find(".tp-viewport")).toBe(viewport);

    button("Close terminal session: zsh").click();
    await vi.waitFor(() => expect(element.hostedTabs).toHaveLength(1));
    expect(gateway.calls("terminal.close")).toEqual([{ sessionId: "session-1" }]);
  });

  it("moves to the side, over the page and back, and hides", async () => {
    const { button, element, find, live } = mountHost();
    await live();
    const viewport = find(".tp-viewport");
    button("Dock to right").click();
    await settled();
    expect(find(".tp--right")).not.toBeNull();
    expect(labels(find(".tp-dock-modes"))).toEqual(["Dock to bottom", "Fill main content area"]);
    expect(button("Open terminal in new window").hasAttribute("data-new-tab-action")).toBe(true);
    button("Fill main content area").click();
    await settled();
    expect(find(".tp--main")).not.toBeNull();
    expect(find('[role="separator"]')).toBeNull();
    button("Dock to bottom").click();
    await settled();
    expect(find(".tp--bottom")).not.toBeNull();
    expect(find(".tp-viewport")).toBe(viewport);
    button("Hide terminal").click();
    await settled();
    expect(find(".tp")).toBeNull();
    expect(element.terminalPanelOpen).toBe(false);
  });

  it("lists the sessions in a popup that gives the focus back", async () => {
    const gateway = createGatewayDouble();
    const { button, find, live } = mountHost({}, { gateway });
    await live();
    button("New terminal session").click();
    await vi.waitFor(() => expect(label(find(".tp-sessions"))).toBe("Terminal sessions"));
    const trigger = button("Terminal sessions");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    trigger.click();
    await vi.waitFor(() => expect(find(".tp-session")).not.toBeNull());
    const menu = find('app-terminal-session-menu[role="dialog"]')!;
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-controls")).toBe(menu.id);
    await vi.waitFor(() => expect(label(document.activeElement)).toBe("Refresh"));
    // A tooltip would take the first Escape for itself.
    expect(document.activeElement!.hasAttribute("title")).toBe(false);

    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await settled();
    expect(find("app-terminal-session-menu")).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));

    trigger.click();
    await vi.waitFor(() => expect(find("app-terminal-session-menu")).not.toBeNull());
    outside();
    await settled();
    expect(find("app-terminal-session-menu")).toBeNull();
  });
});

describe("a lost connection", () => {
  it("pauses the input and keeps the terminal", async () => {
    const { button, find, live, setInputs } = mountHost();
    await live();
    const viewport = find(".tp-viewport")!;
    setInputs({ gatewayConnected: false });
    await settled();
    const notice = find('.tp-error[role="status"]')!;
    expect(notice.textContent).toContain("Terminal input is paused.");
    expect(viewport.getAttribute("aria-disabled")).toBe("true");
    expect(button("Add files to terminal").disabled).toBe(true);
    expect(button("New terminal session").disabled).toBe(true);
    expect(button("Close terminal session: zsh").disabled).toBe(true);
    expect(find(".tp-viewport")).toBe(viewport);
    expect(find(".tp-host")).not.toBeNull();

    setInputs({ gatewayConnected: true });
    await settled();
    expect(find(".tp-error")).toBeNull();
    expect(viewport.getAttribute("aria-disabled")).toBe("false");
  });
});

it("says why the emulator does not start, instead of an empty panel", async () => {
  const { renderer } = createRendererDouble();
  const createTerminal = () => Promise.reject(new Error("No canvas"));
  const { find } = mountHost({ embedded: true }, { renderer: { ...renderer, createTerminal } });
  await vi.waitFor(() =>
    expect(find('.tp-error[role="alert"]')?.textContent).toContain("No canvas"),
  );
  expect(find("app-panel-empty-state")).toBeNull();
  expect(find(".tp-error cds-button")).toBeNull();
});

it("tries again to find the shells of the last visit when the Gateway did not list them", async () => {
  sessionStorage.setItem("openclaw.terminal.sessions.v1:page:null", JSON.stringify(["kept"]));
  const gateway = createGatewayDouble();
  const answer = vi.mocked(gateway.client.request);
  const usual = answer.getMockImplementation()!;
  const kept = { sessionId: "kept", agentId: "main", shell: "/bin/zsh", cwd: "/kept" };
  let fails = true;
  answer.mockImplementation(async (method, ...rest) => {
    if (method === "terminal.list") {
      if (fails) {
        throw new Error("No answer");
      }
      return { sessions: [{ ...kept, confined: false, attached: false, createdAtMs: 1 }] };
    }
    return method === "terminal.attach"
      ? { ...kept, confined: false, buffer: "", seq: 0 }
      : usual(method, ...rest);
  });
  const { element, find } = mountHost(
    { embedded: true, fullscreen: true, page: true },
    { gateway },
  );
  await vi.waitFor(() =>
    expect(find('.tp-error[role="alert"]')?.textContent).toContain("No answer"),
  );
  await settled();
  const retry = find(".tp-error cds-button")!;
  expect(retry.textContent.trim()).toBe("Retry");
  fails = false;
  retry.click();
  await vi.waitFor(() => expect(element.hostedTabs[0]?.className).toBe("is-live"));
  await settled();
  expect(find(".tp-error")).toBeNull();
  expect(gateway.calls("terminal.open")).toEqual([]);
});

describe("an embedded panel", () => {
  it("covers its terminal with the list of sessions, and then has a bar and an input", async () => {
    const { created, element, find, live } = mountHost({ embedded: true });
    await live();
    expect(element.hasAttribute("embedded")).toBe(true);
    await vi.waitFor(() => expect(find(".tp-session.is-current")).not.toBeNull());
    const viewport = find(".tp-viewport")!;
    expect(find('app-terminal-session-menu[role="region"]')).not.toBeNull();
    expect(viewport.hasAttribute("inert")).toBe(true);
    expect(viewport.getAttribute("aria-hidden")).toBe("true");
    find(".tp-session.is-current")!.click();
    await vi.waitFor(() => expect(find("app-terminal-session-menu")).toBeNull());
    expect(viewport.hasAttribute("inert")).toBe(false);
    expect(find(".tp-rail__identity")?.textContent).toMatch(/zsh.*\/work/su);
    expect(labels(find(".tp-rail"))).toEqual(["Terminal sessions", "Dock to bottom"]);

    const input = find('input[aria-label="Terminal input"]') as HTMLInputElement;
    const send = findButton(element, "Send terminal input");
    expect(send.disabled).toBe(true);
    input.value = "ls";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settled();
    expect(send.disabled).toBe(false);
    send.click();
    await settled();
    const { terminal } = created[0]!.emulator;
    expect(terminal.paste).toHaveBeenCalledExactlyOnceWith("ls");
    expect(terminal.input).toHaveBeenCalledExactlyOnceWith("\r", true);
    expect(input.value).toBe("");
  });

  it("sends a line on Enter, however fast it was typed", async () => {
    const { created, find, live } = mountHost({ embedded: true, mobile: true });
    await live();
    const input = find('input[aria-label="Terminal input"]') as HTMLInputElement;
    const press = (options: KeyboardEventInit = {}) =>
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...options }),
      );
    const type = (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const { terminal } = created[0]!.emulator;
    press();
    type("変");
    press({ isComposing: true });
    expect(terminal.paste).not.toHaveBeenCalled();
    type("ls");
    // Nothing was rendered since, so the button is still off.
    press();
    expect(terminal.paste).toHaveBeenCalledExactlyOnceWith("ls");
    await settled();
    expect(input.value).toBe("");
  });

  it("has on a phone a page of sessions with a way back", async () => {
    const { button, find, live } = mountHost({ embedded: true, mobile: true });
    await live();
    const sessions = button("Terminal sessions");
    expect(sessions.textContent.trim()).toBe("Sessions");
    sessions.click();
    await vi.waitFor(() => expect(find(".tp-session")).not.toBeNull());
    expect(find(".tp-rail")).toBeNull();
    button("Back").click();
    await settled();
    expect(find("app-terminal-session-menu")).toBeNull();
    await vi.waitFor(() => expect(label(document.activeElement)).toBe("Terminal sessions"));
  });

  it("leaves tabs and buttons to the header of the chat panel", async () => {
    const release = vi.fn();
    const register = vi.fn((_element: HTMLElement) => release);
    const { destroy, element, find, live } = mountHost(
      { embedded: true, mobile: true, tabsInHeader: true },
      { providers: [{ provide: REGISTER_PANEL_HOST, useValue: register }] },
    );
    await live();
    expect(register).toHaveBeenCalledExactlyOnceWith(element);
    expect(element.hasAttribute("data-sidebar-panel-host")).toBe(true);
    expect(find("app-panel-header")).toBeNull();
    expect(find(".tp-viewport")!.getAttribute("aria-label")).toBe("Terminal");
    expect(element.hostedTabs[0]!.icon).toMatchObject({ children: [["path", expect.anything()]] });
    const actions = element.hostedActions!;
    expect(element.contains(actions)).toBe(false);
    const header = document.body.appendChild(document.createElement("div"));
    onTestFinished(() => header.remove());
    header.append(actions);
    const dock = findButton(header, "Dock to bottom");
    expect(dock.disabled).toBe(element.hostedTabs.length === 0);
    destroy();
    expect(release).toHaveBeenCalledOnce();
  });

  it("offers no upload, only the list, to a page of its own", async () => {
    const { element, find, live } = mountHost({ embedded: true, fullscreen: true, page: true });
    await live();
    expect(element.hasAttribute("fullscreen")).toBe(true);
    expect(element.hasAttribute("data-sidebar-panel-host")).toBe(false);
    expect(find("app-panel-header")).not.toBeNull();
    expect(find(".tp-actions")).toBeNull();
  });
});

describe("an upload", () => {
  const drop = (target: HTMLElement, type: string, ...names: string[]) => {
    const files = names.map((name) => new File(["x"], name, { type: "text/plain" }));
    const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
      dataTransfer: {
        types: ["Files"],
        files,
        items: files.map((file) => ({ kind: "file", type: file.type, getAsFile: () => file })),
        dropEffect: "none",
      },
      relatedTarget: null,
    });
    target.dispatchEvent(event);
  };

  it("shows where to drop files, then its progress, and can be cancelled", async () => {
    const gateway = createGatewayDouble();
    const { find, live } = mountHost({}, { gateway });
    await live();
    const viewport = find(".tp-viewport")!;
    drop(viewport, "dragenter", "notes.txt");
    await settled();
    expect(find(".tp-drop-overlay")?.textContent).toBe("Drop files to add them");
    const pending = new Promise<never>(() => {});
    const answer = vi.mocked(gateway.client.request);
    const usual = answer.getMockImplementation()!;
    answer.mockImplementation((method, ...rest) =>
      method === "terminal.upload" ? pending : usual(method, ...rest),
    );
    drop(viewport, "drop", "notes.txt", "more.txt");
    await vi.waitFor(() => expect(find('.tp-upload-card[role="status"]')).not.toBeNull());
    expect(find(".tp-drop-overlay")).toBeNull();
    expect(find(".tp-upload-card__title")?.textContent).toBe("Uploading 1 of 2");
    expect(find('[role="progressbar"]')?.getAttribute("aria-valuemax")).toBe("2");
    expect(find(".tp-upload")).toHaveProperty("disabled", true);
    find(".tp-upload-cancel")!.click();
    await settled();
    expect(find(".tp-upload-card")).toBeNull();
    expect(find(".tp-upload")).toHaveProperty("disabled", false);
  });
});

it("gives back its elements and its shells when it is destroyed", async () => {
  const unmount = vi.fn();
  const { created, destroy, gateway, live } = mountHost({}, { mounted: () => unmount });
  await live();
  destroy();
  expect(unmount).toHaveBeenCalledOnce();
  expect(created[0]!.emulator.dispose).toHaveBeenCalledOnce();
  expect(gateway.listeners.size).toBe(0);
  TestBed.tick();
});
