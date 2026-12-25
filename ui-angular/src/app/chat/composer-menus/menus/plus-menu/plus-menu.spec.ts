import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationConfigCapability } from "@ui/app/config.ts";
import type { SessionToolOverrides } from "@ui/lib/sessions/patch.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import type {
  ChatComposerCapabilityMenuProps,
  ChatComposerMenuSkill,
} from "@ui/pages/chat/composer-capability-types.ts";
import type { MicrophonePickerProps } from "@ui/pages/chat/composer-microphone-picker.ts";
import type { ComposerLibraryProps } from "@ui/pages/chat/composer-library-session.ts";
import type { PluginActionItem } from "@ui/plugins/control-ui-actions.ts";
import { describe, expect, it, vi } from "vitest";
import {
  createGatewayFixture,
  createPageInjector,
} from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../../core/gateway/gateway.service";
import { createPlusMenu } from "./plus-menu";
import { flattenEntries, type PlusMenuItem, type PlusMenuServer } from "./plus-menu-entries";
import type { PlusMenuRootToggle } from "./plus-menu-options";
import { capabilitiesOf, docsServer, docsTools, microphoneOf } from "./testing/plus-menu-fixture";

function setup(
  options: {
    capabilities?: ChatComposerCapabilityMenuProps | null;
    overrides?: SessionToolOverrides | null;
    attachments?: ChatAttachmentControlsProps;
    actions?: readonly PluginActionItem[];
    toggles?: readonly PlusMenuRootToggle[];
    microphone?: MicrophonePickerProps;
  } = {},
) {
  const capabilities = signal(options.capabilities ?? null);
  const overrides = signal(options.overrides ?? null);
  const attachments = signal<ChatAttachmentControlsProps>(options.attachments ?? {});
  const actions = signal(options.actions ?? []);
  const toggles = signal(options.toggles ?? []);
  const disabled = signal(false);
  const focus = vi.fn();
  const openInput = vi.fn((_kind: string, dismiss?: () => boolean) => dismiss?.() ?? true);
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: createGatewayFixture().gateway }],
  });
  const injector = createPageInjector();
  const menu = runInInjectionContext(injector, () =>
    createPlusMenu({
      attachments,
      capabilities,
      toolOverrides: overrides,
      disabled,
      pluginActions: actions,
      rootToggles: toggles,
      microphone: signal(options.microphone),
      inputHandle: { open: openInput },
      focus,
    }),
  );
  const settle = () => TestBed.tick();
  const rows = () => flattenEntries(menu.entries());
  const row = (id: string): PlusMenuItem | undefined =>
    rows().find((entry): entry is PlusMenuItem => entry.kind === "item" && entry.id === id);
  const server = (name: string): PlusMenuServer | undefined =>
    rows().find(
      (entry): entry is PlusMenuServer => entry.kind === "server" && entry.label === name,
    );
  const text = (id: string) => {
    const entry = rows().find((candidate) => candidate.id === id);
    return entry?.kind === "message" ? entry : undefined;
  };
  settle();
  return {
    menu,
    capabilities,
    overrides,
    attachments,
    actions,
    toggles,
    disabled,
    focus,
    openInput,
    injector,
    settle,
    rows,
    row,
    server,
    text,
    ids: () => rows().map((entry) => entry.id),
    show(...path: string[]) {
      menu.setOpen(true);
      for (const id of path) {
        menu.select(id);
      }
      settle();
    },
  };
}

const SKILLS: ChatComposerMenuSkill[] = [
  { key: "notes", name: "Notes", enabled: true, baseEnabled: true },
  { key: "nfd", name: "é", enabled: false, baseEnabled: false, missingDeps: true },
];

function libraryOf(overrides: Partial<ComposerLibraryProps> = {}): ComposerLibraryProps {
  const pin = {
    skillId: "release",
    name: "release-notes",
    slug: "release-notes",
    description: "Draft release notes",
    revision: "a".repeat(64),
    ownerProfileId: "alice",
    ownerLabel: "Alice",
  };
  return {
    loading: false,
    busy: false,
    error: null,
    canWrite: true,
    onRead: vi.fn(),
    onActivate: vi.fn(),
    onReload: vi.fn(),
    result: {
      entries: [],
      profileId: "alice",
      multipleProfiles: false,
      defaultTarget: "personal",
      canManageWorkspace: false,
      defaultSelectionLimit: 10,
      session: {
        sessionKey: "main",
        selections: [pin],
        attachable: [
          {
            ...pin,
            skillId: "triage",
            name: "Triage",
            slug: "triage",
            authorProfileId: "alice",
            shared: true,
            enabled: true,
            removed: false,
            createdAt: 0,
            updatedAt: 0,
            canEdit: false,
          },
        ],
      },
    },
    ...overrides,
  };
}

describe("root of the plus menu", () => {
  it("offers files and the camera, and only images when nothing else is taken", () => {
    const page = setup();
    expect(page.menu.available()).toBe(true);
    expect(page.ids()).toEqual(["camera", "media", "file"]);

    page.attachments.set({ imagesOnly: true });
    expect(page.ids()).toEqual(["camera", "photo"]);

    // SAFETY: only this flag of the configuration is read.
    const uploadConfig = {
      current: { uploadsEnabled: false },
    } as unknown as ApplicationConfigCapability;
    page.attachments.set({ uploadConfig });
    expect(page.ids()).toEqual([]);
    expect(page.menu.available()).toBe(false);
  });

  it("closes before the browser asks for a file", () => {
    const page = setup();
    page.show();
    expect(page.menu.select("file")).toBe(false);
    expect(page.openInput).toHaveBeenCalledExactlyOnceWith("file", expect.any(Function));
    expect(page.menu.open()).toBe(false);
  });

  it("does not open while it is disabled", () => {
    const page = setup();
    page.disabled.set(true);
    page.menu.setOpen(true);
    expect(page.menu.open()).toBe(false);
  });

  it.each([
    {
      stale: false,
      hint: "Web search is off for this Gateway. It can’t be turned on for a single session.",
    },
    {
      stale: true,
      hint: "Web search is off for this Gateway. Select Web search to clear this session’s choice to turn it on.",
    },
  ])(
    "describes Web search when Gateway search is off (stale choice: $stale)",
    ({ stale, hint }) => {
      const patch = vi.fn();
      const skills = { "fixture-skill": false };
      const page = setup({
        overrides: stale ? { webSearch: true, skills } : null,
        capabilities: capabilitiesOf({ webSearchBaseEnabled: false, onPatchToolOverrides: patch }),
      });
      page.show();
      expect(page.row("toggle-web-search")).toMatchObject({
        label: "Web search",
        checked: false,
        disabled: !stale,
        reason: hint,
      });
      page.menu.select("toggle-web-search");
      if (stale) {
        expect(patch).toHaveBeenCalledExactlyOnceWith({ skills });
      } else {
        expect(patch).not.toHaveBeenCalled();
      }
    },
  );

  it("changes nothing while the connection is gone, and says so", () => {
    const patch = vi.fn();
    const reason = "Reconnect to change session tools.";
    const page = setup({
      capabilities: capabilitiesOf({
        mutationBlockedReason: reason,
        onPatchToolOverrides: patch,
        skills: SKILLS,
        mcpServers: [docsServer(true)],
      }),
    });
    page.show();
    expect(page.row("toggle-web-search")).toMatchObject({ disabled: true, reason });
    page.menu.select("toggle-web-search");
    page.show("open-skills");
    expect(page.row("skill:notes")).toMatchObject({ disabled: true, reason });
    page.menu.select("skill:notes");
    page.menu.select("back");
    page.show("open-connectors");
    expect(page.server("docs")).toMatchObject({ disabled: true, reason });
    page.server("docs")?.toggle();
    expect(patch).not.toHaveBeenCalled();
  });

  it("lists the plugins once and runs their actions", () => {
    const run = vi.fn();
    const action = (patch: Partial<PluginActionItem>): PluginActionItem => ({
      key: "a",
      pluginId: "example",
      pluginName: "Example",
      label: "Run",
      icon: "plug",
      disabled: false,
      running: false,
      run,
      ...patch,
    });
    const page = setup({
      actions: [action({}), action({ key: "b", label: "Sync", running: true, disabled: true })],
    });
    page.show();
    expect(page.ids().filter((id) => id.startsWith("plugin:"))).toEqual(["plugin:example"]);
    page.menu.select("plugin:example");
    expect(page.menu.view()).toBe("plugin:example");
    expect(page.row("action:b")).toMatchObject({ label: "Cancel: Sync", icon: "square" });
    expect(page.menu.select("action:b")).toBe(false);
    expect(run).not.toHaveBeenCalled();
    expect(page.menu.select("action:a")).toBe(true);
    expect(run).toHaveBeenCalledOnce();
    expect(page.menu.open()).toBe(false);

    page.show("plugin:example");
    page.actions.set([]);
    expect(page.menu.view()).toBe("root");
  });

  it("uses the switches of the page and the microphone", () => {
    const onChange = vi.fn();
    const toggle = { value: "incognito", label: "Incognito", checked: false, disabled: false };
    const page = setup({ toggles: [{ ...toggle, onChange }], microphone: microphoneOf() });
    page.show();
    expect(page.ids().slice(0, 2)).toEqual(["incognito", "open-microphone"]);
    expect(page.menu.select("incognito")).toBe(false);
    expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
    page.toggles.set([{ ...toggle, disabled: true, title: "Not here", onChange }]);
    expect(page.row("incognito")?.reason).toBe("Not here");
    page.menu.select("incognito");
    expect(onChange).toHaveBeenCalledOnce();
    page.menu.select("open-microphone");
    expect(page.menu.view()).toBe("microphone");
  });
});

describe("microphone in the plus menu", () => {
  const usb = { deviceId: "usb", label: "USB microphone" };

  it("lists the devices only while its view is on screen", () => {
    const microphone = microphoneOf({ devices: [usb], selectedDeviceId: "usb" });
    const page = setup({ microphone });
    page.show();
    expect(microphone.onOpen).not.toHaveBeenCalled();
    page.show("open-microphone");
    expect(microphone.onOpen).toHaveBeenCalledExactlyOnceWith(false);
    expect(page.row("device:")).toMatchObject({ label: "System default", selected: false });
    expect(page.row("device:usb")).toMatchObject({ choice: true, selected: true });
    expect(page.row("start-talk")).toBeUndefined();
    page.menu.select("back");
    page.settle();
    expect(page.menu.view()).toBe("root");
    expect(microphone.onClose).toHaveBeenCalledOnce();

    page.show("open-microphone");
    expect(page.menu.select("device:")).toBe(true);
    page.settle();
    expect(microphone.onSelect).toHaveBeenCalledExactlyOnceWith("");
    expect(page.menu.open()).toBe(false);
    expect(microphone.onClose).toHaveBeenCalledTimes(2);
  });

  it("says why there is no device, and that a change waits for the next session", () => {
    const failed = setup({ microphone: microphoneOf({ issue: "permission-blocked" }) });
    failed.show("open-microphone");
    expect(failed.text("unavailable")).toMatchObject({ warning: true, role: "status" });
    expect(failed.ids()).not.toContain("device:");
    TestBed.resetTestingModule();

    const none = setup({ microphone: microphoneOf({ issue: "none-found" }) });
    none.show("open-microphone");
    expect(none.text("unavailable")).toMatchObject({ warning: false });
    TestBed.resetTestingModule();

    const active = setup({ microphone: microphoneOf({ devices: [usb], voiceActive: true }) });
    active.show("open-microphone");
    expect(active.text("active-hint")?.text).toBe(
      "Changes apply when you start your next Talk session.",
    );
  });

  it("leads to what talk and dictation lack", () => {
    const microphone = microphoneOf({
      realtimeStatus: "unavailable",
      dictationStatus: "unavailable",
      onStartTalk: vi.fn(),
      onOpenTalkSettings: vi.fn(),
    });
    const page = setup({ microphone });
    page.show("open-microphone");
    expect(page.row("capability:realtime")).toMatchObject({
      detail: "Configure",
      disabled: false,
      icon: "alertTriangle",
    });
    expect(page.row("capability:dictation")).toMatchObject({ disabled: true });
    page.menu.select("capability:realtime");
    expect(microphone.onOpenTalkSettings).toHaveBeenCalledOnce();
    expect(page.menu.select("start-talk")).toBe(true);
    expect(microphone.onStartTalk).toHaveBeenCalledOnce();
  });

  it("asks once for a key that both need", () => {
    const onConfigureApiKey = vi.fn();
    const microphone = microphoneOf({
      realtimeStatus: "unavailable",
      dictationStatus: "unavailable",
      apiKeyProviders: { talk: "openai", dictation: "openai" },
      onConfigureApiKey,
    });
    const page = setup({ microphone });
    page.show("open-microphone");
    expect(page.ids().filter((id) => /^(?:api-key|capability)/u.test(id))).toEqual([
      "api-key:openai",
    ]);
    expect(page.row("api-key:openai")?.text).toMatch(/^Talk and Dictation need /u);
    page.menu.select("api-key:openai");
    expect(onConfigureApiKey).toHaveBeenCalledExactlyOnceWith("openai");
  });
});

describe("skills in the plus menu", () => {
  it("loads what a view needs when it is shown, and again after opening", () => {
    const onLoadSkills = vi.fn();
    const onLoadView = vi.fn();
    const page = setup({ capabilities: capabilitiesOf({ onLoadSkills, onLoadView }) });
    expect(onLoadSkills).not.toHaveBeenCalled();
    page.show();
    expect(onLoadSkills).toHaveBeenCalledOnce();
    expect(onLoadView).toHaveBeenLastCalledWith("root");
    page.show("open-skills");
    expect(onLoadView).toHaveBeenLastCalledWith("skills");
    page.menu.setOpen(false);
    page.settle();
    expect(page.menu.view()).toBe("root");
    page.show();
    expect(onLoadSkills).toHaveBeenCalledTimes(2);
  });

  it("filters skills across groups and restores the catalog when header search closes", () => {
    const page = setup({ capabilities: capabilitiesOf({ skills: SKILLS }) });
    page.show("open-skills");
    page.menu.search.show();
    expect(page.focus).toHaveBeenLastCalledWith("search");
    page.menu.search.setQuery("É");
    expect(page.row("skill:notes")).toBeUndefined();
    expect(page.row("skill:nfd")).toMatchObject({ disabled: true });
    page.menu.search.setQuery("missing");
    expect(page.text("skills-empty")?.text).toBe("No skills match your search.");
    page.menu.select("back");
    expect(page.menu.search.open()).toBe(false);
    expect(page.menu.view()).toBe("skills");
    expect(page.row("skill:notes")).toMatchObject({ checked: true });
    page.menu.select("back");
    expect(page.menu.view()).toBe("root");
  });

  it("turns a skill off for the session only", () => {
    const patch = vi.fn();
    const page = setup({
      capabilities: capabilitiesOf({ skills: SKILLS, onPatchToolOverrides: patch }),
    });
    page.show("open-skills");
    page.menu.select("skill:notes");
    expect(patch).toHaveBeenCalledExactlyOnceWith({ skills: { notes: false } });
    page.menu.select("skill:nfd");
    expect(patch).toHaveBeenCalledOnce();
  });

  it("keeps skill navigation through a slow read, a failure and a retired read", async () => {
    let answer: (rows: ChatComposerMenuSkill[] | null) => void = () => undefined;
    const retired = new Promise<ChatComposerMenuSkill[] | null>((resolve) => {
      answer = resolve;
    });
    const page = setup({ capabilities: capabilitiesOf({ skillsRead: retired }) });
    page.show("open-skills");
    expect(page.ids()).toContain("skills-loading");
    expect(page.row("manage-skills")?.href).toBe("/control/skills");

    page.capabilities.set(capabilitiesOf({ skillsRead: Promise.reject(new Error("offline")) }));
    page.settle();
    await vi.waitFor(() => expect(page.text("skills-error")?.role).toBe("alert"));

    page.capabilities.set(capabilitiesOf({ skillsRead: Promise.resolve(SKILLS), skills: SKILLS }));
    page.settle();
    await vi.waitFor(() => expect(page.row("skill:notes")?.label).toBe("Notes"));
    answer([{ key: "old", name: "Old", enabled: true, baseEnabled: true }]);
    await retired;
    expect(page.row("skill:old")).toBeUndefined();
  });

  it("goes to the page that manages the skills", () => {
    const onNavigate = vi.fn();
    const page = setup({ capabilities: capabilitiesOf({ onNavigate }) });
    page.show("open-skills");
    expect(page.menu.select("manage-skills")).toBe(true);
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith("skills");
    page.show("open-connectors");
    page.menu.select("manage-plugins");
    expect(onNavigate).toHaveBeenLastCalledWith("plugins");
  });

  it("adds, reads, updates and removes the skills of a library", () => {
    const library = libraryOf();
    const page = setup({ capabilities: capabilitiesOf({ library }) });
    page.show("open-skills", "library-selected:release");
    expect(page.menu.view()).toBe("library:release");
    page.menu.select("library-read:release");
    expect(library.onRead).toHaveBeenCalledExactlyOnceWith("release", "a".repeat(64));
    page.menu.select("library-refresh:release");
    expect(library.onActivate).toHaveBeenLastCalledWith("refresh", "release");
    page.menu.select("library-detach:release");
    expect(library.onActivate).toHaveBeenLastCalledWith("detach", "release");
    expect(page.menu.view()).toBe("skills");

    page.menu.select("library-add");
    expect(page.menu.view()).toBe("libraries");
    page.menu.select("library-attach:triage");
    expect(library.onActivate).toHaveBeenLastCalledWith("attach", "triage", "a".repeat(64));

    page.capabilities.set(
      capabilitiesOf({ library: { ...library, canWrite: false, error: "Library unavailable" } }),
    );
    expect(page.row("library-attach:triage")?.disabled).toBe(true);
    expect(page.text("library-error")).toMatchObject({
      text: "Library unavailable",
      role: "alert",
    });
    page.menu.select("library-reload");
    expect(library.onReload).toHaveBeenCalledOnce();
    page.menu.select("back");
    expect(page.menu.view()).toBe("skills");
  });
});

describe("connectors in the plus menu", () => {
  it("expands one server at a time and keeps switch and bulk tool actions separate", () => {
    const tools = docsTools(true);
    const find = tools.groups[0]?.tools[1];
    if (find) {
      find.label = "find";
    }
    const patch = vi.fn();
    const open = vi.fn();
    const page = setup();
    const publish = () =>
      page.capabilities.set(
        capabilitiesOf({
          webSearchBaseEnabled: false,
          skills: [
            {
              key: "release",
              name: "Release",
              enabled: false,
              baseEnabled: true,
              missingDeps: true,
            },
          ],
          mcpServers: [docsServer(true), { ...docsServer(true), name: "other" }],
          toolsEffectiveResult: tools,
          onOpenToolAccess: open,
          onPatchToolOverrides: (value) => {
            patch(value);
            page.overrides.set(value);
          },
        }),
      );
    publish();
    page.show("open-connectors");
    page.server("docs")?.toggle();
    expect(patch).toHaveBeenLastCalledWith({ mcpServers: { docs: false } });
    expect(open).not.toHaveBeenCalled();

    page.menu.select("server:docs");
    expect(open).toHaveBeenLastCalledWith("docs");
    expect(page.row("mcp-tool:search")).toMatchObject({ label: "Search documents", checked: true });
    expect(page.row("tools-all")?.label).toBe("Turn all off");
    page.menu.select("tools-all");
    expect(patch).toHaveBeenLastCalledWith({
      mcpServers: { docs: false },
      mcpToolsDeny: { docs: ["list", "search"] },
    });
    expect(page.row("tools-all")?.label).toBe("Turn all on");
    page.menu.select("server:other");
    expect(open).toHaveBeenLastCalledWith("other");
    expect(page.row("mcp-tool:search")).toBeUndefined();

    page.overrides.update((current) => ({
      ...current,
      webSearch: true,
      skills: { release: true },
      mcpToolsDeny: { docs: ["list", "find", "search"] },
    }));
    page.menu.select("back");
    expect(page.menu.customized()).toBe(true);
    page.menu.select("open-session-tools");
    expect(page.text("custom-settings")?.text).toBe("4 custom settings");
    expect(page.rows()).toContainEqual(
      expect.objectContaining({ value: "Saved as on, but off in Settings" }),
    );
    expect(page.rows()).toContainEqual(
      expect.objectContaining({ value: "Saved as on, currently unavailable" }),
    );
    expect(page.text("disabled-tools:docs")?.text).toBe("list, find, and Search documents");
    page.menu.select("clear-overrides");
    expect(patch).toHaveBeenLastCalledWith(null);
    expect(page.focus).toHaveBeenLastCalledWith({ item: "back" });
    expect(page.row("clear-overrides")).toBeUndefined();
    expect(page.text("tool-defaults")?.role).toBe("status");
  });

  it("describes a failed tool read and asks again", () => {
    const open = vi.fn();
    const page = setup({
      capabilities: capabilitiesOf({
        mcpServers: [docsServer(true)],
        toolsEffectiveError: true,
        onOpenToolAccess: open,
      }),
    });
    page.show("open-connectors", "server:docs");
    const error = page.text("tools-error");
    expect(error).toMatchObject({
      role: "status",
      text: "Couldn’t load tools for this MCP server.",
      action: { label: "Retry" },
    });
    open.mockClear();
    error?.action?.run();
    expect(open).toHaveBeenCalledExactlyOnceWith("docs");
  });

  it.each(["mcp-not-yet-connected", "mcp-not-yet-listed", "mcp-stale-catalog"])(
    "shows the discovery guidance of the Gateway without a failure (%s)",
    (id) => {
      const text = "MCP tools will appear here after the next agent run discovers them.";
      const page = setup({
        capabilities: capabilitiesOf({
          mcpServers: [docsServer(true)],
          toolsEffectiveResult: {
            ...docsTools(),
            groups: [],
            notices: [{ id, severity: "info", message: text, servers: ["docs"] }],
          },
          onOpenToolAccess: vi.fn(),
        }),
      });
      page.show("open-connectors", "server:docs");
      expect(page.text("tools-empty")).toMatchObject({ text, role: "status" });
      expect(page.text("tools-empty")?.action).toBeUndefined();
    },
  );

  it("switches a server by its row when its tools cannot be shown", () => {
    const patch = vi.fn();
    const page = setup({
      capabilities: capabilitiesOf({
        mcpServers: [docsServer(true)],
        onPatchToolOverrides: patch,
      }),
    });
    page.show("open-connectors");
    expect(page.server("docs")?.expanded).toBeUndefined();
    page.menu.select("server:docs");
    expect(patch).toHaveBeenCalledExactlyOnceWith({ mcpServers: { docs: false } });
  });

  it("says why a server cannot be added, and what could not be read", () => {
    const onAddServer = vi.fn();
    const page = setup({
      capabilities: capabilitiesOf({
        canAdmin: false,
        adminBlockedReason: "Needs operator.admin",
        mcpServersReadState: "restricted",
        onAddServer,
      }),
    });
    page.show("open-connectors");
    expect(page.row("add-server")).toMatchObject({
      disabled: true,
      reason: "Needs operator.admin",
    });
    expect(page.text("connectors-unavailable")?.text).toBeTruthy();
    page.menu.select("add-server");
    expect(onAddServer).not.toHaveBeenCalled();
    page.capabilities.set(capabilitiesOf({ onAddServer }));
    page.show("open-connectors");
    expect(page.text("no-connectors")?.text).toBeTruthy();
    expect(page.menu.select("add-server")).toBe(true);
    expect(onAddServer).toHaveBeenCalledOnce();
  });

  it("returns to the root when the session loses its capabilities", () => {
    const page = setup({ capabilities: capabilitiesOf({ skills: SKILLS }) });
    page.show("open-skills");
    page.capabilities.set(null);
    expect(page.menu.view()).toBe("root");
    page.capabilities.set(capabilitiesOf({ skills: SKILLS }));
    expect(page.menu.view()).toBe("root");
  });
});
