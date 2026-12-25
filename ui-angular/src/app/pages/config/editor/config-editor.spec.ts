import type { JsonSchema } from "@ui/components/config-form.shared.ts";
import { warmJson5 } from "@ui/lib/json5-runtime.ts";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import type { RawEditorCommand } from "./config-editor";
import {
  mountConfigEditor as mount,
  objectSchema as object,
} from "./testing/config-editor-fixture";

const REDACTED = "[redacted - click reveal to view]";
const keysOf = (schema: JsonSchema | null | undefined) => Object.keys(schema?.properties ?? {});

beforeAll(async () => {
  await warmJson5();
});

describe("reading the configuration", () => {
  it("shows and retries a failed initial read", async () => {
    const failed = Promise.withResolvers<{ ok: false; error: string }>();
    const { editor, props, update } = mount({
      configLoaded: false,
      configRead: failed.promise,
      loading: true,
      formValue: null,
    });
    expect(editor.readiness().kind).toBe("loading");
    failed.resolve({ ok: false, error: "Configuration request failed" });
    await waitForSettled(() =>
      expect(editor.readiness()).toMatchObject({
        kind: "error",
        message: "Configuration request failed",
      }),
    );
    const failure = editor.readiness();
    if (failure.kind !== "error") {
      throw new Error("Expected a failed read");
    }
    failure.retry?.();
    expect(props.onRetryConfig).toHaveBeenCalledOnce();

    update({ configRead: Promise.withResolvers<{ ok: true; value: undefined }>().promise });
    expect(editor.readiness().kind).toBe("loading");
    update({ configLoaded: true, loading: false });
    expect(editor.readiness().kind).toBe("ready");
  });

  it("does not offer a retry when the gateway denied the read", async () => {
    const { editor } = mount({
      configLoaded: false,
      configRead: Promise.resolve({ ok: false, error: "No access", denied: true }),
    });
    await waitForSettled(() =>
      expect(editor.readiness()).toEqual({ kind: "error", message: "No access", retry: null }),
    );
  });

  it("names missing access and a missing connection, except for sections without config", () => {
    const { editor, update } = mount({ configLoaded: false, configReadAccess: "denied" });
    expect(editor.readiness()).toEqual({
      kind: "restricted",
      message: "These settings require Gateway admin access. Ask an admin for help.",
    });
    update({ configReadAccess: "pending", connected: false });
    expect(editor.readiness().kind).toBe("disconnected");
    update({ activeSection: "__appearance__" });
    expect(editor.readiness().kind).toBe("ready");
  });

  it("keeps a loaded editor, locked, during a refresh", () => {
    const { editor, update } = mount({ formValue: { gateway: {} } });
    expect(editor.form().disabled).toBe(false);
    update({ configRead: Promise.withResolvers<never>().promise, loading: true });
    expect(editor.readiness().kind).toBe("ready");
    expect(editor.form().disabled).toBe(true);
  });

  it("keeps the blocked editor when the initial read requires recovery", () => {
    const { editor } = mount({
      configLoaded: false,
      configRecoveryError: "Inspect the configuration backup before reloading.",
      configRead: Promise.resolve({ ok: false, error: "Configuration recovery required" }),
      formValue: null,
    });
    expect(editor.readiness().kind).toBe("ready");
    expect(editor.form().disabled).toBe(true);
  });
});

describe("schema", () => {
  const schema = object({
    gateway: object({ mode: { type: "string" } }),
    wizard: object({ appRecommendations: { type: "boolean" } }),
  });

  it("keeps the form and its setup, locked, while the schema refreshes", async () => {
    const refresh = Promise.withResolvers<{ ok: false; error: string }>();
    const { editor, update } = mount({ schema, formValue: { gateway: { mode: "local" } } });
    update({ schemaLoading: true, schemaRead: refresh.promise });
    expect(editor.schemaState()).toEqual({ kind: "ready", message: null, refreshing: true });
    expect(editor.form().disabled).toBe(true);
    expect(editor.setup()?.disabled).toBe(true);
    expect(editor.panel().busy).toBe(true);

    refresh.resolve({ ok: false, error: "Synthetic schema refresh unavailable" });
    update({ schemaLoading: false });
    await waitForSettled(() =>
      expect(editor.schemaState()).toEqual({
        kind: "ready",
        message: "Synthetic schema refresh unavailable",
        refreshing: false,
      }),
    );
    expect(editor.form().disabled).toBe(false);

    // The message stays while the retry runs.
    update({ schemaRead: Promise.withResolvers<never>().promise });
    expect(editor.schemaState()).toMatchObject({
      message: "Synthetic schema refresh unavailable",
      refreshing: true,
    });
  });

  it("loads, then blocks without any schema until a retry succeeds", async () => {
    const first = Promise.withResolvers<{ ok: false; error: string }>();
    const { editor, props, update } = mount({ schema: null, schemaRead: first.promise });
    expect(editor.schemaState()).toEqual({ kind: "loading" });
    first.resolve({ ok: false, error: "Schema service unavailable" });
    await waitForSettled(() =>
      expect(editor.schemaState()).toEqual({
        kind: "error",
        message: "Schema service unavailable",
        retrying: false,
      }),
    );
    editor.retrySchema();
    expect(props.onRetrySchema).toHaveBeenCalledOnce();
    const retry = Promise.withResolvers<{ ok: true; value: undefined }>();
    update({ schemaRead: retry.promise });
    expect(editor.schemaState()).toMatchObject({ kind: "error", retrying: true });
    retry.resolve({ ok: true, value: undefined });
    update({ schema });
    await waitForSettled(() =>
      expect(editor.schemaState()).toEqual({ kind: "ready", message: null, refreshing: false }),
    );
  });

  it("analyzes a schema again only when the schema or its scope changes", () => {
    const includeSections = ["gateway"];
    const { editor, update } = mount({ schema, includeSections, includeVirtualSections: false });
    const before = editor.form().schema;
    expect(keysOf(before)).toEqual(["gateway"]);
    update({ formValue: { gateway: { mode: "edited" } }, updating: true });
    expect(editor.form().schema).toBe(before);
    update({ includeSections: [] });
    expect(keysOf(editor.form().schema)).toEqual(["gateway"]);
    expect(editor.setup()).not.toBeNull();
    update({ excludeSections: ["wizard"] });
    expect(editor.setup()).toBeNull();
  });

  it("does not read schema sections that the page does not show", () => {
    const offScope: Record<string, unknown> = { type: "object" };
    Object.defineProperty(offScope, "properties", {
      get() {
        throw new Error("off-scope schema was normalized");
      },
    });
    const { editor } = mount({
      activeSection: "channels",
      includeSections: ["channels"],
      schema: object({ channels: object({ telegram: { type: "string" } }), models: offScope }),
    });
    expect(keysOf(editor.form().schema)).toEqual(["channels"]);
  });

  it("leaves settings with a view of their own out of the form", () => {
    const { editor } = mount({
      includeSections: ["ui"],
      includeVirtualSections: false,
      schema: object({
        ui: object({ prefs: object({ locale: { type: "string" }, other: { type: "string" } }) }),
      }),
    });
    expect(keysOf(editor.form().schema?.properties?.["ui"]?.properties?.["prefs"])).toEqual([
      "other",
    ]);
  });
});

describe("sections", () => {
  it("offers tabs and switches sections", () => {
    const { editor, props, scrollToTop, update } = mount({
      schema: object({ gateway: object({}), agents: object({}) }),
    });
    expect(editor.tabs().map(({ label }) => label)).toEqual([
      "Settings",
      "Agents",
      "Gateway",
      "Theme",
    ]);
    expect(editor.panel()).toMatchObject({
      role: "tabpanel",
      labelledBy: "config-sections-tab-root",
      label: null,
    });
    expect(editor.activeTab()?.label).toBe("Settings");
    editor.selectTab("gateway");
    expect(props.onSectionChange).toHaveBeenLastCalledWith("gateway");
    expect(scrollToTop).toHaveBeenCalledOnce();
    update({ activeSection: "agents" });
    expect(editor.activeTab()?.value).toBe("agents");
    editor.selectTab("root");
    expect(props.onSectionChange).toHaveBeenLastCalledWith(null);
  });

  it("can hide the root tab", () => {
    const { editor } = mount({
      activeSection: "messages",
      showRootTab: false,
      includeSections: ["channels", "messages"],
      schema: object({ channels: object({}), messages: object({}) }),
    });
    expect(editor.tabs().map(({ label }) => label)).toEqual(["Channels", "Messages"]);
  });

  it("offers the virtual Notifications section where it belongs", () => {
    const { editor, update } = mount({
      navRootLabel: "Notifications",
      includeSections: ["__notifications__"],
    });
    expect(editor.tabs().map(({ value }) => value)).toEqual(["root", "__notifications__"]);
    update({ activeSection: "__notifications__" });
    expect(editor.body()).toBe("notifications");
    update({ includeVirtualSections: false });
    expect(editor.body()).toBe("none");
  });

  it("opens the accordion group of the active section", () => {
    const { editor, update } = mount({
      settingsLayout: "accordion",
      includeVirtualSections: false,
      includeSections: ["env"],
      schema: object({ env: object({}) }),
    });
    expect(editor.tabs()).toEqual([]);
    const collapsed = editor.accordion()?.[0];
    expect(collapsed?.expanded).toBe(false);
    update({ activeSection: "env" });
    expect(editor.accordion()?.[0]).toMatchObject({ expanded: true, panelId: collapsed?.panelId });
  });

  it("lists sections that no category knows", () => {
    const { editor } = mount({
      settingsLayout: "accordion",
      schema: object({ customThing: object({}) }),
      includeVirtualSections: false,
    });
    expect(editor.accordion()?.at(-1)).toMatchObject({
      id: "other",
      sections: [{ key: "customThing", label: "CustomThing" }],
    });
  });

  it("groups channel settings without changing their paths", () => {
    const { editor, props, update } = mount({
      activeSection: "channels",
      schema: object({
        channels: {
          type: "object",
          additionalProperties: true,
          properties: {
            telegram: object({ username: { type: "string" } }),
            "custom-chat": { anyOf: [object({ room: { type: "string" } }), { type: "null" }] },
            defaults: object({ groupPolicy: { type: "string" } }),
          },
        },
      }),
      uiHints: {
        "channels.telegram": { label: "Telegram" },
        "channels.custom-chat": { label: "Custom Chat" },
      },
    });
    const shown = () => keysOf(editor.form().schema?.properties?.["channels"]);
    expect(editor.channelPicker()).toEqual({
      value: "",
      options: [
        { value: "custom-chat", label: "Custom Chat" },
        { value: "telegram", label: "Telegram" },
        { value: "", label: "Other" },
      ],
    });
    expect(shown()).toEqual(["defaults"]);
    editor.selectChannel("telegram");
    expect(props.onSubsectionChange).toHaveBeenLastCalledWith("telegram");
    update({ activeSubsection: "telegram" });
    expect(shown()).toEqual(["telegram"]);
    editor.patch(["channels", "telegram", "username"], "updated_bot");
    expect(props.onFormPatch).toHaveBeenCalledWith(
      ["channels", "telegram", "username"],
      "updated_bot",
    );
    editor.selectChannel("");
    expect(props.onSubsectionChange).toHaveBeenLastCalledWith(null);
    update({ formMode: "raw" });
    expect(editor.channelPicker()).toBeNull();
  });

  it("scrolls up when the mode changes, not at the start", () => {
    const { scrollToTop, update } = mount();
    expect(scrollToTop).not.toHaveBeenCalled();
    update({ formMode: "raw" });
    expect(scrollToTop).toHaveBeenCalledOnce();
  });
});

describe("setup", () => {
  const wizard = {
    accessMode: "full",
    appRecommendations: true,
    lastRunVersion: "2026.8.30",
    lastRunCommand: "onboard",
    securityAcknowledgedAt: "2026-08-29T12:00:00Z",
  };
  const schema = object({
    wizard: object({
      accessMode: { type: "string", enum: ["full", "guarded"] },
      appRecommendations: { type: "boolean" },
      lastRunVersion: { type: "string" },
      lastRunCommand: { type: "string" },
      securityAcknowledgedAt: { type: "string" },
    }),
  });

  it("offers consent and shows the last run, without machine state", () => {
    const { editor } = mount({ schema, formValue: { wizard } });
    const setup = editor.setup();
    expect(setup?.open).toBe(false);
    expect(setup?.fields.map(({ path, value }) => [path, value])).toEqual([
      [["wizard", "accessMode"], "full"],
      [["wizard", "appRecommendations"], true],
    ]);
    const history = setup?.history.map(({ value }) => value);
    expect(history).toContain(wizard.lastRunVersion);
    expect(history).not.toContain(wizard.securityAcknowledgedAt);
    expect(keysOf(editor.form().schema)).toEqual([]);
  });

  it("opens for a link and starts with the defaults", () => {
    const { editor } = mount({
      schema,
      activeSection: "wizard",
      forceAdvancedSection: "wizard",
    });
    expect(editor.setup()?.open).toBe(true);
    expect(editor.setup()?.fields.map((field) => field.schema["default"])).toEqual(["full", true]);
  });
});

describe("advanced settings", () => {
  it.each([
    [{}, false, true],
    [{ showAdvancedSettings: true }, true, true],
    [{ forceShowAdvanced: true }, true, false],
  ])("knows for %j whether they are shown and can be hidden", (overrides, shown, canHide) => {
    const { editor, props } = mount(overrides);
    expect(editor.form()).toMatchObject({ showAdvanced: shown, canHideAdvanced: canHide });
    editor.setAdvancedShown(!shown);
    expect(props.onAppearanceChange).toHaveBeenCalledWith({ showAdvancedSettings: !shown });
  });
});

describe("warnings", () => {
  it("dismisses the invalid-config warning for this configuration only", () => {
    const { editor, props, update } = mount({
      valid: false,
      configPath: "/test/first.json5",
      issues: [{ path: "gateway.mode", message: "Invalid mode" }],
    });
    expect(editor.validityWarning()).toBe(true);
    editor.dismissValidityWarning();
    expect(editor.validityWarning()).toBe(false);
    expect(editor.issues()).toHaveLength(1);
    expect(props.onSave).not.toHaveBeenCalled();
    update({ configPath: "/test/second.json5" });
    expect(editor.validityWarning()).toBe(true);
  });

  it("names populated settings that the form cannot edit", () => {
    const opaque = { anyOf: [{ type: "string" }, {}] };
    const { editor, props, update } = mount({
      schema: object({ gateway: object({ opaque }), agents: object({ opaque }) }),
      formValue: { gateway: {}, agents: { opaque: "off-scope" } },
      activeSection: "gateway",
    });
    const formTitle = () => editor.modeOptions()?.[0]?.title;
    expect(editor.unsupported()).toBeNull();
    expect(formTitle()).toBe("");
    update({ formValue: { gateway: { opaque: "custom" }, agents: { opaque: "off-scope" } } });
    expect(editor.unsupported()?.paths).toEqual(["gateway.opaque"]);
    expect(formTitle()).toBe("Some fields need Raw mode");
    editor.openRaw()?.();
    expect(props.onFormModeChange).toHaveBeenCalledWith("raw");
  });
});

describe("raw editor", () => {
  const draft = {
    formMode: "raw",
    raw: '{"gateway":{"mode":"local"}}',
    originalRaw: "{}",
  } as const;

  it("reports the owner's state while it saves, until the save settles", async () => {
    const completion = Promise.withResolvers<boolean>();
    const onSave = vi.fn(() => completion.promise);
    const { editor, update } = mount({ ...draft, onSave });
    expect(editor.raw()).toMatchObject({ canSave: true, canDiscard: true, saving: false });
    const run = editor.run("save");
    update({ valid: false });
    expect(editor.validityWarning()).toBe(true);
    expect(editor.raw()).toMatchObject({ canSave: false, editable: false, saving: true });
    await editor.run("save");
    expect(onSave).toHaveBeenCalledOnce();
    completion.resolve(true);
    await run;
    expect(editor.raw()).toMatchObject({ canSave: true, editable: true, saving: false });
  });

  it.each(["open", "discard"] satisfies RawEditorCommand[])(
    "locks the raw editor during %s without showing Saving",
    async (name) => {
      const completion = Promise.withResolvers<undefined>();
      const command = vi.fn(() => completion.promise);
      const { editor } = mount({ ...draft, onOpenFile: command, onRawDiscard: command });
      const run = editor.run(name);
      expect(editor.raw()).toMatchObject({
        saving: false,
        canSave: false,
        canDiscard: false,
        editable: false,
        open: { enabled: false },
      });
      completion.resolve(undefined);
      await run;
      expect(editor.raw()).toMatchObject({ canSave: true, open: { enabled: true } });
    },
  );

  it("passes on a failed command, but not after the page moved on", async () => {
    const failing = () => Promise.reject(new Error("Synthetic open failed"));
    await expect(mount({ ...draft, onOpenFile: failing }).editor.run("open")).rejects.toThrow(
      "Synthetic open failed",
    );

    const completion = Promise.withResolvers<boolean>();
    const lifetime = Promise.withResolvers<void>();
    const { editor } = mount({
      ...draft,
      onSave: () => completion.promise,
      presentationRetired: () => lifetime.promise,
    });
    const run = editor.run("save");
    expect(editor.raw().saving).toBe(true);
    lifetime.resolve();
    await run;
    expect(editor.raw().saving).toBe(false);
    completion.reject(new Error("Synthetic late failure"));
    await completion.promise.catch(() => undefined);
  });

  it("stays in the raw editor while an unsaved raw draft is authoritative", () => {
    const { editor, update } = mount({ ...draft, formMode: "form", rawDraftPending: true });
    expect(editor.formMode()).toBe("raw");
    expect(editor.modeOptions()?.[0]).toMatchObject({ value: "form", disabled: true });
    update({ rawAvailable: false, rawDraftPending: false });
    expect(editor.formMode()).toBe("form");
    expect(editor.modeOptions()?.[1]).toMatchObject({
      disabled: true,
      title: "Raw mode unavailable for this snapshot",
    });
  });

  it.each([
    ["clean", { raw: "{}" }, { canSave: false, canDiscard: false, editable: true }],
    ["saving", { saving: true }, { canSave: false, saving: true, editable: false }],
    ["disconnected", { connected: false }, { canSave: false, canDiscard: true }],
    ["read-only", { mutationAllowed: false }, { canSave: false, editable: false }],
    ["without file access", { openFileAllowed: false }, { open: null }],
  ])("knows what is possible while %s", (_name, overrides, expected) => {
    expect(mount({ ...draft, ...overrides }).editor.raw()).toMatchObject(expected);
  });

  it.each([
    ["supersecret", "1 secret visible"],
    ["__OPENCLAW_REDACTED__", "1 secret redacted"],
  ])("hides raw text with %s until it is revealed", (secret, label) => {
    const raw = JSON.stringify({ openai: { apiKey: secret } }, null, 2);
    const { editor, props } = mount({
      formMode: "raw",
      raw,
      originalRaw: raw,
      formValue: { openai: { apiKey: secret } },
    });
    expect(editor.raw()).toMatchObject({
      visibleText: null,
      secrets: {
        count: 1,
        revealed: false,
        label: "1 secret redacted",
        notice: "1 sensitive value hidden. Use the reveal button above to edit the raw config.",
      },
    });
    editor.setRaw("{}");
    expect(props.onRawChange).not.toHaveBeenCalled();

    editor.toggleRawReveal();
    expect(editor.raw()).toMatchObject({
      visibleText: raw,
      secrets: { revealed: true, label, notice: null },
    });
    editor.setRaw("{}");
    expect(props.onRawChange).toHaveBeenCalledExactlyOnceWith("{}");
  });

  it("opens pending changes without a raw edit and closes them with the last change", () => {
    const { editor, props, update } = mount({
      formMode: "raw",
      raw: '{ gateway: { mode: "remote" } }',
      originalRaw: '{ gateway: { mode: "local" } }',
    });
    expect(editor.raw().diff).toEqual({ open: false, rows: [] });
    editor.setDiffOpen(true);
    expect(props.onViewStateChange).toHaveBeenCalledOnce();
    expect(props.onRawChange).not.toHaveBeenCalled();
    expect(editor.raw().diff).toEqual({
      open: true,
      rows: [{ path: "gateway.mode", from: '"local"', to: '"remote"' }],
    });
    update({ raw: props.originalRaw });
    expect(editor.raw().diff).toBeNull();
    update({ raw: "{}" });
    expect(editor.raw().diff?.open).toBe(false);
  });

  it("redacts pending changes, and masks again for another configuration", () => {
    const secrets = (name: string) => ({
      raw: `{ token: "TOKEN_${name}_AFTER" }`,
      originalRaw: `{ token: "TOKEN_${name}_BEFORE" }`,
      formValue: { token: `TOKEN_${name}_AFTER` },
    });
    const { editor, update } = mount({
      formMode: "raw",
      configPath: "/tmp/openclaw-a.json5",
      uiHints: { token: { sensitive: true } },
      ...secrets("A"),
    });
    const rows = () => editor.raw().diff?.rows;
    editor.setDiffOpen(true);
    expect(rows()).toEqual([{ path: "token", from: REDACTED, to: REDACTED }]);
    editor.toggleRawReveal();
    expect(rows()).toEqual([{ path: "token", from: '"TOKEN_A_BEFORE"', to: '"TOKEN_A_AFTER"' }]);

    update({ configPath: "/tmp/openclaw-b.json5", ...secrets("B") });
    expect(editor.raw().visibleText).toBeNull();
    expect(editor.raw().diff).toEqual({ open: false, rows: [] });
    editor.setDiffOpen(true);
    expect(rows()).toEqual([{ path: "token", from: REDACTED, to: REDACTED }]);
  });
});

describe("secrets in the form", () => {
  it("reveals environment variables and single fields for this configuration only", () => {
    const { editor, update } = mount({
      activeSection: "env",
      configPath: "/tmp/a.json5",
      schema: object({ env: object({}) }),
    });
    const path = ["gateway", "auth", "token"];
    expect(editor.envReveal()?.revealed).toBe(false);
    editor.toggleEnvReveal();
    editor.toggleSensitivePath(path);
    flush();
    expect(editor.form().revealSensitive).toBe(true);
    expect(editor.isSensitivePathRevealed(path)).toBe(true);
    update({ configPath: "/tmp/b.json5" });
    expect(editor.form().revealSensitive).toBe(false);
    expect(editor.isSensitivePathRevealed(path)).toBe(false);
    update({ activeSection: "gateway" });
    expect(editor.envReveal()).toBeNull();
  });

  it("does not edit while the form is locked", () => {
    const { editor, props, update } = mount({ formValue: { gateway: {} } });
    update({ saving: true });
    editor.patch(["gateway", "port"], 1);
    editor.remove(["gateway", "port"]);
    expect(props.onFormPatch).not.toHaveBeenCalled();
    expect(props.onFormRemove).not.toHaveBeenCalled();
  });
});
