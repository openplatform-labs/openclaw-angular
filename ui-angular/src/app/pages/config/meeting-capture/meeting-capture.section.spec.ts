import type { TranscriptsStatusResult } from "@openclaw/gateway-protocol";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { RuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import { meetingStatus } from "@ui/test-helpers/transcripts.test-support.ts";
import { delegateCarbonFocus } from "../../../shared/model/testing/carbon-fields";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import { isBusy, renderLiveSection, use, waitForText } from "../security/testing/live-config";
import {
  buttonNamed,
  choose,
  controlText,
  descriptionOf,
  found,
  optionsOf,
  press,
  rowTitled,
  switchIn,
  textOf,
} from "../security/testing/settings-rows";
import { MeetingCaptureSection } from "./meeting-capture.section";

type Provider = TranscriptsStatusResult["providers"][number];

const requiredProviders: Provider[] = meetingStatus.providers.map((provider) => ({
  ...provider,
  autoStart: {
    accountId: "required",
    guildId: "required",
    channelId: "required",
    meetingUrl: "required",
  },
}));
const sourceProvider = (providerId: string, overrides: Partial<Provider> = {}): Provider => ({
  providerId,
  name: providerId,
  availability: "enabled",
  ...overrides,
});
const healthError = "Couldn’t read capture health from the Gateway.";
const noSetup = "Auto-start setup isn’t available";

async function mount(
  options: {
    source?: Record<string, unknown>;
    failStatus?: boolean;
    providers?: Provider[];
    startDiagnostic?: TranscriptsStatusResult["configuredSources"][number]["startDiagnostic"];
  } = {},
) {
  const original = options.source ?? {
    providerId: "test-voice",
    accountId: "team",
    guildId: "guild",
    channelId: "room",
    meetingUrl: "https://example.test/meeting",
    title: "Original title",
    sessionId: "custom-session",
  };
  const config = {
    transcripts: { enabled: true, autoStart: [original] },
    messages: { ackReaction: "ok" },
  };
  const respond = async (method: string, params?: { raw?: string; baseHash?: string }) => {
    if (method === "transcripts.status") {
      if (options.failStatus) throw new Error("Archive unavailable");
      const status: TranscriptsStatusResult = {
        ...meetingStatus,
        providers: options.providers ?? meetingStatus.providers,
        configuredSources: meetingStatus.configuredSources.map((source) => ({
          ...source,
          startDiagnostic: options.startDiagnostic,
        })),
      };
      return status;
    }
    if (method === "config.get") {
      return {
        config,
        hash: "one",
        appliedConfigHash: "one",
        valid: true,
        issues: [],
        raw: JSON.stringify(config),
      };
    }
    if (method === "config.set") return { config: JSON.parse(params!.raw!), hash: "two" };
    return {};
  };
  const request = vi.fn(respond);
  const mounted = await renderLiveSection(
    MeetingCaptureSection,
    { request } as unknown as GatewayBrowserClient,
    { pageId: "communications", address: "?section=transcripts" },
  );
  const page = mounted.element;
  await waitForText(page, options.failStatus ? healthError : "Not active");
  return { ...mounted, page, request, respond, original };
}

type Mounted = Awaited<ReturnType<typeof mount>>;

const inputControl = (page: Element, name: string) =>
  found(page.querySelector<HTMLInputElement>(`form input[name="${name}"]`), name);
const hasInput = (page: Element, name: string) =>
  page.querySelector(`form input[name="${name}"]`) !== null;
const providerRow = (page: Element) =>
  found(page.querySelector('[id="communications.meetingSourceProvider"]'), "provider");
const providerIds = (page: Element) => optionsOf(providerRow(page)).map(({ value }) => value);
const providerId = (page: Element) =>
  optionsOf(providerRow(page)).find(({ selected }) => selected)?.value;
const providerFocused = (page: Element) =>
  page.contains(document.activeElement) &&
  document.activeElement === providerRow(page).querySelector("cds-select");
const anyRequired = (page: Element) =>
  [...page.querySelectorAll<HTMLInputElement>("form input")].some((item) => item.required);
const formError = (page: Element) => textOf(page.querySelector('form [role="alert"]'));

function submit(page: Element) {
  found(page.querySelector("form"), "form").dispatchEvent(
    new Event("submit", { bubbles: true, cancelable: true }),
  );
  flush();
}

function type(page: Element, name: string, value: string) {
  const control = inputControl(page, name);
  control.value = value;
  control.dispatchEvent(new Event("input", { bubbles: true }));
  flush();
}

async function expectSaved(
  runtimeConfig: RuntimeConfigCapability,
  request: Mounted["request"],
  sources: Record<string, unknown>[],
) {
  await runtimeConfig.save();
  const write = request.mock.calls.find(([method]) => method === "config.set")?.[1];
  expect(write?.baseHash).toBe("one");
  expect(JSON.parse(write!.raw!).transcripts.autoStart).toEqual(sources);
}

function expectSources(runtimeConfig: RuntimeConfigCapability, sources: unknown[]) {
  expect(runtimeConfig.state.configForm?.["transcripts"]).toEqual({
    enabled: true,
    autoStart: sources,
  });
}

/** The answer of the next status read, and the button that asked for it. */
function beginRefresh(page: Element, request: Mounted["request"]) {
  const pending = createDeferred<TranscriptsStatusResult>();
  request.mockImplementationOnce(() => pending.promise);
  const refresh = use(page, "Refresh");
  expect(isBusy(refresh)).toBe(true);
  return { pending, refresh };
}

beforeAll(() => {
  delegateCarbonFocus();
  HTMLElement.prototype.scrollIntoView = () => undefined;
});

describe("MeetingCaptureSection", () => {
  it("opens the transcript library and switches storage", async () => {
    const { page, navigate, runtimeConfig } = await mount();
    press(found(page.querySelector<HTMLElement>('[id="communications.transcriptLibrary"]'), "row"));
    expect(navigate).toHaveBeenCalledWith("meetings");
    const toggle = switchIn(found(page.querySelector('[id="transcripts.enabled"]'), "row"));
    expect(toggle.toggled).toBe(true);
    toggle.dispatchEvent(new CustomEvent("cds-toggle-changed", { detail: { toggled: false } }));
    expect(runtimeConfig.state.configForm).toMatchObject({ transcripts: { enabled: false } });
  });

  it("retains source controls and health rows through a refresh", async () => {
    const { page, request } = await mount();
    const sourceEdit = buttonNamed(page, "Edit source 1");
    const healthRow = rowTitled(
      found(
        [...page.querySelectorAll(".settings-section")].find(
          (section) => textOf(section.querySelector("h2")) === "Applied source state",
        ),
        "health",
      ),
      "Design review",
    );
    expect(controlText(healthRow)).toBe("Not active");
    const { pending } = beginRefresh(page, request);
    expect(healthRow.isConnected).toBe(true);
    expect(buttonNamed(page, "Edit source 1")).toBe(sourceEdit);

    const updated = structuredClone<TranscriptsStatusResult>(meetingStatus);
    updated.configuredSources[0]!.state = "armed";
    pending.resolve(updated);
    await waitForSettled(() => expect(controlText(healthRow)).toBe("Armed"));
    expect(healthRow.isConnected).toBe(true);
    expect(buttonNamed(page, "Edit source 1")).toBe(sourceEdit);
  });

  it.each([false, true])(
    "shows unknown health after disconnect (failed=%s)",
    async (failStatus) => {
      const { page, client, publish } = await mount({ failStatus });
      publish(false, client, null);
      await waitForSettled(() => {
        expect(page.textContent).not.toContain("Archive unavailable");
        expect(page.textContent).not.toContain("No saved transcript was reported.");
        expect(controlText(rowTitled(page, "Observed capture setting"))).toBe("Unknown");
      });
    },
  );

  it.each([
    ["pending", "guildId", "", false, false],
    ["missing provider", "accountId", "", false, false],
    ["empty setup", "guildId", "   ", false, false],
    ["pending", "channelId", "", true, false],
    ["error", "accountId", "   ", false, true],
  ] as const)(
    "retains %s validation for %s through a health refresh",
    async (health, field, value, openDuringRefresh, reselect) => {
      const { page, runtimeConfig, request } = await mount({ providers: requiredProviders });
      const open = () => {
        use(page, "Edit source 1");
        type(page, "title", "Not yet submitted");
      };
      if (!openDuringRefresh) open();
      const { pending, refresh } = beginRefresh(page, request);
      if (openDuringRefresh) open();
      const control = inputControl(page, field);
      try {
        if (health === "error") {
          pending.reject(new Error("Archive unavailable"));
        } else if (health !== "pending") {
          pending.resolve({
            ...meetingStatus,
            providers:
              health === "missing provider"
                ? []
                : meetingStatus.providers.map((provider) => ({ ...provider, autoStart: {} })),
          });
        }
        if (health !== "pending") {
          await waitForSettled(() => expect(isBusy(refresh)).toBe(false));
        }
        expect(inputControl(page, "title").value).toBe("Not yet submitted");
        if (reselect) choose(providerRow(page), "test-voice");
        type(page, field, value);
        press(buttonNamed(page, "Save source"));
        expect(runtimeConfig.state.configFormDirty).toBe(false);
        expect(inputControl(page, field)).toBe(control);
        expect(control.required).toBe(true);
      } finally {
        pending.resolve(meetingStatus);
      }
    },
  );

  it.each(["client", "epoch"])(
    "does not take the needed fields from another %s's health",
    async (change) => {
      const { page, runtimeConfig, request, respond, publish, original } = await mount({
        providers: requiredProviders,
      });
      const { pending: previous, refresh } = beginRefresh(page, request);
      const current = createDeferred<TranscriptsStatusResult>();
      const currentRequest = vi.fn(
        (method: string, params?: { raw?: string; baseHash?: string }) =>
          method === "transcripts.status" ? current.promise : respond(method, params),
      );
      if (change === "client") {
        publish(true, { request: currentRequest } as unknown as GatewayBrowserClient);
      } else {
        request.mockImplementation(currentRequest as typeof respond);
        publish(true);
      }
      await waitForSettled(() => {
        expect(currentRequest.mock.calls.map(([method]) => method)).toContain("transcripts.status");
        expect(buttonNamed(page, "Edit source 1")).toHaveProperty("disabled", false);
      });
      try {
        use(page, "Edit source 1");
        expect(anyRequired(page)).toBe(false);
        type(page, "title", "Keep this draft");
        current.resolve({ ...meetingStatus, providers: [] });
        await waitForSettled(() => expect(isBusy(refresh)).toBe(false));
        previous.resolve({ ...meetingStatus, providers: requiredProviders });
        await previous.promise;
        flush();
        expect(anyRequired(page)).toBe(false);
        expect(inputControl(page, "title").value).toBe("Keep this draft");
        press(buttonNamed(page, "Save source"));
        await expectSaved(runtimeConfig, currentRequest as unknown as Mounted["request"], [
          { ...original, title: "Keep this draft" },
        ]);
      } finally {
        current.resolve({ ...meetingStatus, providers: [] });
        previous.resolve(meetingStatus);
      }
    },
  );

  it("retains needed fields that it learns about while a source is open", async () => {
    const { page, runtimeConfig, request, original } = await mount({
      source: { providerId: "test-voice", title: "Original", providerOptions: { keep: true } },
      providers: [],
    });
    use(page, "Edit source 1");
    expect(hasInput(page, "guildId")).toBe(false);
    type(page, "title", "Unsaved title");
    request.mockResolvedValueOnce({ ...meetingStatus, providers: requiredProviders });
    use(page, "Refresh");
    await waitForSettled(() => expect(inputControl(page, "guildId").required).toBe(true));
    request.mockRejectedValueOnce(new Error("Archive unavailable"));
    use(page, "Refresh");
    await waitForText(page, healthError);
    const locators = {
      accountId: "team",
      guildId: "guild",
      channelId: "room",
      meetingUrl: "https://example.test/new",
    };
    for (const [field, value] of Object.entries(locators)) type(page, field, value);
    type(page, "channelId", "   ");
    expect(page.querySelector("form")!.checkValidity()).toBe(true);
    use(page, "Edit source 1");
    press(buttonNamed(page, "Save source"));
    expect(formError(page) + textOf(page.querySelector("form"))!).toContain(
      "Enter a value for Channel ID. Spaces alone don’t count.",
    );
    expect(inputControl(page, "title").value).toBe("Unsaved title");
    type(page, "channelId", locators.channelId);
    press(buttonNamed(page, "Save source"));
    await expectSaved(runtimeConfig, request, [
      { ...original, ...locators, title: "Unsaved title" },
    ]);
    flush();
    use(page, "Edit source 1");
    expect(anyRequired(page)).toBe(false);
  });

  it.each(["pending", "error"])(
    "keeps what the saved provider needs through other providers while health is %s",
    async (health) => {
      const { page, runtimeConfig, request, original } = await mount({
        providers: [...requiredProviders, sourceProvider("other", { autoStart: {} })],
      });
      use(page, "Edit source 1");
      choose(providerRow(page), "other");
      expect(anyRequired(page)).toBe(false);
      const { pending } = beginRefresh(page, request);
      try {
        if (health === "error") {
          pending.reject(new Error("Archive unavailable"));
          await waitForText(page, healthError);
        }
        submit(page);
        expectSources(runtimeConfig, [original]);
        choose(providerRow(page), "test-voice");
        type(page, "guildId", "   ");
        press(buttonNamed(page, "Save source"));
        expect(inputControl(page, "guildId").required).toBe(true);
        expect(runtimeConfig.state.configFormDirty).toBe(false);
      } finally {
        pending.resolve(meetingStatus);
      }
    },
  );

  it("explains a session ID conflict without changing the draft", async () => {
    const { page, runtimeConfig, original } = await mount({ startDiagnostic: "id-conflict" });
    expect(page.textContent).toContain("This session ID conflicts with an existing capture");
    use(page, "Edit source 1");
    expect(inputControl(page, "sessionId").value).toBe(original["sessionId"]);
    expect(runtimeConfig.state.configFormDirty).toBe(false);
  });

  it("locks the ignored custom ID of an occupancy source and keeps it", async () => {
    const source = {
      providerId: "test-voice",
      title: "Occupied room",
      guildId: "guild",
      channelId: "room",
      whenOccupied: true,
      sessionId: "saved-custom-id",
    };
    const { page, runtimeConfig, request } = await mount({ source });
    use(page, "Edit source 1");
    const id = inputControl(page, "sessionId");
    expect(id.disabled).toBe(true);
    expect(id.value).toBe(source.sessionId);
    expect(page.textContent).toContain("Occupancy mode chooses session IDs automatically");
    type(page, "title", "Future occupied room");
    press(buttonNamed(page, "Save source"));
    await expectSaved(runtimeConfig, request, [{ ...source, title: "Future occupied room" }]);
  });

  it("moves focus into the source form and back to its button", async () => {
    const { page, runtimeConfig, original } = await mount();
    const second = { ...original, meetingUrl: "https://example.test/second-meeting" };
    runtimeConfig.patchForm(["transcripts", "autoStart"], [original, second]);
    flush();

    const firstEdit = use(page, "Edit source 1");
    await waitForSettled(() => expect(providerFocused(page)).toBe(true));
    const secondEdit = use(page, "Edit source 2");
    await waitForSettled(() => expect(providerFocused(page)).toBe(true));
    expect(inputControl(page, "meetingUrl").value).toBe(second.meetingUrl);
    buttonNamed(page, "Cancel").focus();
    use(page, "Cancel");
    expect(page.querySelector("form")).toBeNull();
    expect(document.activeElement).toBe(secondEdit);

    use(page, "Edit source 1");
    buttonNamed(page, "Save source").focus();
    use(page, "Save source");
    expect(page.querySelector("form")).toBeNull();
    expect(document.activeElement).toBe(firstEdit);
    expectSources(runtimeConfig, [original, second]);
  });

  it("does not save another source's draft after switching between equal ones", async () => {
    const { page, runtimeConfig, original } = await mount();
    const second = { ...original, title: "Second source" };
    runtimeConfig.patchForm(["transcripts", "autoStart"], [original, second]);
    flush();
    use(page, "Edit source 1");
    type(page, "accountId", "unsaved-account");
    use(page, "Edit source 2");
    submit(page);
    expectSources(runtimeConfig, [original, second]);
  });

  it.each([" test-voice ", " unknown "])("preserves %s on re-entry and save", async (id) => {
    const known = !id.includes("unknown");
    const source = {
      providerId: id,
      title: "Original title",
      sessionId: " daily ",
      ...(known && {
        accountId: " team ",
        guildId: " guild ",
        channelId: " room ",
        meetingUrl: " https://example.test/meeting?invitation=synthetic#fragment ",
      }),
      providerOptions: { untouched: true },
    };
    const { page, runtimeConfig, request } = await mount({ source });
    use(page, "Edit source 1");
    expect(hasInput(page, "meetingUrl")).toBe(known);
    expect(hasInput(page, "accountId")).toBe(known);
    type(page, "title", " Future title ");
    if (known) {
      request.mockResolvedValueOnce({ ...meetingStatus, providers: [] });
      use(page, "Refresh");
      await waitForSettled(() => expect(providerIds(page)).toHaveLength(2));
    }
    use(page, "Edit source 1");
    expect(inputControl(page, "title").value).toBe(" Future title ");
    press(buttonNamed(page, "Save source"));
    await expectSaved(runtimeConfig, request, [{ ...source, title: "Future title" }]);
  });

  it("trims edits after an unrelated save and clears optional fields", async () => {
    const { page, runtimeConfig } = await mount();
    use(page, "Edit source 1");
    type(page, "accountId", " new-account ");
    type(page, "meetingUrl", " https://example.test/new?invitation=updated ");
    type(page, "sessionId", "");
    type(page, "title", " ");
    runtimeConfig.patchForm(["messages", "ackReaction"], "updated");
    await runtimeConfig.flushFormChanges();
    flush();
    use(page, "Edit source 1");
    press(buttonNamed(page, "Save source"));
    expectSources(runtimeConfig, [
      {
        providerId: "test-voice",
        accountId: "new-account",
        guildId: "guild",
        channelId: "room",
        meetingUrl: "https://example.test/new?invitation=updated",
      },
    ]);
  });

  it("needs Cancel and reopen to edit a source that was replaced", async () => {
    const { page, runtimeConfig, original, request } = await mount();
    use(page, "Edit source 1");
    type(page, "title", "Stale edit");
    const replacement = { ...original, sessionId: "replacement" };
    runtimeConfig.patchForm(["transcripts", "autoStart"], [replacement]);
    flush();
    submit(page);
    expectSources(runtimeConfig, [replacement]);
    const error = "Cancel and reopen it to use the current draft.";
    expect(page.querySelector("form")!.textContent).toContain(error);
    use(page, "Edit source 1");
    expect(page.querySelector("form")!.textContent).toContain(error);
    expect(inputControl(page, "title").value).toBe("Stale edit");
    press(buttonNamed(page, "Save source"));
    expectSources(runtimeConfig, [replacement]);
    use(page, "Cancel");
    use(page, "Edit source 1");
    expect(inputControl(page, "title").value).toBe(original["title"]);
    expect(inputControl(page, "sessionId").value).toBe("replacement");
    expect(formError(page)).toBe("");
    type(page, "title", "Current edit");
    press(buttonNamed(page, "Save source"));
    await expectSaved(runtimeConfig, request, [{ ...replacement, title: "Current edit" }]);
  });

  it.each([false, true])(
    "checks another provider against the current health (unavailable=%s)",
    async (unavailable) => {
      const { page, runtimeConfig, original, request } = await mount({
        providers: [...meetingStatus.providers, sourceProvider("other", { autoStart: {} })],
      });
      use(page, "Edit source 1");
      choose(providerRow(page), "other");
      if (unavailable) {
        request.mockResolvedValueOnce({ ...meetingStatus, providers: [] });
        use(page, "Refresh");
        await waitForSettled(() => expect(providerIds(page)).toEqual(["", "test-voice", "other"]));
        expect(providerId(page)).toBe("other");
      }
      submit(page);
      expect(runtimeConfig.state.configForm).toMatchObject({
        transcripts: {
          autoStart: [{ ...original, providerId: unavailable ? "test-voice" : "other" }],
        },
      });
      expect(runtimeConfig.state.configFormDirty).toBe(!unavailable);
    },
  );

  it("rejects an open form after admin access is revoked", async () => {
    const { page, gateway, runtimeConfig, original, publish } = await mount();
    use(page, "Edit source 1");
    type(page, "title", "Unauthorized edit");
    const { client, hello } = gateway.snapshot;
    publish(true, client, { ...hello!, auth: { ...hello!.auth, scopes: ["operator.read"] } });
    submit(page);
    expectSources(runtimeConfig, [original]);
    expect(runtimeConfig.state.configFormDirty).toBe(false);
  });

  it("adds a source and removes an entry without touching other settings", async () => {
    const { page, runtimeConfig, request } = await mount({
      providers: meetingStatus.providers.map(({ canStart: _canStart, ...provider }) => provider),
    });
    use(page, "Add source");
    choose(providerRow(page), "test-voice");
    expect(inputControl(page, "guildId").required).toBe(true);
    expect(inputControl(page, "accountId").required).toBe(false);
    expect(hasInput(page, "meetingUrl")).toBe(false);
    expect(page.querySelector("form")!.checkValidity()).toBe(false);
    type(page, "guildId", "   ");
    type(page, "channelId", " second-room ");
    type(page, "accountId", "   ");
    expect(page.querySelector("form")!.checkValidity()).toBe(true);
    press(buttonNamed(page, "Save source"));
    expect(runtimeConfig.state.configFormDirty).toBe(false);
    expect(page.querySelector("form")!.textContent).toContain("Enter a value for Guild ID.");
    type(page, "guildId", " second-guild ");
    buttonNamed(page, "Add source").focus();
    use(page, "Add source");
    await waitForSettled(() => expect(providerFocused(page)).toBe(true));
    expect(providerId(page)).toBe("test-voice");
    expect(inputControl(page, "guildId").value).toBe(" second-guild ");
    const { pending, refresh } = beginRefresh(page, request);
    submit(page);
    expect(runtimeConfig.state.configFormDirty).toBe(false);
    pending.resolve(meetingStatus);
    await waitForSettled(() => expect(isBusy(refresh)).toBe(false));
    expect(inputControl(page, "guildId").value).toBe(" second-guild ");
    press(buttonNamed(page, "Save source"));
    use(page, "Remove source 1");
    expect(runtimeConfig.state.configForm?.["messages"]).toEqual({ ackReaction: "ok" });
    expect(
      request.mock.calls.some(([method]) => method.includes("delete") || method.includes("stop")),
    ).toBe(false);
    await expectSaved(runtimeConfig, request, [
      { providerId: "test-voice", guildId: "second-guild", channelId: "second-room" },
    ]);
    await waitForSettled(() =>
      expect(buttonNamed(page, "Add source")).toHaveProperty("disabled", false),
    );
    use(page, "Add source");
    expect(providerId(page)).toBe("");
    type(page, "title", "Discard this draft");
    use(page, "Cancel");
    use(page, "Add source");
    expect(inputControl(page, "title").value).toBe("");
    expect(hasInput(page, "guildId")).toBe(false);
  });

  it("offers only providers that can start on their own", async () => {
    const { page } = await mount({
      providers: [
        ...meetingStatus.providers,
        sourceProvider("attach-only", { canStart: true }),
        sourceProvider("metadata-only", { autoStart: {} }),
        sourceProvider("disabled", { availability: "disabled", canStart: true, autoStart: {} }),
        sourceProvider("cannot-start", { canStart: false, autoStart: {} }),
      ],
    });
    use(page, "Add source");
    expect(providerIds(page)).toEqual(["", "metadata-only", "test-voice"]);
  });

  it("keeps sources of a disabled provider editable and explains", async () => {
    const { page, runtimeConfig, original } = await mount({
      providers: [{ providerId: "test-voice", name: "Test voice", availability: "disabled" }],
    });
    expect(buttonNamed(page, "Add source")).toHaveProperty("disabled", true);
    use(page, "Edit source 1");
    expect(page.textContent).toContain(noSetup);
    type(page, "title", "Still editable");
    submit(page);
    expectSources(runtimeConfig, [{ ...original, title: "Still editable" }]);
  });

  it("locks everything without admin access and says why", async () => {
    const { page, gateway, publish, runtimeConfig } = await mount({ failStatus: true });
    expect(controlText(rowTitled(page, "Observed capture setting"))).toBe("Unknown");
    expect(page.textContent).not.toContain("Not active");
    const { client, hello } = gateway.snapshot;
    publish(true, client, { ...hello!, auth: { ...hello!.auth, scopes: ["operator.read"] } });
    for (const name of ["Edit source 1", "Remove source 1", "Add source"]) {
      expect(buttonNamed(page, name)).toHaveProperty("disabled", true);
    }
    const toggle = found(page.querySelector('[id="transcripts.enabled"]'), "row");
    expect(switchIn(toggle).disabled).toBe(true);
    expect(textOf(page.querySelector(".settings-empty"))).toMatch(/admin/iu);
    expect(runtimeConfig.state.configFormDirty).toBe(false);
  });

  it("does not ask for provider setup after the first health read fails", async () => {
    const { page, request } = await mount({ failStatus: true });
    use(page, "Edit source 1");
    expect(page.textContent).not.toContain(noSetup);
    const { pending, refresh } = beginRefresh(page, request);
    expect(page.textContent).not.toContain(noSetup);
    pending.resolve(meetingStatus);
    await waitForSettled(() => expect(isBusy(refresh)).toBe(false));
    expect(page.textContent).not.toContain(noSetup);
  });

  it("keeps the draft, the focus and Refresh through a failed read and a retry", async () => {
    const { page, request, respond } = await mount();
    use(page, "Edit source 1");
    await waitForSettled(() => expect(providerFocused(page)).toBe(true));
    type(page, "title", "Unsaved meeting title");
    const title = inputControl(page, "title");
    title.focus();
    const { pending, refresh } = beginRefresh(page, request);
    expect(page.textContent).not.toContain(noSetup);
    pending.reject(new Error("Health read unavailable"));
    await waitForText(page, "Health read unavailable");
    expect(page.textContent).not.toContain(noSetup);
    expect(title.value).toBe("Unsaved meeting title");
    expect(refresh.isConnected).toBe(true);
    expect(document.activeElement).toBe(title);

    request.mockImplementation(respond);
    expect(use(page, "Refresh")).toBe(refresh);
    await waitForText(page, "Not active");
    expect(page.textContent).not.toContain("Health read unavailable");
    expect(inputControl(page, "title")).toBe(title);
    expect(title.value).toBe("Unsaved meeting title");
  });

  it("does not overwrite an unsaved raw configuration", async () => {
    const { page, runtimeConfig } = await mount();
    use(page, "Edit source 1");
    type(page, "title", "Stale title");
    runtimeConfig.setRaw('{ "transcripts": { "autoStart": [{ "providerId": "other" }] } }');
    flush();
    expect(page.textContent).toContain("Save or discard the pending raw config draft");
    expect(buttonNamed(page, "Remove source 1")).toHaveProperty("disabled", true);
    submit(page);
    expect(runtimeConfig.state.configRaw).toContain('"providerId": "other"');
  });

  it("shows the last transcript and the generated form behind Advanced settings", async () => {
    const { page } = await mount();
    const latest = rowTitled(page, "Most recently updated saved transcript");
    expect(descriptionOf(latest)).toBe("Design review");
    expect(controlText(latest)).toBe("2 saved utterances");
    const advanced = found(
      page.querySelector('[id="communications.meetingCaptureAdvanced"]')?.closest("details"),
      "advanced",
    );
    expect(advanced.open).toBe(false);
    expect(advanced.querySelector("app-config-editor-form")).not.toBeNull();
  });
});
