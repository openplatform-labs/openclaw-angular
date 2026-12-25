import type { SkillsWorkshopListResult, SkillWorkshopChange } from "@openclaw/gateway-protocol";
import { retainGatewayResponsePayload } from "@openclaw/gateway-client/protocol-request";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { i18n } from "@ui/i18n/index.ts";
import { createRuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import {
  createContext,
  createRuntimeConfigStub,
} from "@ui/pages/skill-workshop/skill-workshop-page.test-support.ts";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { installToasts } from "../agents/state/testing/page-root";
import {
  archived,
  change,
  draftAccess,
  draftFor,
  gateway,
  list,
  mount,
  mutationAccess,
  type RequestParams,
  skill,
  SKILL,
  skillRead,
  skillTarget,
  VERSION,
} from "./testing/workshop-fixture";

beforeEach(async () => {
  await i18n.setLocale("en");
});

const LEARNING = "Skill Workshop learning mode";
const messages = (toasts: ReturnType<typeof installToasts>) =>
  toasts().map((toast) => String(toast.message));

type Reply = SkillsWorkshopListResult | typeof skillRead | { change: SkillWorkshopChange };

describe("SkillWorkshopPage", () => {
  it.each(["list", "file", "mutation"])("ignores a retired %s failure", async (kind) => {
    const previous = createDeferred<Reply>();
    const selected = createDeferred<Reply>();
    const request = gateway({
      list:
        kind === "file"
          ? { ...list, skills: [skill, { ...skill, name: "release-notes" }] }
          : kind === "list"
            ? ({ agentId }) => (agentId === "research" ? previous.promise : selected.promise)
            : list,
      read: ({ name }) =>
        kind !== "file" ? skillRead : name === SKILL ? previous.promise : selected.promise,
      archive: previous.promise,
      restore: selected.promise,
      changes: { changes: kind === "mutation" ? [change] : [] },
    });
    const toasts = installToasts();
    const page = await mount(request, kind === "mutation" ? mutationAccess : undefined);
    if (kind === "mutation") {
      await page.openSkill(SKILL);
      await page.click("Archive");
    }
    if (kind === "file") {
      await page.openSkill(SKILL);
      await page.back();
      await page.openSkill("release-notes");
      selected.resolve({ ...skillRead, content: "Release notes procedure" });
      await page.waitText("Release notes procedure");
    } else {
      page.context.agentSelection.set("scout");
      page.detect();
    }
    const undo = kind === "mutation" ? await page.click("Undo") : null;
    if (undo) {
      expect(undo.getAttribute("aria-busy")).toBe("true");
    }
    previous.reject(new Error("Retired read failed"));
    await previous.promise.catch(() => undefined);
    page.detect();
    expect(page.root.textContent).not.toContain("Retired read failed");
    expect(toasts()).toEqual([]);
    if (kind === "list") {
      expect(page.loading()).not.toBeNull();
      selected.resolve({ ...list, agentId: "scout", skills: [], archived: [] });
      await page.eventually(() => expect(page.loading()).toBeNull());
    } else if (kind === "file") {
      expect(page.title()).toBe("release-notes");
    } else {
      expect(undo?.getAttribute("aria-busy")).toBe("true");
      selected.resolve({ change });
      await page.eventually(() => expect(page.refuses("Undo")).toBe(false));
      expect(request).toHaveBeenCalledWith("skills.workshop.restore", {
        ...skillTarget,
        agentId: "scout",
        versionId: VERSION,
      });
    }
  });

  it.each(["config", "library"])("retries %s only on request", async (source) => {
    const config = source === "config";
    const firstRead = createDeferred<unknown>();
    const retry = createDeferred<unknown>();
    const read = vi.fn().mockReturnValueOnce(firstRead.promise).mockReturnValue(retry.promise);
    const context = createContext(
      gateway({ [config ? "config.get" : "list"]: read, read: skillRead }),
      config ? { methods: ["config.patch"] } : undefined,
    );
    if (config) {
      const runtimeConfig = createRuntimeConfigCapability(context.gateway);
      onTestFinished(() => runtimeConfig.dispose());
      Object.assign(context, { runtimeConfig });
    }
    const page = await mount(context);
    await page.eventually(() => expect(read).toHaveBeenCalledOnce());
    firstRead.reject(new Error("Read unavailable"));
    await page.waitText("Read unavailable");
    expect(read).toHaveBeenCalledOnce();
    await page.click("Retry");
    if (!config) {
      // The message stays in its place, so that nothing moves until the answer is there.
      await page.eventually(() => expect(page.refuses("Retry")).toBe(true));
    }
    retry.resolve(config ? { config: {}, hash: "recovered", valid: true, issues: [] } : list);
    if (config) {
      await page.click(LEARNING);
      await page.waitPressed("Auto");
    } else {
      await page.waitText(change.summary!);
    }
    expect(page.root.textContent).not.toContain("Read unavailable");
    expect(read).toHaveBeenCalledTimes(2);
  });

  it.each([
    { reason: "retained version", versionId: VERSION, scopes: ["operator.admin"], action: "patch" },
    { reason: "pruned version", versionId: "pruned", scopes: ["operator.admin"], action: "patch" },
    { reason: "no admin scope", versionId: VERSION, scopes: ["operator.read"], action: "patch" },
    { reason: "undo restore", versionId: undefined, scopes: ["operator.admin"], action: "restore" },
  ] as const)("gates undo: $reason", async ({ versionId, scopes, action }) => {
    const request = gateway({ read: skillRead }, [{ ...change, versionId, action }]);
    const page = await mount(request, { ...mutationAccess, scopes: [...scopes] });
    await page.waitText(change.summary!);
    await page.waitPressed("History");
    expect(page.button("Undo")).toBeNull();
    await page.click(new RegExp(SKILL));
    const timeline = await page.eventually(() => {
      const result = page.root.querySelector<HTMLElement>(".sw-timeline");
      expect(result).not.toBeNull();
      return result!;
    });
    if (action === "restore") {
      await page.click("Undo", timeline);
      await page.eventually(() =>
        expect(request).toHaveBeenCalledWith("skills.workshop.archive", {
          ...skillTarget,
          undoRestoreChangeId: change.id,
        }),
      );
    } else if (versionId === VERSION && scopes.some((scope) => scope === "operator.admin")) {
      expect(page.button("Undo", { within: timeline })?.disabled).toBe(false);
    } else {
      expect(page.button("Undo", { within: timeline })).toBeNull();
    }
    await page.back();
    await page.click(/^Learned skills/);
    await page.eventually(() => expect(page.root.querySelector(".sw-grid .sw-row")).not.toBeNull());
    expect(page.button("Undo")).toBeNull();
  });

  it.each([
    {
      opens: "Drafts 1",
      drafts: [{ id: "d-1", skillName: SKILL, summary: "", createdAtMs: 1 }],
      changes: [change],
    },
    { opens: "History", drafts: [], changes: [change] },
    { opens: "Learned skills 1", drafts: [], changes: [] },
  ])("opens on $opens: the view that needs the person", async ({ opens, drafts, changes }) => {
    const page = await mount(gateway({ list: { ...list, drafts }, read: skillRead }, changes));
    await page.waitPressed(opens);
  });

  it("filters the skills, and clears the search when the selected agent changes", async () => {
    const request = gateway(
      {
        list: {
          ...list,
          skills: [skill, { ...skill, name: "release-notes", description: "Group entries" }],
        },
        read: skillRead,
      },
      [],
    );
    const page = await mount(request);
    const search = () => page.root.querySelector("cds-search");
    await page.eventually(() => expect(search()).not.toBeNull());
    const rows = () =>
      [...page.root.querySelectorAll(".sw-grid .sw-row__name")].map((name) => name.textContent);
    const type = (value: string) => {
      search()!.dispatchEvent(new CustomEvent("cds-search-input", { detail: { value } }));
      page.detect();
    };
    type("GROUP");
    expect(rows()).toEqual(["release-notes"]);
    type("nothing-like-this");
    await page.waitText("No skills match your search.");
    page.context.agentSelection.set("scout");
    await page.eventually(() => expect(rows().toSorted()).toEqual([SKILL, "release-notes"]));
    expect(search()?.value).toBe("");
  });

  it("sorts by use, by what was active last, and by name", async () => {
    const day = 24 * 60 * 60_000;
    const entry = (name: string, useCount: number, daysAgo: number) => ({
      ...skill,
      name,
      useCount,
      updatedAtMs: Date.now() - daysAgo * day,
    });
    const page = await mount(
      gateway(
        { list: { ...list, skills: [entry("b", 1, 3), entry("a", 9, 2), entry("c", 4, 1)] } },
        [],
      ),
    );
    const names = () =>
      [...page.root.querySelectorAll(".sw-grid .sw-row__name")].map((name) => name.textContent);
    await page.eventually(() => expect(names()).toEqual(["a", "c", "b"]));
    const sort = (value: string) => {
      const select = page.root.querySelector(".sw-sort cds-select")!;
      const item = select.querySelector<HTMLElementTagNameMap["cds-select-item"]>(
        `[data-value="${value}"]`,
      )!;
      select.dispatchEvent(
        new CustomEvent("cds-select-selected", { detail: { value: item.value } }),
      );
      page.detect();
    };
    sort("recent");
    expect(names()).toEqual(["c", "a", "b"]);
    sort("name");
    expect(names()).toEqual(["a", "b", "c"]);
  });
});

describe("without the skill-workshop plugin", () => {
  const methods = ["plugins.list", "plugins.setEnabled"];
  const withoutPlugin = { withoutPlugin: true, methods };
  function pluginGateway(
    initial: { enabled: boolean } | null,
    setEnabled: () => Promise<unknown> = () => createDeferred<unknown>().promise,
  ) {
    let entry = initial;
    return vi.fn(async (method: string, params?: unknown): Promise<unknown> => {
      if (method === "plugins.list") {
        return {
          plugins: entry ? [{ id: "skill-workshop", name: "Skill Workshop", ...entry }] : [],
          diagnostics: [],
          mutationAllowed: true,
        };
      }
      if (method === "plugins.setEnabled") {
        expect(params).toEqual({ pluginId: "skill-workshop", enabled: true });
        const result = await setEnabled();
        entry = { enabled: true };
        return result;
      }
      throw new Error(`unexpected ${method}`);
    });
  }
  const called = (request: ReturnType<typeof vi.fn>) =>
    request.mock.calls.map(([method]) => String(method));

  it("offers to turn the plugin on, then sends one enable request", async () => {
    const request = pluginGateway({ enabled: false });
    const page = await mount(request, withoutPlugin);

    await page.waitText("Skill Workshop is off");
    expect(page.button(LEARNING)).toBeNull();
    const enable = await page.eventually(() => {
      const match = page.button("Turn on Skill Workshop");
      expect(match).not.toBeNull();
      return match!;
    });
    enable.focus();
    enable.click();
    await page.eventually(() => expect(enable.getAttribute("aria-busy")).toBe("true"));
    expect(enable.disabled).toBe(false);
    expect(document.activeElement).toBe(enable);
    expect(page.button("Turning on…")).toBe(enable);
    enable.click();
    await page.eventually(() => expect(called(request)).toEqual(methods));
  });

  it("keeps the confirmed off state and toasts an explicitly rejected enable", async () => {
    const reason = "Plugins cannot be enabled on this Gateway.";
    const refusal = new GatewayRequestError({ code: "INVALID_REQUEST", message: reason });
    retainGatewayResponsePayload(refusal, undefined);
    const request = pluginGateway({ enabled: false }, () => Promise.reject(refusal));
    const toasts = installToasts();
    const page = await mount(request, withoutPlugin);

    await page.click("Turn on Skill Workshop");
    await page.eventually(() =>
      expect(messages(toasts)).toEqual([expect.stringContaining(reason)]),
    );
    expect(page.root.textContent).toContain("Skill Workshop is off");
    expect(page.root.textContent).not.toContain(reason);
    expect(page.refuses("Turn on Skill Workshop")).toBe(false);
    expect(called(request)).toEqual(methods);
  });

  it("recovers a lost enable response with catalog reads only", async () => {
    const reread = createDeferred<unknown>();
    const entry = (enabled: boolean) => ({ plugins: [{ id: "skill-workshop", enabled }] });
    const request = vi
      .fn()
      .mockResolvedValueOnce(entry(false))
      .mockRejectedValueOnce(new Error("Enable acknowledgement lost"))
      .mockReturnValueOnce(reread.promise)
      .mockResolvedValueOnce(entry(true));
    const page = await mount(request, withoutPlugin);
    const enable = await page.eventually(() => {
      const match = page.button("Turn on Skill Workshop");
      expect(match).not.toBeNull();
      return match!;
    });
    enable.focus();
    enable.click();
    await page.eventually(() => expect(request).toHaveBeenCalledTimes(3));
    await page.eventually(() => expect(page.button("Turn on Skill Workshop")).toBeNull());
    expect(page.root.textContent).not.toContain("Skill Workshop is off");
    reread.reject(new Error("Catalog unavailable"));
    await page.waitText("Couldn’t check whether Skill Workshop is on.");
    expect(page.button("Turn on Skill Workshop")).toBeNull();
    // The button with the focus is gone, so the panel takes it.
    expect(document.activeElement?.id).toBe("plugins-hub-panel");
    await page.click("Retry");
    await page.waitText("Skill Workshop is on. Reload to open it.");
    expect(called(request)).toEqual([...methods, "plugins.list", "plugins.list"]);
  });

  it("offers a reload when the Gateway turned it on but never published it here", async () => {
    const timers: Array<() => void> = [];
    const setRealTimeout = globalThis.setTimeout;
    const spy = vi
      .spyOn(globalThis, "setTimeout")
      // @ts-expect-error -- Node adds a member to the real one.
      .mockImplementation((run: () => void, delay?: number) => {
        if (delay === 15_000) {
          timers.push(run);
          return 0;
        }
        return setRealTimeout(run, delay);
      });
    onTestFinished(() => spy.mockRestore());
    const request = pluginGateway({ enabled: false }, () => Promise.resolve({ ok: true }));
    const page = await mount(request, withoutPlugin);

    await page.click("Turn on Skill Workshop");
    await page.eventually(() => expect(timers).toHaveLength(1));
    expect(page.button("Turning on…")).not.toBeNull();
    timers[0]!();
    await page.waitText("Skill Workshop is on. Reload to open it.");
    expect(page.button("Reload")).not.toBeNull();
    expect(page.button("Turn on Skill Workshop")).toBeNull();
  });

  it("summarizes a failed plugin check and retries it", async () => {
    const request = vi
      .fn()
      .mockRejectedValueOnce(new Error("catalog offline"))
      .mockResolvedValue({ plugins: [], diagnostics: [], mutationAllowed: true });
    const page = await mount(request, withoutPlugin);

    await page.waitText("Couldn’t check whether Skill Workshop is on.");
    expect(page.root.textContent).not.toContain("catalog offline");
    await page.click("Retry");
    await page.waitText("This Gateway doesn’t list the Skill Workshop plugin.");
  });

  it("tells operators without admin access who can turn it on", async () => {
    const page = await mount(pluginGateway({ enabled: false }), {
      ...withoutPlugin,
      scopes: ["operator.read"],
    });

    await page.waitText("An admin can turn it on from Plugins.");
    expect(page.button("Turn on Skill Workshop")).toBeNull();
    expect(page.root.textContent).not.toContain("Turn it on to let");
  });

  it("does not offer the button when plugins are turned off on the Gateway", async () => {
    const request = pluginGateway({ enabled: false });
    const runtimeConfig = createRuntimeConfigStub({
      sourceConfig: { plugins: { enabled: false } },
    });
    const page = await mount(request, { ...withoutPlugin, runtimeConfig });

    await page.waitText("Plugins are turned off on this Gateway.");
    expect(page.button("Turn on Skill Workshop")).toBeNull();
    expect(runtimeConfig.ensureLoaded).toHaveBeenCalled();
    expect(called(request)).toEqual(["plugins.list"]);
  });

  it.each([
    [null, "This Gateway doesn’t list the Skill Workshop plugin."],
    [{ enabled: true }, "Skill Workshop is on, but it isn’t available on this connection."],
  ])("explains a plugin that cannot be turned on (%j)", async (entry, expected) => {
    const request = pluginGateway(entry);
    const page = await mount(request, withoutPlugin);

    await page.waitText(expected);
    expect(page.button("Turn on Skill Workshop")).toBeNull();
    expect(called(request)).toEqual(["plugins.list"]);
  });
});

describe("the page of a skill", () => {
  it.each(["Archive", "Restore"] as const)(
    "shows the %s move before the reply and rolls it back on refusal",
    async (label) => {
      const archive = label === "Archive";
      const write = createDeferred<object>();
      const request = gateway(
        {
          list: {
            ...list,
            skills: archive ? [skill] : [],
            archived: archive ? [] : [archived(SKILL, VERSION, false)],
          },
          read: skillRead,
          [archive ? "archive" : "restore"]: write.promise,
        },
        [],
      );
      const toasts = installToasts();
      const page = await mount(request, { ...mutationAccess, search: `?skill=${SKILL}` });
      const control = await page.click(label);
      expect(control.getAttribute("aria-busy")).toBe("true");
      expect(control.getAttribute("aria-label")).toBe(archive ? "Archiving…" : "Restoring…");
      control.click();
      expect(
        request.mock.calls.filter(
          ([method]) => method === `skills.workshop.${label.toLowerCase()}`,
        ),
      ).toHaveLength(1);
      expect(page.title()).toBe(SKILL);
      await page.back();
      await page.click(/^Learned skills/);
      await page.waitPressed(archive ? "Archived 1" : "Active 1");
      expect(page.text(".sw-grid")).toContain(archive ? "Archiving…" : "Restoring…");
      write.reject(new Error("Could not save the skill"));
      await page.eventually(() => expect(messages(toasts)).toEqual(["Could not save the skill"]));
      expect(page.root.textContent).not.toContain("Could not save the skill");
      await page.waitPressed(archive ? "Active 1" : "Archived 1");
      expect(page.text(".sw-grid")).toContain(SKILL);
      await page.click(new RegExp(SKILL));
      await page.eventually(() => expect(page.refuses(label)).toBe(false));
    },
  );

  it("keeps newer navigation and ignores a pre-archive Retry after settlement", async () => {
    const other = { ...skill, name: "release-notes" };
    const original = { ...list, skills: [skill, other], archived: [] };
    const saved = { ...list, skills: [other], archived: [archived(SKILL, VERSION, false)] };
    const retry = createDeferred<SkillsWorkshopListResult>();
    const move = createDeferred<object>();
    const readList = vi
      .fn()
      .mockResolvedValueOnce(original)
      .mockReturnValueOnce(retry.promise)
      .mockResolvedValue(saved);
    const request = gateway({ list: readList, read: skillRead, archive: move.promise }, []);
    const runtimeConfig = createRuntimeConfigStub();
    runtimeConfig.state.lastError = "Configuration unavailable";
    const page = await mount(request, {
      ...mutationAccess,
      search: `?skill=${SKILL}`,
      runtimeConfig,
    });
    await page.eventually(() => expect(page.refuses("Retry")).toBe(false));
    await page.click("Retry");
    await page.click("Archive");
    await page.back();
    expect(page.search()).toBe("");
    await page.click("Active 1");
    await page.click(/release-notes/);
    move.resolve({ change });
    await page.eventually(() => expect(page.refuses("Archive")).toBe(false));
    expect(page.title()).toBe(other.name);
    retry.resolve(original);
    await retry.promise;
    await page.back();
    await page.waitPressed("Active 1");
    expect(page.text(".sw-grid")).not.toContain(SKILL);
    await page.click("Archived 1");
    await page.click(new RegExp(SKILL));
    await page.eventually(() => expect(page.refuses("Restore")).toBe(false));
    expect(request).toHaveBeenCalledWith("skills.workshop.read", {
      ...skillTarget,
      filePath: "SKILL.md",
      versionId: VERSION,
    });
  });

  it("does not offer Archive again when the write succeeds but the inventory read fails", async () => {
    const inventory = vi
      .fn()
      .mockResolvedValueOnce(list)
      .mockRejectedValueOnce(new Error("Inventory unavailable"))
      .mockResolvedValue({ ...list, skills: [], archived: [archived(SKILL, VERSION, false)] });
    const page = await mount(gateway({ list: inventory, read: skillRead }, []), {
      ...mutationAccess,
      search: `?skill=${SKILL}`,
    });
    await page.click("Archive");
    await page.waitText("Inventory unavailable");
    expect(page.button("Archive")).toBeNull();
    expect(page.search()).toBe(`?skill=${SKILL}`);
    await page.click("Retry");
    await page.eventually(() => expect(page.refuses("Restore")).toBe(false));
    expect(page.title()).toBe(SKILL);
  });

  it("opens an archived skill from a chat link", async () => {
    const versionId = "20260930T010000000Z-archive";
    const request = gateway({
      list: { ...list, archived: [...list.archived, archived("release-notes", versionId, false)] },
      read: ({ agentId, name, filePath, versionId: id }) => ({
        ...skillRead,
        content: `---\ndescription: >\n  Archived release\n  notes\n---\n${agentId}:${name}/${filePath}@${id}`,
      }),
      changes: { changes: [] },
    });
    const page = await mount(request, { search: "?skill=release-notes" });
    await page.waitText(`research:release-notes/SKILL.md@${versionId}`);
    expect(page.summary()).toBe("Archived release notes");
    await page.back();
    await page.click(/^Learned skills/);
    await page.waitPressed("Archived 1");
    expect(page.root.querySelector(".sw-sort")).toBeNull();
  });

  it.each([
    ["padded opening delimiter", "--- \n"],
    ["leading BOM", "\uFEFF---\n"],
    ["key starting with dashes", "---\nname: orchard\n---style: ripe\n"],
  ])("shows only the body of the instructions for a %s", async (_label, opening) => {
    const content = `${opening}description: Saved summary\n---\n    example line\n\n# Procedure`;
    const page = await mount(gateway({ read: { ...skillRead, content } }), {
      search: `?skill=${SKILL}`,
    });
    await page.waitText("Procedure");
    const body = page.root.querySelector(".sw-detail__body .sw-markdown")!;
    expect(body.querySelector("pre code")?.textContent).toBe("example line\n");
    expect(body.querySelector("h1")?.textContent).toBe("Procedure");
    expect(body.textContent).not.toContain("Saved summary");
  });

  it("compares saved metadata against today's", async () => {
    const page = await mount(
      gateway({
        read: ({ versionId }) => ({
          ...skillRead,
          content: `---\ndescription: ${versionId ? "Before" : skill.description}\n---\n`,
        }),
      }),
    );
    await page.openSkill(SKILL);
    await page.click("Compare");
    await page.eventually(() => expect(page.summary()).toBe("Before"));
    const lines = (kind: "remove" | "add") =>
      [...page.root.querySelectorAll(`.sw-diff__line--${kind} .sw-diff__text`)].map(
        (line) => line.textContent,
      );
    expect(lines("remove")).toContain("description: Before");
    expect(lines("add")).toContain(`description: ${skill.description}`);
    expect(page.root.querySelector("del")?.textContent).toBe("description: Before");
    await page.click("Back to current");
    await page.eventually(() => expect(page.summary()).toBe(skill.description));
    expect(page.root.querySelector(".sw-version-bar")).toBeNull();
  });

  it.each([
    { label: "Compare", live: true },
    { label: "View", live: false },
  ])(
    "opens an inline version with $label when live content is empty or absent",
    async ({ label, live }) => {
      const page = await mount(
        gateway({
          list: {
            ...list,
            skills: live ? [skill] : [],
            archived: [archived(SKILL, VERSION, live)],
          },
          read: ({ versionId }) => ({
            ...skillRead,
            content: versionId
              ? "---\ndescription: Saved summary\n---\n# Procedure\n\n    example"
              : "",
          }),
        }),
        { search: `?skill=${SKILL}` },
      );
      await page.click(/^History /);
      const timeline = page.root.querySelector<HTMLElement>(".sw-timeline")!;
      await page.click(label, timeline);
      if (live) {
        await page.eventually(() =>
          expect(page.text(".sw-timeline__body .sw-diff__key--remove")).toBe("Before"),
        );
        expect(page.text(".sw-diff__key--add")).toBe("Today");
        expect(page.text(".sw-diff__line--remove .sw-diff__text")).toBe("---");
      } else {
        const body = ".sw-timeline__body .sw-well .sw-markdown .chat-text";
        await page.eventually(() => expect(page.text(`${body} h1`)).toBe("Procedure"));
        expect(page.text(`${body} pre code`)).toBe("example");
        expect(page.text(body)).not.toContain("Saved summary");
      }
      const toggle = page.button(label, { within: timeline })!;
      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      toggle.click();
      page.detect();
      expect(page.root.querySelector(".sw-timeline__body")).toBeNull();
    },
  );

  it("says why a file could not be read, and reads it again on request", async () => {
    const read = vi
      .fn()
      .mockRejectedValueOnce(new Error("Disk is away"))
      .mockResolvedValue(skillRead);
    const page = await mount(gateway({ read }), { search: `?skill=${SKILL}` });
    await page.waitText("Disk is away");
    await page.click("Retry");
    await page.waitText(skillRead.content);
    expect(page.root.textContent).not.toContain("Disk is away");
  });

  it("takes the focus to the heading and gives it back to the row", async () => {
    const page = await mount(gateway({ read: skillRead }, []));
    const row = await page.eventually(() => {
      const match = page.root.querySelector<HTMLElement>(".sw-grid .sw-row__main");
      expect(match).not.toBeNull();
      return match!;
    });
    row.focus();
    row.click();
    await page.eventually(() => expect(document.activeElement?.tagName).toBe("H1"));
    page.context.navigate("skill-workshop", { search: "" });
    await page.eventually(() =>
      expect(document.activeElement?.getAttribute("data-workshop-row")).toBe(`skill:${SKILL}`),
    );
  });
});

describe("the learning mode", () => {
  it.each([
    { accepted: true, label: "Propose", mode: "propose" },
    { accepted: false, label: "Off", mode: "off" },
  ])("sets $mode (accepted: $accepted)", async ({ accepted, label, mode }) => {
    const patch = createDeferred<boolean>();
    const toasts = installToasts();
    const runtimeConfig = createRuntimeConfigStub({
      sourceConfig: {
        plugins: { entries: { "skill-workshop": { config: { autonomous: { mode: "auto" } } } } },
      },
      patch: vi.fn(() => patch.promise),
    });
    runtimeConfig.state.lastError = "Mode update refused";
    const page = await mount(gateway({ read: skillRead }), {
      methods: ["config.patch"],
      runtimeConfig,
    });
    await page.click(LEARNING);
    await page.click(label);
    expect(page.button(label, { pressed: true })?.getAttribute("aria-disabled")).toBe("true");
    expect(runtimeConfig.patch.mock.lastCall?.[0].raw).toEqual({
      plugins: { entries: { "skill-workshop": { config: { autonomous: { mode } } } } },
    });
    patch.resolve(accepted);
    if (accepted) {
      await page.eventually(() => expect(runtimeConfig.refresh).toHaveBeenCalled());
      return;
    }
    await page.eventually(() => {
      expect(messages(toasts)).toEqual([expect.stringContaining("Mode update refused")]);
      expect(page.button("Auto", { pressed: true })?.getAttribute("aria-disabled")).toBeNull();
    });
    expect(page.root.textContent).not.toContain("Mode update refused");
  });

  it("cannot be changed without the permission, and says why learning cannot start", async () => {
    const page = await mount(gateway({ read: skillRead }), {
      runtimeConfig: createRuntimeConfigStub({ sourceConfig: {} }),
      scopes: ["operator.read"],
    });
    await page.click(LEARNING);
    expect(page.button("Off")?.disabled).toBe(true);
    const learn = page.button("Learn from history")!;
    expect(learn.disabled).toBe(true);
    const hint = document.getElementById(learn.getAttribute("aria-describedby")!);
    expect(hint?.textContent).not.toBe("");
    expect(hint?.textContent).not.toContain("Open a session");
  });
});

describe("drafts", () => {
  it("reviews a draft as a diff against the live skill, applies it, and follows the skill", async () => {
    const draft = draftFor(SKILL);
    let drafts = [draft];
    const request = gateway({
      list: () => ({ ...list, drafts }),
      read: ({ draftId }) =>
        draftId
          ? { ...skillRead, content: "Synthetic procedure\nMatch transfers first." }
          : skillRead,
      applyDraft: () => {
        drafts = [];
        return { changes: [] };
      },
    });
    const page = await mount(request, draftAccess);
    await page.click("Drafts 1");
    await page.eventually(() => {
      expect(page.text(".sw-list__rows .sw-tag")).toBe("Update");
      expect(page.text(".sw-diff__key--remove")).toBe("Live skill");
      expect(page.text(".sw-diff__line--add")).toContain("Match transfers first.");
      expect(page.text(".sw-row__counts")).toMatch(/^\+1 ?−0$/);
    });
    await page.click("Open draft");
    await page.eventually(() => expect(page.summary()).toBe(draft.summary));
    await page.click("Apply");

    await page.eventually(() =>
      expect(request).toHaveBeenCalledWith("skills.workshop.applyDraft", {
        agentId: "research",
        name: SKILL,
        draftId: draft.id,
      }),
    );
    await page.eventually(() => {
      expect(page.search()).toBe(`?skill=${SKILL}`);
      expect(page.title()).toBe(SKILL);
      expect(page.button("Apply")).toBeNull();
    });
    await page.back();
    await page.waitPressed("Drafts 0");
  });

  it("closes the open draft, and opens it again", async () => {
    const page = await mount(
      gateway({ list: { ...list, drafts: [draftFor(SKILL)] }, read: skillRead }),
      draftAccess,
    );
    const row = await page.eventually(() => {
      const match = page.root.querySelector<HTMLElement>(".sw-row--draft .sw-row__main");
      expect(match?.getAttribute("aria-expanded")).toBe("true");
      return match!;
    });
    const body = () => page.root.querySelector(".sw-row__body");
    expect(row.getAttribute("aria-controls")).toBe(body()?.id);
    row.click();
    page.detect();
    expect(row.getAttribute("aria-expanded")).toBe("false");
    expect(body()).toBeNull();
    row.click();
    page.detect();
    expect(body()).not.toBeNull();
  });

  it("keeps unchanged draft instructions neutral while support files still need review", async () => {
    const request = gateway({
      list: { ...list, drafts: [draftFor(SKILL)] },
      read: ({ draftId, filePath }) => ({
        ...skillRead,
        files: draftId ? ["SKILL.md", "references/rollback.md"] : ["SKILL.md"],
        content:
          filePath === "references/rollback.md" ? "Rollback with make undo." : skillRead.content,
      }),
    });
    const page = await mount(request, draftAccess);
    await page.click("Drafts 1");
    await page.waitText("This version matches today’s instructions.");
    expect(page.root.querySelector(".sw-row__counts")).toBeNull();
    await page.click("Open draft");
    await page.click("references/rollback.md");
    await page.waitText("Rollback with make undo.");
    expect(page.refuses("Apply")).toBe(false);
    expect(page.refuses("Discard")).toBe(false);
    expect(request).not.toHaveBeenCalledWith("skills.workshop.applyDraft", expect.anything());
    expect(request).not.toHaveBeenCalledWith("skills.workshop.discardDraft", expect.anything());
  });

  it("keeps standalone draft Markdown intact and strips metadata from its instructions", async () => {
    const draft = draftFor("new-skill");
    const notes = "references/notes.md";
    const request = gateway({
      list: { ...list, skills: [], archived: [], drafts: [draft] },
      read: ({ filePath }: RequestParams) => ({
        files: ["SKILL.md", notes],
        content:
          filePath === notes
            ? "---\nx\n\n---"
            : "--- \ndescription: Draft summary\n---\n    run check",
      }),
    });
    const page = await mount(request, { search: `?draft=${draft.id}` });
    const preview = ".sw-detail--draft .sw-markdown .chat-text";
    await page.eventually(() => expect(page.text(`${preview} pre code`)).toBe("run check"));
    expect(page.text(preview)).not.toContain("Draft summary");
    const chip = await page.click(notes);
    await page.eventually(() => {
      const blocks = [...page.root.querySelectorAll(`${preview} > *`)];
      expect(blocks.map((block) => [block.tagName, block.textContent.trim()])).toEqual([
        ["HR", ""],
        ["P", "x"],
        ["HR", ""],
      ]);
    });
    // The buttons for the files stay while one of them is read.
    expect(page.button(notes)).toBe(chip);
    expect(chip.getAttribute("aria-current")).toBe("true");
    expect(request).toHaveBeenCalledWith("skills.workshop.read", {
      agentId: "research",
      name: draft.skillName,
      draftId: draft.id,
      filePath: notes,
    });
  });

  it("shows only the drafts of an agent with no learned skills", async () => {
    const request = gateway({
      list: { ...list, skills: [], archived: [], drafts: [draftFor("new-skill")] },
      read: skillRead,
    });
    const page = await mount(request);
    await page.click("Drafts 1");

    await page.eventually(() => expect(page.text(".sw-list__rows .sw-tag")).toBe("New skill"));
    expect(page.text(".sw-list__rows")).not.toMatch(/No archived skills|No active skills/);
    // Without the methods there is nothing to decide with.
    expect(page.button("Apply")).toBeNull();
    expect(page.button("Discard")).toBeNull();
  });

  it.each([
    { label: "with learned skills", skills: [skill], archived: list.archived },
    { label: "in an otherwise empty Workshop", skills: [], archived: [] },
  ])("keeps the list open after discarding its last draft $label", async (fixture) => {
    let drafts = [draftFor(SKILL)];
    const request = gateway({
      list: () => ({ ...list, ...fixture, drafts }),
      read: skillRead,
      discardDraft: () => {
        drafts = [];
        return { changes: [] };
      },
    });
    const page = await mount(request, draftAccess);
    await page.click("Drafts 1");
    await page.click("Discard");

    await page.waitPressed("Drafts 0");
    expect(page.text(".sw-list__rows")).toContain("No drafts yet.");
    expect(page.root.querySelector(".sw-detail")).toBeNull();
  });

  it("goes through the drafts, the newest first", async () => {
    const older = { ...draftFor("plum"), createdAtMs: 1 };
    const newer = { ...draftFor("berry"), createdAtMs: 2 };
    const page = await mount(
      gateway({ list: { ...list, drafts: [older, newer] }, read: skillRead }),
      {
        search: `?draft=${newer.id}`,
      },
    );
    await page.eventually(() => expect(page.title()).toBe("berry"));
    expect(page.text(".sw-pager__count")).toBe("1 of 2");
    const previous = page.button("Previous")!;
    expect(previous.getAttribute("aria-disabled")).toBe("true");
    previous.click();
    page.detect();
    expect(page.title()).toBe("berry");
    await page.click("Next");
    await page.eventually(() => expect(page.title()).toBe("plum"));
    expect(page.search()).toBe(`?draft=${older.id}`);
    expect(page.button("Next")?.getAttribute("aria-disabled")).toBe("true");
  });

  it("keeps an inline Apply in the list and rejects a discarded draft in the history", async () => {
    const discarded = draftFor(SKILL);
    const applied = { ...discarded, id: "another-draft", summary: "another draft", createdAtMs: 2 };
    let drafts = [discarded, applied];
    const request = gateway({
      list: () => ({ ...list, drafts }),
      read: skillRead,
      applyDraft: () => {
        drafts = [discarded];
        return { changes: [] };
      },
      discardDraft: () => {
        drafts = [];
        return { changes: [] };
      },
    });
    const page = await mount(request, draftAccess);
    const row = await page.eventually(() => {
      const match = [...page.root.querySelectorAll<HTMLElement>(".sw-row--draft")].find((entry) =>
        entry.textContent.includes(applied.summary),
      );
      expect(match).toBeDefined();
      return match!;
    });
    await page.click("Apply", row);
    await page.waitPressed("Drafts 1");
    expect(page.search()).toBe("");
    await page.click("Open draft");
    await page.eventually(() => expect(page.summary()).toBe(discarded.summary));
    const draftSearch = page.search();
    await page.back();
    await page.click("Discard");
    await page.waitPressed("Drafts 0");
    await page.openSkill(SKILL);
    await page.back();

    page.context.navigate("skill-workshop", { search: draftSearch });

    await page.waitText("This draft is not available");
    expect(page.search()).toBe(draftSearch);
    expect(page.root.querySelector(".sw-detail")).toBeNull();
  });
});

describe("the address", () => {
  it("names the open page, so Back returns to the list and a reload keeps the page", async () => {
    const draft = draftFor(SKILL);
    const request = gateway({ list: { ...list, drafts: [draft] }, read: skillRead });
    const page = await mount(request, draftAccess);
    await page.openSkill(SKILL);
    await page.eventually(() => expect(page.title()).toBe(SKILL));
    expect(page.context.navigate).toHaveBeenLastCalledWith("skill-workshop", {
      search: `?skill=${SKILL}`,
    });

    page.context.navigate("skill-workshop", { search: "" });
    await page.eventually(() => expect(page.root.querySelector(".sw-detail")).toBeNull());
    expect(page.root.querySelector(".sw-library")).not.toBeNull();
    page.destroy();

    const reloaded = await mount(request, { ...draftAccess, search: `?draft=${draft.id}` });
    await reloaded.eventually(() => expect(reloaded.summary()).toBe(draft.summary));
  });

  it.each([
    ["?skill=missing-skill", "The skill “missing-skill” is not available"],
    ["?draft=missing-draft", "This draft is not available"],
  ])("keeps an unavailable page %s instead of opening the next draft", async (search, message) => {
    const waiting = draftFor("waiting");
    const request = gateway({ list: { ...list, drafts: [waiting] }, read: skillRead });
    const page = await mount(request, { search });
    await page.waitText(message);
    expect(page.search()).toBe(search);
    expect(request).not.toHaveBeenCalledWith("skills.workshop.read", expect.anything());
    expect(page.button("Apply")).toBeNull();
    const link = page.root.querySelector<HTMLAnchorElement>("a[data-alert-action]")!;
    expect(link.textContent.trim()).toBe("Back to workshop");
    expect(link.getAttribute("href")).toBe("/skills/workshop");
    link.click();
    await page.click("Open draft");
    await page.eventually(() => expect(page.summary()).toBe(waiting.summary));
  });

  it("keeps the applied skill open when an earlier Retry returns its old draft list", async () => {
    const plum = { ...draftFor("plum-notes"), id: "plum-draft" };
    const berry = { ...draftFor("berry-notes"), id: "berry-draft", createdAtMs: 2 };
    const saved = archived(plum.skillName, "plum-archived", false);
    const original = { ...list, skills: [], archived: [saved], drafts: [plum, berry] };
    const applied = {
      ...original,
      archived: [{ ...saved, live: true }],
      skills: [{ ...skill, name: plum.skillName, description: "Orchard notes" }],
      drafts: [berry],
    };
    const retry = createDeferred<typeof original>();
    const readList = vi
      .fn()
      .mockResolvedValueOnce(original)
      .mockReturnValueOnce(retry.promise)
      .mockResolvedValue(applied);
    const runtimeConfig = createRuntimeConfigStub();
    runtimeConfig.state.lastError = "Configuration unavailable";
    const page = await mount(
      gateway(
        {
          list: readList,
          applyDraft: { changes: [] },
          read: ({ draftId }) => ({
            ...skillRead,
            content: draftId ? "Draft instructions" : "Water the plum trees.",
          }),
        },
        [],
      ),
      { ...draftAccess, runtimeConfig, search: `?draft=${plum.id}` },
    );
    await page.eventually(() => expect(page.refuses("Apply")).toBe(false));
    await page.click("Retry");
    expect(readList).toHaveBeenCalledTimes(2);
    await page.click("Apply");
    await page.waitText("Water the plum trees.");
    expect(page.summary()).toBe("Orchard notes");
    expect(page.search()).toBe("?skill=plum-notes");
    await page.eventually(() => expect(page.refuses("Archive")).toBe(false));

    retry.resolve(original);
    await page.eventually(() => expect(page.summary()).toBeUndefined());
    expect(page.button("Restore")).toBeNull();
    expect(page.search()).toBe("?skill=plum-notes");
    expect(page.root.textContent).toContain("Water the plum trees.");

    await page.click("Retry");
    await page.eventually(() => expect(page.summary()).toBe("Orchard notes"));
    await page.eventually(() => expect(page.refuses("Archive")).toBe(false));
    expect(page.search()).toBe("?skill=plum-notes");
  });
});
