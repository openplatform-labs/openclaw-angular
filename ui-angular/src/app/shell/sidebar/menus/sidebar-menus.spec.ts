import { describe, expect, it, vi } from "vitest";
import { wait } from "../../../shared/floating/testing/fixture";
import { ownerProfiles } from "../../../shared/session-actions/testing/menu-harness";
import { row } from "../session-data/testing/sidebar-fixture";
import { startMenus, TWO_AGENTS } from "./testing/menus-fixture";

const rect = (element: Element, box: Partial<DOMRect>) =>
  Object.assign(element, { getBoundingClientRect: () => box as DOMRect });

function railButton(box: Partial<DOMRect>, right = 60): HTMLButtonElement {
  const rail = rect(document.createElement("nav"), { right });
  rail.className = "sidebar-rail";
  const button = document.createElement("button");
  rail.append(rect(button, box));
  document.body.append(rail);
  return button;
}

const move = (pointerType = "mouse") => new PointerEvent("pointermove", { pointerType });

describe("the menus of the sidebar", () => {
  it.each([
    { viewport: "normal", width: 1024, left: 12, x: 12 },
    { viewport: "narrow", width: 280, left: 100, x: 8 },
  ])("places the agent menu below its button in a $viewport window", async (options) => {
    const { menus, trigger, get, settle } = await startMenus({ handlers: TWO_AGENTS });
    vi.stubGlobal("innerWidth", options.width);
    rect(trigger, { left: options.left, right: options.left + 240, top: 40, bottom: 88 });
    menus.toggleAgentMenu(trigger);
    await settle();
    expect(menus.agentMenuPosition).toEqual({ x: options.x, top: 92 });
    expect(get(".sidebar-agent-menu").getAttribute("role")).toBe("menu");
  });

  it("places the agent and identity menus beside the rail", async () => {
    const { menus } = await startMenus();
    menus.toggleAgentMenu(railButton({ top: 40, bottom: 72, left: 8, right: 52 }));
    expect(menus.agentMenuPosition).toEqual({ x: 60, top: 40, placement: "right-start" });
    menus.toggleIdentityMenu(railButton({ top: 700, bottom: 740, left: 8, right: 52, width: 44 }));
    expect(menus.agentMenuPosition).toBeNull();
    expect(menus.identityMenuPosition).toEqual({
      x: 60,
      bottom: window.innerHeight - 736,
      width: 44,
      placement: "right-end",
    });
  });

  it("opens one menu at a time and closes it from its button", async () => {
    const { menus, trigger, settle, find } = await startMenus({ handlers: TWO_AGENTS });
    menus.togglePositionedMenu("sessionSort", trigger);
    await settle();
    expect(find(".sidebar-session-sort-menu")).not.toBeNull();
    menus.toggleIdentityMenu(trigger);
    await settle();
    expect(find(".sidebar-session-sort-menu")).toBeNull();
    expect(find(".sidebar-identity-menu")).not.toBeNull();
    menus.toggleIdentityMenu(trigger);
    await settle();
    expect(find(".sidebar-identity-menu")).toBeNull();
    expect(menus.needsView).toBe(false);
    expect(menus.dismissTransientMenus()).toBe(false);
  });

  it("opens the agent menu under a resting mouse without taking the focus", async () => {
    const { menus, trigger, settle, find, get } = await startMenus({ handlers: TWO_AGENTS });
    vi.stubGlobal("matchMedia", (media: string) =>
      Object.assign(new EventTarget(), { matches: media.includes("hover"), media }),
    );
    const field = document.body.appendChild(document.createElement("input"));
    field.focus();

    menus.scheduleAgentMenuHoverOpen(trigger, move("touch"));
    menus.scheduleAgentMenuHoverOpen(trigger, move());
    await wait(100);
    menus.handleAgentMenuTriggerPointerLeave();
    await wait(300);
    expect(menus.agentMenuPosition).toBeNull();

    menus.scheduleAgentMenuHoverOpen(trigger, move());
    await wait(320);
    await settle();
    const menu = get(".sidebar-agent-menu");
    expect(document.activeElement).toBe(field);

    menus.handleAgentMenuTriggerPointerLeave();
    menu.dispatchEvent(new PointerEvent("pointerenter"));
    await wait(260);
    expect(find(".sidebar-agent-menu")).toBe(menu);
    menu.dispatchEvent(new PointerEvent("pointerleave"));
    await wait(260);
    await settle();
    expect(find(".sidebar-agent-menu")).toBeNull();

    // A click makes the menu stay, and moves the focus into it.
    menus.scheduleAgentMenuHoverOpen(trigger, move());
    await wait(320);
    await settle();
    menus.toggleAgentMenu(trigger);
    await settle();
    expect(document.activeElement?.closest(".sidebar-agent-menu")).not.toBeNull();
    menus.handleAgentMenuTriggerPointerLeave();
    await wait(260);
    expect(menus.agentMenuPosition).not.toBeNull();
    menus.toggleAgentMenu(trigger);
    expect(menus.agentMenuPosition).toBeNull();
  });

  it("closes what belongs to one person when another one signs in", async () => {
    let name = "Ada";
    const { context, menus, trigger, settle, find } = await startMenus({
      handlers: { "users.self": () => ({ profile: ownerProfiles(name).profiles[0] }) },
    });
    await context.gateway.loadSelfProfile();
    await settle();
    menus.togglePositionedMenu("sessionSort", trigger);
    await settle();
    expect(find(".sidebar-session-sort-menu")).not.toBeNull();
    name = "Bob";
    context.gateway.invalidateSelfProfile?.();
    await context.gateway.loadSelfProfile();
    await settle();
    expect(context.gateway.snapshot.selfUser?.name).toBe("Bob");
    expect(find(".sidebar-session-sort-menu")).toBeNull();
  });

  it("moves a page of the rail and takes it off", async () => {
    const entries = ["route:usage", "route:plugins"];
    const update = vi.fn((next: string[]) =>
      harness.inputs.update((inputs) => ({ ...inputs, sidebarEntries: next })),
    );
    const harness = await startMenus({
      inputs: { sidebarEntries: entries, onUpdateSidebarEntries: update },
    });
    const { menus, get, click, find, settle } = harness;
    const pins = entries.map((entry) => {
      const pin = document.body.appendChild(document.createElement("a"));
      pin.tabIndex = 0;
      menus.railPins.set(entry, pin);
      return pin;
    });
    menus.openRailPinMenu("route:usage", "Usage", 10, 10, pins[0]!);
    await settle();
    const menu = get(".sidebar-rail-pin-menu");
    expect(menu.getAttribute("role")).toBe("menu");
    expect(menu.getAttribute("aria-label")).toContain("Usage");
    expect(get('[data-value="before"]').matches("[aria-disabled=true], :disabled")).toBe(true);
    await click('[data-value="after"]');
    expect(update).toHaveBeenLastCalledWith(["route:plugins", "route:usage"]);
    expect(find(".sidebar-rail-pin-menu")).toBeNull();
    expect(document.activeElement).toBe(pins[0]);

    menus.openRailPinMenu("route:usage", "Usage", 10, 10, pins[0]!);
    await settle();
    await click('[data-value="remove"]');
    expect(update).toHaveBeenLastCalledWith(["route:plugins"]);
    expect(find(".sidebar-rail-pin-menu")).toBeNull();
  });

  it("shows the menus of a session and of a group", async () => {
    const { host, menus, trigger, settle, find, get } = await startMenus({
      rows: () => [row("notes", { category: "Research" })],
    });
    const session = host.owner.findSidebarMenuSessionByKey("agent:main:notes");
    expect(session).toBeDefined();
    menus.openSessionMenu(session!, 4, 4, trigger);
    await settle();
    expect(get('.session-menu__panel[role="menu"]').matches(":popover-open")).toBe(true);
    menus.closeSessionMenu();
    menus.openSessionGroupMenu("Research", 4, 4, trigger);
    await settle();
    expect(find('[data-value="delete-group"]')).not.toBeNull();
    menus.dismissTransientMenus();
    await settle();
    expect(menus.needsView).toBe(false);
  });

  it("runs the action of a plugin and reports its failure", async () => {
    const { host, menus, trigger, settle, click, find } = await startMenus();
    const lifetime = new AbortController();
    const run = vi.fn().mockRejectedValue(new Error("No such board"));
    const reportError = vi
      .spyOn(host.owner.sessionDataContext!.plugins, "reportError")
      .mockImplementation(() => undefined);
    const entry = {
      key: "board/main",
      pluginId: "board",
      value: {
        id: "main",
        label: "Board",
        page: { id: "main" },
        actions: [{ id: "archive", label: "Archive board", destructive: true, run }],
      },
      signal: lifetime.signal,
    };
    // SAFETY: the menu reads only the members above.
    const navigation = entry as unknown as Parameters<typeof menus.openPluginNavigationMenu>[0];
    menus.openPluginNavigationMenu(navigation, 4, 4, trigger);
    await settle();
    await click('.sidebar-plugin-navigation-menu [data-value="archive"]');
    expect(run).toHaveBeenCalledOnce();
    expect(reportError).toHaveBeenCalledWith("board", expect.any(Error));
    expect(find(".sidebar-plugin-navigation-menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
    lifetime.abort();
    menus.openPluginNavigationMenu(navigation, 4, 4, trigger);
    expect(menus.pluginNavigationMenuPosition).toBeNull();
  });
});
