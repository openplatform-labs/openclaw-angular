import { Component, input, runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { UsersMentionableResult } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { i18n } from "@ui/i18n/index.ts";
import type { SlashCommandDef } from "@ui/lib/chat/commands.ts";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";
import { clickOn, point } from "../../../../shared/floating/testing/fixture";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import type { ComposerEditor } from "../../../composer/editor";
import { createEditorPage } from "../../../composer/editor/testing/editor-page";
import {
  createComposerMenus,
  type ComposerMenuProps,
  type ComposerMenuState,
} from "../composer-menus";
import type { SlashMenuModel } from "../slash-menu-values";
import { ComposerMenusView } from "./composer-menus-view";

prepareJsdomForPopovers();
beforeEach(() => void (Element.prototype.scrollTo ??= () => undefined));

@Component({
  imports: [ComposerMenusView],
  template: `<app-composer-menus [editor]="editor()" [menus]="menus()" />`,
})
class Host {
  readonly editor = input.required<ComposerEditor>();
  readonly menus = input.required<ComposerMenuState>();
}

const SKILL: SlashCommandDef = {
  key: "skill:weather",
  name: "weather",
  description: "Reads the forecast",
  source: "skill",
  skillReferenceable: true,
};
const PEOPLE: UsersMentionableResult = {
  users: [
    { profileId: "ada", displayName: "Ada", online: true },
    { profileId: "grace", displayName: "Grace", online: false },
  ],
  truncated: true,
};

function setup(overrides: Partial<ComposerMenuProps> = {}, model?: SlashMenuModel) {
  const page = createEditorPage();
  const props = signal<ComposerMenuProps>({
    connected: true,
    canSend: true,
    currentAgentId: "main",
    gatewayClient: null,
    sessions: null,
    modelCatalog: [],
    modelSwitching: false,
    onSlashCommand: vi.fn(),
    ...overrides,
  });
  const menus = runInInjectionContext(createPageInjector(), () =>
    createComposerMenus({
      editor: page.editor,
      props,
      model: signal(model),
      activateCommand: page.goal.activateCommand,
    }),
  );
  const fixture = TestBed.createComponent(Host);
  fixture.componentRef.setInput("editor", page.editor);
  fixture.componentRef.setInput("menus", menus);
  const root: HTMLElement = fixture.nativeElement;
  // TestBed keeps only its latest component in the document.
  document.body.append(page.root);
  page.textarea().closest(".agent-chat__input")!.prepend(root);
  page.textarea().focus();
  onTestFinished(() => fixture.destroy());
  const settle = () => {
    page.settle();
    fixture.detectChanges();
  };
  const act = (action: () => unknown) => {
    action();
    settle();
  };
  settle();
  return {
    ...page,
    menus,
    list: () => root.querySelector<HTMLElement>('[role="listbox"]'),
    options: () => [...root.querySelectorAll<HTMLElement>('[role="option"]')],
    active: () => root.querySelector<HTMLElement>('[role="option"][aria-selected="true"]'),
    type: (text: string) => act(() => page.type(text)),
    key: (name: string) => act(() => page.key(name)),
    act,
    /** Until something that is loaded or asked for is on screen. */
    until: (check: () => void) =>
      vi.waitFor(() => {
        settle();
        check();
      }),
  };
}

function people(answer: () => Promise<unknown> = async () => PEOPLE) {
  const request = vi.fn(answer);
  // SAFETY: the menu only sends requests.
  const client = { request } as unknown as GatewayBrowserClient;
  return {
    client,
    ownerKey: "me",
    params: { sessionKey: "main", agentId: "main" },
  } satisfies ComposerMenuProps["mentionDirectory"];
}

const text = (element: Element | null | undefined) =>
  element?.textContent?.replace(/\s+/gu, " ").trim();

describe("commands", () => {
  it("shows them in named groups, with the active one that the text field refers to", () => {
    const page = setup();
    expect(page.list()).toBeNull();
    page.type("/");
    const list = page.list()!;
    expect(list.classList).toContain("slash-menu--commands");
    expect(list.id).toBe(page.textarea().getAttribute("aria-controls"));
    expect(list.getAttribute("aria-label")).toBeTruthy();
    expect(list.querySelectorAll(".slash-menu-group .oc-menu-heading").length).toBeGreaterThan(1);
    expect(page.active()!.id).toBe(page.textarea().getAttribute("aria-activedescendant"));
    expect(page.active()).toBe(page.options()[0]);

    page.key("ArrowDown");
    expect(page.active()).toBe(page.options()[1]);
    expect(page.active()!.classList).toContain("slash-menu-item--active");
    expect(page.textarea().getAttribute("aria-activedescendant")).toBe(page.active()!.id);
  });

  it("marks what was typed and keeps names, arguments and spaces in one line", () => {
    const page = setup();
    page.type("/clea");
    const name = page.active()!.querySelector(".slash-menu-name")!;
    expect(name.textContent).toBe("/clear");
    expect(name.querySelector("mark")?.textContent).toBe("clea");
  });

  it("chooses with the mouse, but not when the list scrolls under a pointer that rests", () => {
    const page = setup();
    page.type("/");
    const clear = page
      .options()
      .find((option) => text(option.querySelector(".slash-menu-name")) === "/clear")!;
    page.act(() => point(clear, "pointermove", { clientX: 5, clientY: 5, pointerType: "touch" }));
    expect(page.active()).toBe(page.options()[0]);
    page.act(() => point(clear, "pointermove", { clientX: 5, clientY: 5 }));
    expect(page.active()).toBe(clear);
    const other = page.options()[0]!;
    page.act(() => point(other, "pointermove", { clientX: 5, clientY: 5 }));
    expect(page.active()).toBe(clear);

    const press = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    clear.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    page.act(() => clear.click());
    expect(page.onSend).toHaveBeenCalledOnce();
    expect(page.list()).toBeNull();
  });

  it("closes on a press outside and on Escape, and gives the focus back", () => {
    const page = setup();
    page.type("/");
    page.act(() => clickOn(page.list()!));
    expect(page.list()).not.toBeNull();
    page.act(() => clickOn(document.body));
    expect(page.list()).toBeNull();

    const other = setupAgain();
    other.type("/");
    other.key("Escape");
    expect(other.list()).toBeNull();
    expect(document.activeElement).toBe(other.textarea());
  });

  it("starts the values of a command at the top, however far the commands were scrolled", () => {
    const page = setup();
    page.type("/verbose");
    const commands = page.list();
    expect(commands?.classList).not.toContain("slash-menu--args");
    page.key("Tab");
    expect(page.list()?.classList).toContain("slash-menu--args");
    expect(page.list()).not.toBe(commands);
  });

  it("shows the values of a command, with the one in use", () => {
    const page = setup({ sessions: null });
    page.type("/verbose ");
    expect(page.list()?.classList).toContain("slash-menu--args");
    expect(page.options().length).toBeGreaterThan(1);
    page.key("Escape");
    expect(page.list()).toBeNull();
  });

  it.each([
    ["en", "Effort", "/think "],
    ["en", "Speed", "/fast "],
    ["de", "Aufwand", "/think "],
  ] as const)("finds the %s title %s and completes its command", async (locale, title, draft) => {
    await i18n.setLocale(locale);
    onTestFinished(() => i18n.setLocale("en"));
    const page = setup();
    page.type(`/${title.toLowerCase()}`);
    expect(text(page.active()!.querySelector(".slash-menu-name"))).toContain(title);
    page.key("Tab");
    expect(page.state.chatMessage).toBe(draft);
  });

  /** A second page in one test needs a module of its own. */
  function setupAgain() {
    TestBed.resetTestingModule();
    document.querySelectorAll(".agent-chat__input").forEach((element) => element.remove());
    return setup();
  }
});

describe("skills", () => {
  it("lists them behind a dollar sign", () => {
    const page = setup({ getSkillCommands: () => [SKILL] });
    page.type("use $wea");
    const list = page.list()!;
    expect(list.classList).toContain("skill-menu");
    expect(text(page.active())).toContain("weather");
    page.act(() => page.active()!.click());
    expect(page.state.chatMessage).toContain("weather");
    expect(page.list()).toBeNull();
  });
});

describe("people", () => {
  it("announces the search, shows where the rows will be, and then the people", async () => {
    const page = setup({ mentionDirectory: people() });
    page.type("@");
    const list = page.list()!;
    expect(list.classList).toContain("mention-menu");
    expect(list.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(list.querySelectorAll(".mention-menu__loading")).toHaveLength(3);
    expect(list.querySelector('[role="status"]')?.textContent).toBeTruthy();
    await page.until(() => expect(list.querySelector(".mention-menu__loading")).toBeNull());
    expect(page.list()).toBe(list);
    expect(page.options().map((option) => text(option.querySelector(".slash-menu-name")))).toEqual([
      "Ada",
      "Grace",
    ]);
    expect(list.querySelectorAll("openclaw-viewer-avatar")).toHaveLength(2);
    // The directory has more people than it sent.
    expect(list.querySelectorAll(".oc-menu-heading")).toHaveLength(2);
    page.act(() => page.options()[0]!.click());
    expect(page.state.chatMessage).toBe("@Ada ");
  });

  it("offers to ask again after a failure", async () => {
    const answer = vi.fn<() => Promise<unknown>>().mockRejectedValueOnce(new Error("Gone"));
    answer.mockResolvedValue(PEOPLE);
    const page = setup({ mentionDirectory: people(answer) });
    page.type("@");
    const retry = () => page.list()!.querySelector<HTMLButtonElement>(".mention-menu__retry");
    await page.until(() => expect(text(retry())).toBe("Retry"));
    page.act(() => retry()!.click());
    await page.until(() => expect(page.options()).toHaveLength(2));
  });
});

describe("emoji", () => {
  it("opens beside the caret and puts the emoji in the text", async () => {
    // jsdom has no layout. The caret counts as visible.
    const box = new DOMRect(0, 0, 10, 10);
    Object.assign(Range.prototype, { getClientRects: () => [box] });
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(100);
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(100);
    const insert = (_command: string, _ui: boolean, emoji: string) => {
      page.edit("insertText", emoji);
      return true;
    };
    Object.defineProperty(document, "execCommand", { configurable: true, value: insert });
    onTestFinished(() => {
      Reflect.deleteProperty(document, "execCommand");
      Reflect.deleteProperty(Range.prototype, "getClientRects");
      vi.restoreAllMocks();
    });
    const page = setup();
    page.type(":smil");
    await page.until(() => expect(page.active()).not.toBeNull());
    const popup = page.list()!.closest<HTMLElement>(".emoji-menu-popup")!;
    await page.until(() => expect(popup.matches(":popover-open")).toBe(true));
    expect(page.active()?.querySelector(".slash-menu-name")?.textContent).toMatch(/^:smil/u);
    expect(page.active()?.querySelector(".slash-menu-icon")?.textContent?.trim()).toMatch(
      /\p{Extended_Pictographic}/u,
    );
    page.act(() => page.active()!.click());
    expect(page.state.chatMessage).toMatch(/\p{Extended_Pictographic}/u);
    await page.until(() => expect(page.list()).toBeNull());
  });
});
