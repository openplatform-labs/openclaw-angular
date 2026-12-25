import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
  signal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ModelAuthStatusResult } from "@ui/api/types.ts";
import type { ModelProviderCard } from "@ui/pages/model-providers/data.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createKeyDialog } from "./key-replacement";
import {
  createProviderRow,
  unconnectedSummary,
  type ProviderRow,
  type ProviderRowProps,
} from "./provider-row";
import { providerCard } from "./testing/provider-fixtures";

type Profile = ModelProviderCard["profiles"][number];

const savedKey = (profileId: string, overrides: Partial<Profile> = {}): Profile => ({
  profileId,
  type: "api_key",
  status: "static",
  ...overrides,
});

function authStatus(
  profiles: Profile[],
  overrides: Partial<ModelAuthStatusResult["providers"][number]> = {},
): ModelAuthStatusResult {
  return {
    ts: 1,
    providers: [
      { provider: "openai", displayName: "OpenAI", status: "static", profiles, ...overrides },
    ],
  };
}

function inContext<T>(create: () => T): T {
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  onTestFinished(() => injector.destroy());
  return runInInjectionContext(injector, create);
}

function mount(
  card: ModelProviderCard,
  overrides: Partial<ProviderRowProps> = {},
  options: { canConnect?: boolean } = {},
) {
  const calls = {
    onCloseKeyEditor: vi.fn<ProviderRowProps["onCloseKeyEditor"]>(),
    onConnect: vi.fn<ProviderRowProps["onConnect"]>(),
    onOpenKeyEditor: vi.fn<ProviderRowProps["onOpenKeyEditor"]>(),
    onProbe: vi.fn<ProviderRowProps["onProbe"]>(),
    onRequestLogout: vi.fn<ProviderRowProps["onRequestLogout"]>(),
    onSaveKey: vi.fn<ProviderRowProps["onSaveKey"]>(),
  };
  const state = signal<{ card: ModelProviderCard; revealOrder: boolean; props: ProviderRowProps }>({
    card,
    revealOrder: false,
    props: {
      accountUsage: null,
      authStatus: null,
      busy: {},
      canMutate: true,
      canViewProfiles: true,
      configBusy: false,
      configuredModels: [],
      defaultModels: { primary: "", fallbacks: [], utilityModel: null },
      keyDraft: "",
      keyEditorProvider: null,
      loginBusy: false,
      messages: {},
      mutationBlockedReason: null,
      probeAvailable: true,
      probeResults: {},
      providerQuery: "",
      ...calls,
      ...overrides,
    },
  });
  const row = inContext(() =>
    createProviderRow({
      card: () => state().card,
      props: () => state().props,
      canConnect: () => options.canConnect ?? true,
      revealOrder: () => state().revealOrder,
    }),
  );
  TestBed.tick();
  return {
    ...calls,
    row,
    set(patch: Partial<ProviderRowProps>) {
      state.update((current) => ({ ...current, props: { ...current.props, ...patch } }));
      TestBed.tick();
    },
    reveal(revealOrder: boolean) {
      state.update((current) => ({ ...current, revealOrder }));
      TestBed.tick();
    },
  };
}

function actionNames(row: ProviderRow) {
  return [
    ...row.removals().map(({ name, disabled }) => ({ name, disabled })),
    ...[row.probeAction(), row.connectAction(), row.keyAction()].flatMap((action) =>
      action ? [{ name: action.name, disabled: action.disabled }] : [],
    ),
  ];
}

const configured = providerCard({
  displayName: "openai",
  configKey: "openai",
  configKeys: ["openai"],
  apiKey: { source: "config" },
  configApiKeys: [{ key: "openai", reference: false }],
});

describe("actions", () => {
  it("names each action with the provider and blocks changes without access", () => {
    const { row, set } = mount(configured);
    const names = (disabled: boolean) =>
      [
        "Remove provider: OpenAI",
        "Remove saved access: OpenAI",
        "Test access: OpenAI",
        "Add account: OpenAI",
        "Replace API key: OpenAI",
      ].map((name) => ({ name, disabled }));
    expect(actionNames(row)).toEqual(names(false));
    set({ canMutate: false, mutationBlockedReason: "Read only" });
    expect(actionNames(row)).toEqual(names(true));
    expect(row.removals()[0]?.title).toBe("Read only");
  });

  it("does nothing for a blocked action", () => {
    const page = mount(configured, { canMutate: false });
    page.row.openKeyEditor();
    page.row.remove("openai");
    page.row.remove(null);
    page.row.runProbe();
    page.row.connect();
    for (const call of [page.onOpenKeyEditor, page.onRequestLogout, page.onProbe, page.onConnect]) {
      expect(call).not.toHaveBeenCalled();
    }
  });

  it("tests every owner of a credential, and only when the gateway can", () => {
    const page = mount(
      providerCard({
        credentialProviderIds: ["openai", "openai-codex"],
        apiKey: { source: "env" },
      }),
    );
    page.row.runProbe();
    expect(page.onProbe).toHaveBeenCalledExactlyOnceWith("openai", "OpenAI", [
      "openai",
      "openai-codex",
    ]);
    page.set({ probeAvailable: false });
    page.row.runProbe();
    expect(page.onProbe).toHaveBeenCalledOnce();
  });

  it("puts Replace beside a key only when it is the only one", () => {
    const place = (card: Partial<ModelProviderCard>) =>
      mount(providerCard(card)).row.keyAction()?.inRow;
    expect(place({ profiles: [savedKey("a")] })).toBe(true);
    expect(place({ profiles: [savedKey("a"), savedKey("b")] })).toBe(false);
    expect(place({ apiKey: { source: "config" }, profiles: [savedKey("a")] })).toBe(false);
    expect(mount(providerCard({ apiKeySupported: false })).row.keyAction()).toBeNull();
  });
});

describe("removal", () => {
  it("removes every saved account and the config key in one request", () => {
    const page = mount(
      providerCard({
        configKey: "OpenAI",
        apiKey: { source: "config" },
        configApiKeys: [{ key: "OpenAI", reference: false }],
        logoutTargets: [{ provider: "openai-codex", profileIds: ["openai-codex:work"] }],
      }),
      {
        configuredModels: [
          { id: "gpt-main", provider: "openai", name: "GPT Main", selectionRef: "main" },
        ],
        defaultModels: {
          primary: "main",
          fallbacks: ["anthropic/claude", "openai/gpt-backup"],
          utilityModel: null,
        },
      },
    );
    page.row.remove(null);
    expect(page.onRequestLogout).toHaveBeenCalledExactlyOnceWith({
      cardId: "openai",
      label: "OpenAI",
      configKey: "OpenAI",
      defaultModels: "GPT Main, openai/gpt-backup",
      removeTargets: [
        { provider: "openai-codex" },
        { provider: "OpenAI", credentialType: "api_key" },
      ],
    });
  });

  it("says what stays and never offers to remove a secret reference", () => {
    const page = mount(
      providerCard({
        apiKey: { source: "env", envVar: "OPENAI_API_KEY" },
        configApiKeys: [{ key: "openai", reference: true }],
        profiles: [
          savedKey("own", { logoutSupported: true }),
          savedKey("cli", { source: "external" }),
        ],
      }),
    );
    page.row.remove(null);
    const pending = page.onRequestLogout.mock.calls[0]?.[0];
    expect(pending).toMatchObject({ removeTargets: [{ provider: "openai" }] });
    expect(pending).not.toHaveProperty("configKey");
    expect(pending && "keptSource" in pending ? pending.keptSource : "").toMatch(
      /OPENAI_API_KEY.*; .*openai.*; ./u,
    );
  });
});

describe("open row", () => {
  it("opens for a rejected credential until someone closes it", () => {
    const { row, set } = mount(providerCard({ catalogStatus: "auth-rejected" }));
    expect(row.open()).toBe(true);
    row.toggle();
    set({ busy: { "probe:openai": true } });
    expect(row.open()).toBe(false);
  });

  it("opens for the account order once and can be closed while the address stays", () => {
    const { row, reveal, set } = mount(providerCard());
    expect(row.open()).toBe(false);
    reveal(true);
    expect(row.open()).toBe(true);
    row.toggle();
    set({ busy: {} });
    reveal(true);
    expect(row.open()).toBe(false);
  });

  it("shows a rejected key once, beside the form", () => {
    const { row, set } = mount(configured, {
      keyEditorProvider: "openai",
      messages: {
        openai: { kind: "success", text: "Saved" },
        "key:openai": { kind: "error", text: "Rejected" },
      },
      probeResults: { openai: { provider: "openai", status: "auth", results: [] } },
    });
    expect(row.message()?.text).toBe("Rejected");
    expect(row.keyRejected()).toBe(true);
    expect(row.probe()).toBeNull();
    expect(row.status()).toBeNull();
    set({ keyEditorProvider: null });
    expect(row.keyRejected()).toBe(false);
    expect(row.probe()).not.toBeNull();
  });
});

describe("credentials", () => {
  it("does not name accounts to someone who may not see them", () => {
    const card = providerCard({
      profiles: [
        { profileId: "a", type: "oauth", status: "ok", email: "a@example.test" },
        savedKey("b"),
      ],
    });
    expect(mount(card).row.hiddenCredentials()).toBeUndefined();
    const { row } = mount(card, { canViewProfiles: false });
    expect(row.showProfiles()).toBe(false);
    expect(row.hiddenCredentials()).not.toContain("example.test");
    expect(row.hiddenCredentials()?.split(" · ")).toHaveLength(2);
  });

  it("describes a provider that is only in the catalog", () => {
    expect(unconnectedSummary(providerCard({ modelCount: 0 }))).toEqual({ status: null });
    expect(unconnectedSummary(providerCard({ modelCount: 3 })).text).toContain("3");
  });
});

describe("key form", () => {
  const card = providerCard({ profiles: [savedKey("openai:a"), savedKey("openai:b")] });
  const editing = {
    keyEditorProvider: "openai",
    keyDraft: "test-key",
    authStatus: authStatus([savedKey("openai:a"), savedKey("openai:b")]),
  };

  it("waits for a choice between two keys and forgets it when the form closes", () => {
    const { row, onSaveKey, set } = mount(card, editing);
    expect(row.keyEditor.replacement.options()?.map(({ value }) => value)).toEqual([
      "",
      "openai:a",
      "openai:b",
    ]);
    row.keyEditor.save();
    expect(onSaveKey).not.toHaveBeenCalled();
    row.keyEditor.replacement.choose("openai:b");
    row.keyEditor.save();
    expect(onSaveKey).toHaveBeenCalledExactlyOnceWith("openai", "openai", "openai:b");
    set({ keyEditorProvider: null });
    set({ keyEditorProvider: "openai" });
    expect(row.keyEditor.canSave()).toBe(false);
  });

  it("asks again when the chosen key disappears", () => {
    const { row, set } = mount(card, editing);
    row.keyEditor.replacement.choose("openai:b");
    expect(row.keyEditor.canSave()).toBe(true);
    set({ authStatus: authStatus([savedKey("openai:a")]) });
    expect(row.keyEditor.replacement.needsChoice()).toBe(true);
    expect(row.keyEditor.canSave()).toBe(false);
  });

  it("writes to the config key under its own name", () => {
    const { row, onSaveKey } = mount(providerCard({ ...configured, configKey: "OpenAI" }), {
      ...editing,
      authStatus: authStatus([], { apiKey: { source: "config" } }),
    });
    row.keyEditor.save();
    expect(onSaveKey).toHaveBeenCalledExactlyOnceWith("openai", "OpenAI", undefined);
  });

  it.each<[string, Partial<ProviderRowProps>, Partial<ModelProviderCard>]>([
    ["access is lost", { canMutate: false }, {}],
    ["the config is being saved", { configBusy: true }, {}],
    ["the key is being saved", { busy: { "key:openai": true } }, {}],
    ["the provider signs in another way", {}, { configAuthMode: "oauth" }],
    ["the draft is blank", { keyDraft: "  " }, {}],
  ])("does not save when %s", (_, props, changes) => {
    const { row, onSaveKey } = mount(providerCard({ ...configured, ...changes }), {
      ...editing,
      authStatus: null,
      ...props,
    });
    row.keyEditor.save();
    expect(onSaveKey).not.toHaveBeenCalled();
  });
});

describe("key dialog", () => {
  function dialog(overrides: Partial<ReturnType<Parameters<typeof createKeyDialog>[0]>> = {}) {
    const onAddProvider = vi.fn<ProviderDialogProps["onAddProvider"]>();
    const onAddProviderToggle = vi.fn<ProviderDialogProps["onAddProviderToggle"]>();
    const state = signal<ProviderDialogProps>({
      addProviderId: "openai",
      addProviderKey: " test-key ",
      addProviderOpen: true,
      addProviderProfileId: undefined,
      addStartChat: null,
      authStatus: null,
      busy: {},
      canMutate: true,
      canViewProfiles: true,
      configBusy: false,
      credentialAgentLabel: "Writer",
      modelRequired: true,
      onAddProvider,
      onAddProviderToggle,
      ...overrides,
    });
    return {
      dialog: inContext(() => createKeyDialog(state)),
      onAddProvider,
      onAddProviderToggle,
      state,
    };
  }
  type ProviderDialogProps = ReturnType<Parameters<typeof createKeyDialog>[0]>;

  it("says who will use the key", () => {
    const describe = (sharedApiKeyProviders?: ModelAuthStatusResult["sharedApiKeyProviders"]) =>
      dialog({
        authStatus: { ...authStatus([]), ...(sharedApiKeyProviders && { sharedApiKeyProviders }) },
      }).dialog.description();
    const [all, listed, none, unknown] = [
      describe("all"),
      describe(["openai"]),
      describe([]),
      describe(),
    ];
    expect(all).toBe(listed);
    expect(none).not.toBe(all);
    expect(none).toContain("Writer");
    expect(new Set([all, none, unknown]).size).toBe(3);
  });

  it("replaces the account it was opened for and refuses when that account is gone", () => {
    const page = dialog({
      addProviderProfileId: "openai:a",
      authStatus: authStatus([savedKey("openai:a"), savedKey("openai:b")]),
    });
    expect(page.dialog.replacement.options()).toBeNull();
    page.dialog.save();
    expect(page.onAddProvider).toHaveBeenCalledExactlyOnceWith(true, "openai:a");
    page.state.update((state) => ({ ...state, authStatus: authStatus([savedKey("openai:b")]) }));
    page.dialog.save();
    expect(page.onAddProvider).toHaveBeenCalledOnce();
  });

  it("stays open while saving and saves nothing once the key is accepted", () => {
    const page = dialog({ busy: { add: true } });
    page.dialog.close();
    page.dialog.save();
    page.state.update((state) => ({
      ...state,
      busy: {},
      addStartChat: { provider: "openai", id: "gpt", name: "GPT" },
    }));
    page.dialog.save();
    expect(page.onAddProvider).not.toHaveBeenCalled();
    expect(page.onAddProviderToggle).not.toHaveBeenCalled();
    page.dialog.close();
    expect(page.onAddProviderToggle).toHaveBeenCalledOnce();
  });
});
