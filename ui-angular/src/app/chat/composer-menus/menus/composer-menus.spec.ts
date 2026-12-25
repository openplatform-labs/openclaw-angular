import { runInInjectionContext, signal } from "@angular/core";
import type { UsersMentionableResult } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import {
  buildFallbackSlashCommands,
  replaceSlashCommands,
  type SlashCommandDef,
} from "@ui/lib/chat/commands.ts";
import { readComposerEditor, selectComposerInput } from "@ui/lib/composer-input.ts";
import type { HumanMentionAccess } from "@ui/pages/chat/components/chat-composer-mention-menu-state.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { createEditorPage } from "../../composer/editor/testing/editor-page";
import { createComposerMenus, type ComposerMenuProps } from "./composer-menus";
import { optionText, type ComposerMenuOption } from "./menu-option";
import type { SlashMenuModel } from "./slash-menu-values";

afterEach(() => vi.useRealTimers());

const PEOPLE: UsersMentionableResult = {
  users: [
    { profileId: "ada", displayName: "Ada", online: true },
    { profileId: "grace", displayName: "Grace", online: false },
  ],
  truncated: false,
};

const SKILL: SlashCommandDef = {
  key: "skill:weather",
  name: "weather",
  description: "Reads the forecast",
  source: "skill",
  skillReferenceable: true,
};

function setup(
  overrides: Partial<ComposerMenuProps> = {},
  options: { draft?: string; model?: SlashMenuModel } = {},
) {
  const page = createEditorPage({ draft: options.draft });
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
  const model = signal(options.model);
  const injector = createPageInjector();
  const menus = runInInjectionContext(injector, () =>
    createComposerMenus({
      editor: page.editor,
      props,
      model,
      activateCommand: page.goal.activateCommand,
    }),
  );
  page.settle();
  const names = (list: readonly ComposerMenuOption[] | undefined) =>
    (list ?? []).map(({ name }) => optionText(name));
  return {
    ...page,
    menus,
    injector,
    model,
    names,
    commands: () => menus.slash()?.groups.flatMap((group) => group.options) ?? [],
    active: () =>
      menus
        .slash()
        ?.groups.flatMap((group) => group.options)
        .find((option) => option.active),
    patchMenus(next: Partial<ComposerMenuProps>) {
      props.update((current) => ({ ...current, ...next }));
      page.settle();
    },
  };
}

function mentionClient(answer: () => Promise<unknown> = async () => PEOPLE) {
  const request = vi.fn(answer);
  // SAFETY: the menu only sends requests.
  const client = { request } as unknown as GatewayBrowserClient;
  return {
    request,
    mentionDirectory: {
      client,
      ownerKey: "me",
      params: { sessionKey: "main", agentId: "main" },
    } satisfies ComposerMenuProps["mentionDirectory"],
  };
}

describe("commands", () => {
  it("moves through the full list in visual order and runs the highlighted command", () => {
    const page = setup();
    page.type("/");
    const names = page.names(page.commands());
    expect(names[0]).toBe("Stop");
    const compact = names.findIndex((name) => name.startsWith("Compact"));
    expect(names[compact + 1]).toMatch(/^Fork session\b/);
    expect(page.active()?.id).toBe(page.commands()[0]!.id);
    expect(page.menus.listbox()).toMatchObject({
      id: page.menus.slash()?.listboxId,
      activeOptionId: page.active()!.id,
    });
    expect(page.textarea().getAttribute("aria-activedescendant")).toBe(page.active()!.id);
    expect(page.menus.ownsEscape()).toBe(true);

    for (const key of ["ArrowDown", "ArrowUp"]) {
      for (let step = 1; step <= names.length; step += 1) {
        expect(page.key(key).defaultPrevented).toBe(true);
        const index =
          key === "ArrowDown" ? step % names.length : (names.length - step) % names.length;
        expect(page.active()?.id).toBe(page.commands()[index]!.id);
      }
    }
    const clear = names.indexOf("/clear");
    page.commands()[clear]!.hover();
    page.settle();
    expect(optionText(page.active()!.name)).toBe("/clear");
    page.key("Enter");
    expect(page.onSend).toHaveBeenCalledOnce();
    expect(page.state.chatMessage).toBe("/clear");
    expect(page.menus.slash()).toBeNull();
  });

  it("highlights what was typed, and closes on Escape until the text changes", () => {
    const page = setup();
    page.type("/clea");
    const clear = page.commands().find(({ name }) => optionText(name) === "/clear");
    expect(clear?.name).toEqual({ before: "/", match: "clea", after: "r" });
    expect(clear?.description).not.toMatch(/[^.]\.$/);
    expect(page.key("Escape").defaultPrevented).toBe(true);
    expect(page.menus.slash()).toBeNull();
    expect(page.menus.listbox()).toBeNull();
    page.type("r");
    expect(page.names(page.commands())).toContain("/clear");
  });

  it("marks the value in use apart from the highlighted one", () => {
    const page = setup(
      {
        modelCatalog: [
          {
            id: "gpt-5",
            name: "GPT-5",
            provider: "openai",
            reasoning: true,
            thinkingLevels: ["off", "low", "medium", "high"].map((id) => ({ id, label: id })),
          } as ComposerMenuProps["modelCatalog"][number],
        ],
        selectedSession: {
          key: "main",
          kind: "direct",
          updatedAt: 0,
          model: "gpt-5",
          modelProvider: "openai",
          thinkingLevels: ["off", "low", "medium", "high"].map((id) => ({ id, label: id })),
        },
      },
      {
        model: {
          modelCatalog: [],
          modelCatalogState: { hasSnapshot: true, status: "ready" },
          sessionKey: "main",
          selectedSession: undefined,
          sessionsResult: null,
          thinkingSession: { thinkingLevel: "", thinkingDefault: "medium" },
        },
      },
    );
    page.type("/think");
    const think = page.commands().find(({ id }) => id.endsWith("command-think"));
    expect(think).toMatchObject({ value: "Medium", opensChoices: true });
    page.key("Tab");
    const view = page.menus.slash();
    expect(view?.mode).toBe("arguments");
    expect(view?.groups[0]!.heading).toMatch(/^\/think \S/);
    const current = () => page.commands().filter((option) => option.current);
    expect(page.names(current())).toEqual(["medium"]);
    expect(current()[0]).toMatchObject({
      icon: { kind: "icon", name: "check" },
      keepsFocus: false,
    });
    expect(page.active()?.current).toBe(false);

    page.model.update((model) => ({ ...model!, thinkingSession: { thinkingLevel: "high" } }));
    expect(page.names(current())).toEqual(["high"]);

    page.patchMenus({ modelSwitching: true });
    expect(page.menus.slash()).toBeNull();
  });

  it("closes without a connection and after the conversation changed", () => {
    const page = setup();
    page.type("/");
    page.patchMenus({ connected: false });
    expect(page.menus.slash()).toBeNull();
    expect(page.menus.ownsEscape()).toBe(false);

    page.patchMenus({ connected: true });
    page.fill("/s");
    expect(page.menus.slash()).not.toBeNull();
    page.textarea().blur();
    page.scope.set("agent:other:main");
    page.settle();
    expect(page.menus.slash()).toBeNull();
  });

  it("leaves out commands that cannot run, and does not run one while sending is blocked", () => {
    const page = setup({ canSteerNow: false, submitDisabledReason: "Loading" });
    page.patch({ submitDisabledReason: "Loading" });
    page.type("/ste");
    expect(page.names(page.commands())).not.toContain("/steer");
    page.fill("/clear");
    page.key("Enter");
    expect(page.onSend).not.toHaveBeenCalled();
  });

  it.each([
    { scopes: ["operator.read", "operator.write", "operator.admin"], asked: true },
    { scopes: ["operator.read", "operator.write"], asked: false },
  ])("asks for the devices of the agent only as an admin ($asked)", async ({ scopes, asked }) => {
    const request = vi.fn(async () => ({ environments: [] }));
    const auth = { role: "operator", scopes };
    // SAFETY: the menu reads the rights of the client and sends requests.
    const gatewayClient = { request, auth } as unknown as GatewayBrowserClient;
    const page = setup({ gatewayClient, connected: false });
    page.type("/dev");
    expect(request).not.toHaveBeenCalled();
    page.patchMenus({ connected: true });
    page.type("i");
    expect(request.mock.calls).toEqual(
      asked ? [["environments.list", { agentId: "main", includeProfiles: false }]] : [],
    );
    await vi.dynamicImportSettled();
  });

  it("starts a goal instead of sending the command", () => {
    const page = setup();
    page.fill("/goal");
    const goal = page.commands().find(({ id }) => id.endsWith("command-goal"));
    expect(goal?.opensChoices).toBe(false);
    goal!.select();
    page.settle();
    expect(page.goal.mode()).toMatchObject({ action: "start" });
    expect(page.onSend).not.toHaveBeenCalled();
  });
});

describe("skills", () => {
  it("keeps the message from being sent while the list of skills loads", async () => {
    let finish: () => void = () => undefined;
    const commands: SlashCommandDef[] = [];
    const page = setup({
      getSkillCommands: () => [...commands],
      onSlashIntent: () => new Promise<void>((resolve) => (finish = resolve)),
    });
    page.type("Use $we");
    expect(page.menus.skills()).toMatchObject({ loading: true, options: [], activeId: null });
    expect(page.menus.blocksSubmit()).toBe(true);
    page.key("Enter");
    expect(page.onSend).not.toHaveBeenCalled();

    commands.push(SKILL);
    finish();
    await vi.waitFor(() => expect(page.menus.skills()?.loading).toBe(false));
    const [option] = page.menus.skills()!.options;
    expect(option).toMatchObject({ active: true, description: "Reads the forecast" });
    expect(option!.name.match.toLowerCase()).toBe("we");
    page.key("Enter");
    await vi.waitFor(() => expect(page.state.chatMessage).toContain("$weather"));
    expect(page.menus.skills()).toBeNull();
    expect(page.menus.blocksSubmit()).toBe(false);
  });
});

describe("skills that are one piece of the text", () => {
  const LIBRARY_SKILL: SlashCommandDef = {
    ...SKILL,
    key: "skill:harbor",
    name: "s_harbor_gu_0123456789abcdef0123",
    skillDisplayName: "Harbor Guide",
  };
  beforeEach(() => {
    replaceSlashCommands([SKILL, LIBRARY_SKILL]);
    return () => replaceSlashCommands(buildFallbackSlashCommands());
  });

  it.each([
    ["/harb", `/${LIBRARY_SKILL.name} `],
    ["Ask /harb", `Ask $${LIBRARY_SKILL.name} `],
  ])("puts a skill of a library in place of %s", async (typed, expected) => {
    const page = setup();
    page.type(typed);
    const option = page.commands().find(({ name }) => optionText(name).includes("Harbor"));
    option!.select();
    page.settle();
    expect(page.menus.blocksSubmit()).toBe(true);
    await vi.waitFor(() => expect(page.state.chatMessage).toBe(expected));
    page.settle();
    expect(page.textarea().value).toBe(expected);
    expect(page.chips()).toEqual([LIBRARY_SKILL.skillDisplayName]);
    expect(page.menus.blocksSubmit()).toBe(false);
    expect(page.menus.slash()).toBeNull();
  });

  it("does not search again for a skill that is a chip", async () => {
    const page = setup({ getSkillCommands: () => [SKILL] }, { draft: "Use $weather" });
    await page.chipEditor();
    selectComposerInput(page.textarea(), 12, 12);
    page.settle();
    expect(page.menus.skills()).toBeNull();
    readComposerEditor(page.textarea())!.replaceAll("Use $weath");
    page.settle();
    expect(page.menus.skills()).not.toBeNull();
  });
});

describe("people", () => {
  it("searches after an at sign and puts the chosen person into the text", async () => {
    const { request, mentionDirectory } = mentionClient();
    const page = setup({ mentionDirectory });
    page.type("Hi @");
    expect(page.menus.mentions()).toMatchObject({ loading: true, options: [] });
    expect(page.menus.ownsEscape()).toBe(true);
    await vi.waitFor(() => expect(page.menus.mentions()?.options).toHaveLength(2));
    expect(request).toHaveBeenCalledWith(
      "users.mentionable",
      expect.objectContaining({ sessionKey: "main", agentId: "main" }),
      expect.anything(),
    );
    const [ada, grace] = page.menus.mentions()!.options;
    expect(ada).toMatchObject({
      active: true,
      icon: { kind: "person", person: { profileId: "ada", name: "Ada" } },
    });
    expect(ada!.description).toBeTruthy();
    expect(grace!.description).toBeUndefined();
    page.key("ArrowDown");
    page.key("Enter");
    expect(page.state.chatMessage).toMatch(/^Hi @Grace/);
    expect(page.composer.mentions()).toEqual([
      expect.objectContaining({ profileId: "grace", start: 3 }),
    ]);
    expect(page.menus.mentions()).toBeNull();
  });

  it("offers another try only when the search failed, not when it was refused", async () => {
    let failing = true;
    const { mentionDirectory } = mentionClient(async () => {
      if (failing) {
        throw new Error("timeout");
      }
      return { users: [], truncated: false };
    });
    const page = setup({ mentionDirectory });
    page.type("@");
    await vi.waitFor(() => expect(page.menus.mentions()?.retry).not.toBeNull());
    failing = false;
    page.textarea().blur();
    page.menus.mentions()!.retry!();
    expect(document.activeElement).toBe(page.textarea());
    await vi.waitFor(() =>
      expect(page.menus.mentions()).toMatchObject({ loading: false, options: [], retry: null }),
    );
    expect(page.menus.mentions()?.invite).toBeNull();
  });

  it("offers the access levels of people who are invited with the message", async () => {
    const { mentionDirectory } = mentionClient(async () => ({
      users: [
        {
          profileId: "ada",
          displayName: "Ada",
          online: true,
          inviteAccessOptions: ["read", "send"],
        },
      ],
      truncated: false,
    }));
    const page = setup({ mentionDirectory });
    expect(page.menus.inviteOptions()).toBeNull();
    page.patchMenus({ mentionDirectory: { ...mentionDirectory, inviteAccessAvailable: true } });
    expect(page.menus.inviteOptions()?.size).toBe(0);
    page.type("@");
    await vi.waitFor(() => expect(page.menus.mentions()?.options).toHaveLength(1));
    page.key("Enter");
    expect(page.menus.inviteOptions()?.get("ada")).toEqual(["read", "send"]);
    const [mention] = page.composer.mentions();
    expect(mention?.access).toBeDefined();

    page.textarea().blur();
    page.menus.changeInvitations([{ ...mention!, access: "read" }]);
    expect(page.composer.mentions()).toEqual([{ ...mention, access: "read" }]);
    expect(page.state.chatMessage).toMatch(/^@Ada/);
    expect(document.activeElement).toBe(page.textarea());
  });

  it("gives other views access only while the text can take a person", async () => {
    let access: HumanMentionAccess | undefined;
    const release = vi.fn();
    const { mentionDirectory } = mentionClient();
    const page = setup({
      mentionDirectory,
      registerHumanMentionAccess: (value) => {
        access = value;
        return release;
      },
    });
    const read = await access!.request("Ada");
    expect(read?.insert("ada")).toBe(true);
    expect(page.state.chatMessage).toContain("@Ada");
    page.patchMenus({ mentionDirectory: undefined });
    expect(await access!.request("Grace")).toBeNull();
    page.injector.destroy();
    expect(release).toHaveBeenCalledOnce();
    expect(page.editor.menus()).toBeNull();
  });
});

describe("emoji", () => {
  it("completes a short name, also while a goal is written", async () => {
    // jsdom has no editing commands.
    const insert = vi.fn((_command: string, _ui: boolean, text: string) => {
      page.edit("insertText", text);
      return true;
    });
    Object.defineProperty(document, "execCommand", { configurable: true, value: insert });
    onTestFinished(() => void Reflect.deleteProperty(document, "execCommand"));
    const page = setup();
    page.goal.begin();
    page.settle();
    page.type("Done :tad");
    await vi.waitFor(() => expect(page.menus.emoji()?.options.length).toBeGreaterThan(0));
    const [option] = page.menus.emoji()!.options;
    expect(optionText(option!.name)).toBe(":tada:");
    expect(option!.icon).toEqual({ kind: "emoji", text: "\u{1F389}" });
    expect(page.menus.ownsEscape()).toBe(false);
    page.key("Enter");
    expect(page.textarea().value).toContain("\u{1F389}");
    expect(page.menus.emoji()).toBeNull();
  });

  it("opens after a name that an input method wrote", async () => {
    const page = setup();
    page.compose("compositionstart");
    page.edit("insertCompositionText", ":tad", { isComposing: true });
    expect(page.menus.emoji()).toBeNull();
    page.compose("compositionend", ":tad");
    await vi.waitFor(() => expect(page.menus.emoji()?.options.length).toBeGreaterThan(0));
  });

  it("stays closed at the same place after the user pressed outside", async () => {
    const page = setup();
    page.type(":tad");
    await vi.waitFor(() => expect(page.menus.emoji()).not.toBeNull());
    page.menus.dismiss("outside");
    page.caret(4);
    expect(page.menus.emoji()).toBeNull();
    page.type("a");
    await vi.waitFor(() => expect(page.menus.emoji()).not.toBeNull());
  });
});
