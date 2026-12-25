import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../carbon/testing/jsdom";
import { focused, press, renderPage } from "../../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../../floating/testing/popover-dom";
import type { SessionMenuAction, SessionMenuProps } from "../menu/session-menu.types";
import { createMenuFixture, menuProps, ownerProfiles } from "../testing/menu-harness";
import { SessionMenuPanel } from "./session-menu-panel";

prepareJsdomForPopovers();
prepareJsdomForCarbon();

@Component({
  imports: [SessionMenuPanel],
  template: `
    <button id="trigger">Row</button>
    <openclaw-session-menu [props]="props()" />
  `,
})
class Host {
  readonly props = signal<SessionMenuProps | null>(null);
}

type Overrides = Parameters<typeof menuProps>[0];

async function open({ fixture = createMenuFixture(), ...overrides }: NonNullable<Overrides> = {}) {
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: fixture.context }],
  });
  const page = await renderPage(Host);
  const { props } = page.host;
  const onAction = vi.fn<(action: SessionMenuAction) => void>();
  const onClose = vi.fn(() => props.set(null));
  const trigger = page.get("#trigger");
  const show = async (more: Overrides = {}) => {
    props.set(menuProps({ onAction, onClose, trigger, ...overrides, ...more }));
    await page.settle();
  };
  trigger.focus();
  await show();
  const item = (id: string) => page.get(`[data-value="${id}"]`);
  return {
    fixture,
    item,
    onAction,
    onClose,
    page,
    show,
    trigger,
    find: (selector: string) => document.querySelector<HTMLElement>(selector),
    isOpen: () => page.openNames("menu").length > 0,
    async click(target: string | HTMLElement) {
      (typeof target === "string" ? item(target) : target).click();
      await page.settle();
    },
    async type(selector: string, value: string) {
      const field = page.get(selector) as HTMLInputElement;
      field.value = value;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      await page.settle();
      return field;
    },
  };
}

describe("openclaw-session-menu", () => {
  it("opens for its properties, keeps its rows while it closes and gives the focus back", async () => {
    const menu = await open();
    expect(menu.page.openNames("menu")).toEqual(["Actions for Test session"]);
    expect(focused()?.getAttribute("role")).toBe("menuitem");
    press("Escape");
    await menu.page.settle();
    expect(menu.isOpen()).toBe(false);
    expect(menu.onClose).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(menu.trigger);
  });

  it("stays open through new properties and another place, and closes before the action", async () => {
    const menu = await open();
    menu.page.host.props.update((props) => props && { ...props, groups: ["Work"] });
    await menu.page.settle();
    expect(menu.isOpen()).toBe(true);
    // The owner has already opened it elsewhere, so there is no closing to tell it about.
    await menu.show();
    expect(menu.isOpen()).toBe(true);
    expect(menu.onClose).not.toHaveBeenCalled();
    menu.onAction.mockImplementation(() => expect(menu.onClose).toHaveBeenCalledOnce());
    await menu.click("rename");
    expect(menu.onAction).toHaveBeenCalledExactlyOnceWith({ kind: "rename" });
    expect(menu.onClose).toHaveBeenCalledOnce();
    expect(menu.isOpen()).toBe(false);
  });

  it("follows a change of the locale while it is open", async () => {
    await i18n.setLocale("en");
    onTestFinished(() => i18n.setLocale("en"));
    const menu = await open();
    const row = menu.item("rename");
    row.focus();
    await i18n.setLocale("de");
    await menu.page.settle();
    expect(row.textContent).toContain(i18n.t("sessionsView.renameSessionMenu"));
    expect(menu.item("rename")).toBe(row);
    expect(document.activeElement).toBe(row);
  });
});

describe("the people of the session menu", () => {
  it("shows their pictures, filters them and says when nobody is left", async () => {
    const fixture = createMenuFixture({ "users.list": () => ownerProfiles("Ada", "Bob") });
    const menu = await open({ fixture });
    await menu.click("submenu:assign-owner");
    await vi.waitFor(() => menu.item("assign-owner:human:profile-bob"));
    const row = menu.item("assign-owner:human:profile-bob");
    expect(row.querySelector("app-session-owner-row .session-menu__text")?.textContent).toBe("Bob");
    expect(row.querySelector("openclaw-session-owner-avatar")).not.toBeNull();
    const field = await menu.type('.people-menu__search input[type="search"]', "nobody");
    expect(field.getAttribute("aria-label")).toBeTruthy();
    expect(menu.find('[data-value^="assign-owner:"]')).toBeNull();
    expect(menu.page.get('app-session-menu-message[role="status"]').textContent).toContain(
      "No people",
    );
    await menu.type('.people-menu__search input[type="search"]', "bo");
    await menu.click("assign-owner:human:profile-bob");
    expect(menu.onAction).toHaveBeenCalledExactlyOnceWith({
      kind: "assign-owner",
      owner: { type: "human", id: "profile-bob" },
    });
    expect(document.activeElement).toBe(menu.trigger);
  });

  it("shows a failed list as an alert", async () => {
    const fixture = createMenuFixture({
      "users.list": () => Promise.reject(new Error("Directory unavailable")),
    });
    const menu = await open({ fixture });
    await menu.click("submenu:assign-owner");
    await vi.waitFor(() =>
      expect(menu.find('app-session-menu-message[role="alert"]')?.textContent).toContain(
        "Directory unavailable",
      ),
    );
  });
});

describe("the communication of a session", () => {
  const settings = { effectiveCommunication: { send: "never", receive: "ask" } } as const;
  const choice = (direction: string, mode: string) =>
    `button[value="communication:${direction}:${mode}"]`;

  it("marks the current choices and changes one direction", async () => {
    const menu = await open({ session: settings });
    await menu.click("submenu:advanced");
    const { get } = menu.page;
    expect(get(choice("send", "never")).getAttribute("aria-pressed")).toBe("true");
    expect(get(choice("send", "always")).getAttribute("aria-pressed")).toBe("false");
    expect(get(choice("receive", "ask")).getAttribute("aria-pressed")).toBe("true");
    const group = get(choice("send", "always")).closest('[role="group"]');
    expect(group?.getAttribute("aria-label")).toBeTruthy();
    await menu.click(get(choice("send", "always")));
    expect(menu.onAction).toHaveBeenCalledExactlyOnceWith({
      kind: "set-communication",
      communication: { send: "always" },
    });
  });

  it("does not take a letter on a choice for a shortcut", async () => {
    const menu = await open({ session: settings });
    await menu.click("submenu:advanced");
    menu.page.get(choice("send", "always")).focus();
    press("a");
    press("ArrowDown");
    await menu.page.settle();
    expect(menu.onAction).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(menu.page.get(choice("send", "always")));
    press("Escape");
    await menu.page.settle();
    expect(menu.find(choice("send", "always"))?.checkVisibility() ?? false).toBe(false);
  });

  it("says why it cannot be changed", async () => {
    const reason = "Administrator access required";
    const menu = await open({
      session: settings,
      actionDisabledReasons: { "set-communication": reason },
    });
    await menu.click("submenu:advanced");
    const button = menu.page.get(choice("send", "always")) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.closest("[title]")?.getAttribute("title")).toBe(reason);
  });
});

describe("the appearance of a session", () => {
  it("applies choices without closing, on a page of the compact menu", async () => {
    const menu = await open({ compact: true, session: { icon: null, color: null } });
    expect(menu.page.get("app-menu.session-menu--compact")).toBeTruthy();
    await menu.click("compact:open-advanced");
    await menu.click("compact:open-icon");
    const picker = menu.page.get("openclaw-appearance-picker");
    expect(picker.contains(focused())).toBe(true);
    const choices = [...picker.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
    await menu.click(choices.find((button) => button.ariaPressed !== "true") ?? expect.fail());
    expect(menu.onAction).toHaveBeenCalledOnce();
    expect(menu.isOpen()).toBe(true);
    await menu.click("compact:back-advanced");
    await menu.click("compact:open-icon");
    expect(menu.page.get("openclaw-appearance-picker")).not.toBe(picker);
  });

  it("names the session on a page of its own", async () => {
    const { SessionAppearancePanel } = await import("./session-appearance-panel");
    const { createSessionAppearance } = await import("../menu/session-appearance");
    const runAction = vi.fn();
    const fixture = TestBed.createComponent(SessionAppearancePanel);
    fixture.componentRef.setInput(
      "picker",
      createSessionAppearance(
        () => ({
          actionDisabledReasons: { "set-color": "No access" },
          session: { icon: null, color: null, label: "Release notes" },
        }),
        { actionDisabled: (kind) => kind === "set-color", runAction },
      ),
    );
    fixture.componentRef.setInput("layout", "page");
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector("strong")?.textContent).toBe("Release notes");
    expect(root.querySelector("openclaw-appearance-picker")?.getAttribute("data-layout")).toBe(
      "page",
    );
    expect(root.querySelector('[title="No access"]')).not.toBeNull();
  });
});

describe("another time to snooze", () => {
  const FIELD = 'input[type="datetime-local"]';
  const ERROR = '.session-menu__snooze-picker [role="alert"]';

  async function openForm(overrides: NonNullable<Overrides> = {}) {
    const menu = await open({ snoozeAllowed: true, ...overrides });
    const openRow = async () => {
      await menu.click(overrides.compact ? "compact:open-snooze" : "submenu:snooze");
      await menu.click("snooze-custom");
      return menu.page.get(FIELD) as HTMLInputElement;
    };
    const buttons = () => [
      ...document.querySelectorAll<HTMLElement>(".session-menu__snooze-buttons cds-button"),
    ];
    return { ...menu, openRow, buttons, field: await openRow() };
  }

  it.each([false, true])("takes a time in the future (compact=%s)", async (compact) => {
    const { buttons, click, field, isOpen, onAction, page, type } = await openForm({ compact });
    expect(document.activeElement).toBe(field);
    expect(document.getElementById(field.getAttribute("aria-describedby")!)?.textContent).toContain(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
    await type(FIELD, "2020-01-01T09:00");
    field.form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await page.settle();
    expect(page.get(ERROR).textContent).toBe("Choose a date and time in the future.");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(field);
    expect(onAction).not.toHaveBeenCalled();
    await type(FIELD, "2099-01-01T09:00");
    expect(page.get(ERROR).textContent).toBe("");
    await click(buttons().at(-1) ?? expect.fail("no button"));
    expect(onAction).toHaveBeenCalledExactlyOnceWith({
      kind: "snooze",
      snoozedUntil: new Date("2099-01-01T09:00").getTime(),
      rememberCustom: true,
    });
    expect(isOpen()).toBe(false);
  });

  it("keeps its keys, and gives the focus back to its row", async () => {
    const { buttons, field, find, isOpen, item, onAction, page } = await openForm();
    press("a");
    await page.settle();
    expect(onAction).not.toHaveBeenCalled();
    const form = field.form!;
    const [first, last] = [form.firstElementChild, form.lastElementChild] as HTMLElement[];
    last!.focus();
    expect(document.activeElement).toBe(field);
    first!.focus();
    expect(document.activeElement).toBe(buttons().at(-1));
    field.focus();
    press("Escape");
    await page.settle();
    expect(find(FIELD)?.checkVisibility() ?? false).toBe(false);
    expect(isOpen()).toBe(true);
    expect(document.activeElement).toBe(item("snooze-custom"));
  });

  it("is a new form when the menu opens elsewhere", async () => {
    const { buttons, click, field, openRow, show } = await openForm();
    await click(buttons()[0] ?? expect.fail("no button"));
    await show({ anchor: { x: 200, y: 150 } });
    const next = await openRow();
    expect(next).not.toBe(field);
    expect(document.activeElement).toBe(next);
  });
});
