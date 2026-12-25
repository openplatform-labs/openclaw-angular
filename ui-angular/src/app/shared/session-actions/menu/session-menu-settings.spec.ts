import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { describe, expect, it, vi } from "vitest";
import { useSessionsTestEnvironment } from "../../../pages/sessions/state/testing/sessions-fixture";
import { createMenuFixture, entryOf, openMenu, rowsOf } from "../testing/menu-harness";

useSessionsTestEnvironment();

type Policy = NonNullable<GatewaySessionRow["effectiveCommunication"]>;

const policy: Policy = { send: "never", receive: "ask" };
const target = (name = "settings") => ({
  target: { key: `agent:main:${name}`, ...(name === "settings" ? {} : { agentId: "main" }) },
  sessionId: `${name}-id`,
});
const descriptor = (name = "settings", effectiveCommunication: Policy = policy) => ({
  session: {
    key: target(name).target.key,
    sessionId: `${name}-id`,
    kind: "direct",
    updatedAt: 1,
    effectiveCommunication,
  },
});

type OpenMenu = ReturnType<typeof openMenu>;
const advanced = (menu: OpenMenu) =>
  menu.row("submenu:advanced")?.children?.() ?? menu.menu.entries();
const choice = (menu: OpenMenu, direction: keyof Policy, mode: string) => {
  const found = entryOf(advanced(menu), "communication")
    .controls.rows.find((row) => row.direction === direction)
    ?.choices.find((candidate) => candidate.mode === mode);
  if (!found) {
    throw new Error(`No choice ${direction}:${mode}`);
  }
  return found;
};
const failure = (menu: OpenMenu) =>
  advanced(menu).flatMap((entry) => (entry.kind === "message" ? [entry.label] : []))[0];

describe("communication in the session menu", () => {
  it("loads the settings of a compact row and ignores the answer for the previous one", async () => {
    const oldReply = Promise.withResolvers<unknown>();
    const nextReply = Promise.withResolvers<unknown>();
    const fixture = createMenuFixture({
      "sessions.describe": ({ key }) =>
        (key === "agent:main:old" ? oldReply : nextReply).promise,
    });
    const menu = openMenu({ fixture, session: target("old") });
    await vi.waitFor(() =>
      expect(fixture.calls("sessions.describe")).toEqual([target("old").target]),
    );
    expect(choice(menu, "send", "always").disabled).toBe(true);
    menu.set({ session: target("next") });
    await vi.waitFor(() =>
      expect(fixture.calls("sessions.describe")).toContainEqual(target("next").target),
    );
    nextReply.resolve(descriptor("next", { send: "ask", receive: "always" }));
    await vi.waitFor(() => expect(choice(menu, "send", "ask").selected).toBe(true));
    expect(choice(menu, "send", "always").disabled).toBe(false);
    oldReply.resolve(descriptor("old", { send: "never", receive: "never" }));
    await oldReply.promise;
    await Promise.resolve();
    TestBed.tick();
    expect(choice(menu, "send", "ask").selected).toBe(true);
    expect(choice(menu, "receive", "always").selected).toBe(true);
  });

  it("retires the settings on a lost connection and loads them after it is back", async () => {
    const oldReply = Promise.withResolvers<unknown>();
    let answer: () => unknown = () => oldReply.promise;
    const fixture = createMenuFixture({ "sessions.describe": () => answer() });
    const menu = openMenu({ fixture, session: target() });
    await vi.waitFor(() => expect(fixture.calls("sessions.describe")).toHaveLength(1));
    fixture.emit({ phase: "reconnecting" });
    TestBed.tick();
    oldReply.reject(new Error("Retired connection"));
    await vi.waitFor(() => expect(choice(menu, "send", "always").disabled).toBe(true));
    expect(failure(menu)).toBeUndefined();
    answer = () => descriptor("settings", { send: "ask", receive: "always" });
    fixture.emit({ phase: "connected" });
    await vi.waitFor(() => expect(choice(menu, "send", "ask").selected).toBe(true));
    expect(choice(menu, "receive", "always").disabled).toBe(false);
    expect(failure(menu)).toBeUndefined();
  });

  it("shows a failed read and loads it again", async () => {
    let answer: () => unknown = () => Promise.reject(new Error("Settings unavailable"));
    const fixture = createMenuFixture({ "sessions.describe": () => answer() });
    const menu = openMenu({ fixture, session: target() });
    await vi.waitFor(() => expect(failure(menu)).toContain("Settings unavailable"));
    expect(choice(menu, "send", "always").disabled).toBe(true);
    answer = () => descriptor();
    menu.select("reload-settings");
    await vi.waitFor(() => expect(choice(menu, "send", "never").selected).toBe(true));
    expect(failure(menu)).toBeUndefined();
    expect(menu.isOpen()).toBe(true);
  });

  it("changes one direction and resets both", () => {
    const menu = openMenu({
      session: { communication: { send: "never" }, effectiveCommunication: policy },
    });
    expect(choice(menu, "send", "never").title).toBeUndefined();
    expect(choice(menu, "receive", "ask").title).toBe("default");
    choice(menu, "receive", "always").select();
    expect(menu.onAction).toHaveBeenLastCalledWith({
      kind: "set-communication",
      communication: { receive: "always" },
    });
    expect(menu.isOpen()).toBe(false);
    menu.reopen();
    menu.select("communication:reset");
    expect(menu.onAction).toHaveBeenLastCalledWith({
      kind: "set-communication",
      communication: null,
    });
  });

  it("is on the first page of Advanced in the compact menu", () => {
    const menu = openMenu({ compact: true, session: { effectiveCommunication: policy } });
    menu.select("compact:open-advanced");
    expect(choice(menu, "receive", "ask").selected).toBe(true);
    choice(menu, "receive", "never").select();
    expect(menu.onAction).toHaveBeenCalledWith({
      kind: "set-communication",
      communication: { receive: "never" },
    });
    expect(menu.isOpen()).toBe(false);
  });

  it("says why it cannot be changed and refuses the change", () => {
    const reason = "Only the session creator or an admin can make this change.";
    const menu = openMenu({
      session: { communication: { send: "never" }, effectiveCommunication: policy },
      actionDisabledReasons: { "set-communication": reason },
    });
    expect(choice(menu, "send", "always")).toMatchObject({ disabled: true, title: reason });
    expect(menu.row("communication:reset")).toMatchObject({ disabled: true, title: reason });
    choice(menu, "send", "always").select();
    menu.menu.select("communication:reset");
    expect(menu.onAction).not.toHaveBeenCalled();
  });

  it("is disabled while the settings are not known", () => {
    const menu = openMenu();
    const { controls } = entryOf(advanced(menu), "communication");
    const choices = controls.rows.flatMap((row) => row.choices);
    expect(choices.every(({ disabled, selected }) => disabled && !selected)).toBe(true);
    choice(menu, "send", "always").select();
    expect(menu.onAction).not.toHaveBeenCalled();
  });
});

const hello = (multiple: boolean | undefined) =>
  ({
    ...gatewayHelloForMethods(["sessions.setInvolvement"]),
    policy: multiple === undefined ? {} : { hasMultipleSessionSharingIdentities: multiple },
  }) as ApplicationGatewaySnapshot["hello"];

describe("personal involvement in the session menu", () => {
  it.each([
    { compact: false, involvingMeContext: false },
    { compact: true, involvingMeContext: false },
    { compact: false, involvingMeContext: true },
    { compact: true, involvingMeContext: true },
  ])("is offered only between several people: %j", ({ compact, involvingMeContext }) => {
    const fixture = createMenuFixture();
    const menu = openMenu({
      fixture,
      compact,
      involvingMeContext,
      session: { hiddenFromInvolvingMe: false },
    });
    for (const hidden of [false, true]) {
      menu.set({ session: { hiddenFromInvolvingMe: hidden } });
      for (const multiple of [undefined, false, true, false]) {
        menu.reopen();
        fixture.emit({ hello: hello(multiple) });
        if (compact && !involvingMeContext) {
          menu.select("compact:open-advanced");
        }
        const shown = menu.row("toggle-involving-me");
        expect(shown !== undefined).toBe(multiple === true);
        const separators = (compact ? menu.menu.entries() : advanced(menu)).filter(
          (entry) => entry.kind === "separator",
        );
        if (!involvingMeContext) {
          expect(separators).toHaveLength((multiple ? 3 : 2) + Number(compact));
        }
        if (multiple) {
          expect(shown?.label).toBe(
            hidden ? "Show in Involving me" : "Hide from Involving me",
          );
          const onFirstPage = rowsOf(menu.menu.entries()).some(
            ({ id }) => id === "toggle-involving-me",
          );
          expect(onFirstPage).toBe(compact || involvingMeContext);
          menu.select("toggle-involving-me");
          expect(menu.onAction).toHaveBeenLastCalledWith({ kind: "toggle-involving-me" });
        }
      }
    }
  });
});
