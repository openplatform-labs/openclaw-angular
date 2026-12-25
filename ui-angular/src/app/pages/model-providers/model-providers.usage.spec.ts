import { GatewayRequestError } from "@ui/api/gateway.ts";
import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { viewQueries } from "../../features/github-connections/testing/view-queries";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import type { Handlers } from "../agents/state/testing/page-fixture";
import { installToasts } from "../agents/state/testing/page-root";
import { loadModelProvidersRouteData } from "./state/route";
import { eventually, HANDLERS, METHODS, openBody, settle } from "./testing/open-body";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(async () => {
  sessionStorage.clear();
  await i18n.setLocale("en");
});

const FIVE_MINUTES = 5 * 60_000;
const ACCOUNT_METHODS = [...METHODS, "codex.accountUsage"];

const status = (providers: object[], extra: object = {}) => ({
  ...Object(HANDLERS["models.authStatus"]!({})),
  providers,
  ...extra,
});
const openai = (profiles: object[], extra: object = {}) => ({
  provider: "openai",
  displayName: "OpenAI",
  status: "ok",
  profiles,
  ...extra,
});
const account = (id: string, extra: object = {}) => ({
  profileId: `openai:${id}`,
  type: "oauth",
  status: "ok",
  ...extra,
});
const usage = (extra: object = {}) => ({ provider: "openai", displayName: "OpenAI", ...extra });
const plan = (name: string) => ({
  updatedAt: Date.now(),
  providers: [usage({ plan: name, windows: [] })],
});

/** Usage is only read for a page that someone looks at. */
function lookAtPage() {
  const focus = vi.spyOn(document, "hasFocus").mockReturnValue(true);
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  onTestFinished(() => {
    focus.mockRestore();
    visibility.mockRestore();
  });
  return { visibility, activate: () => window.dispatchEvent(new Event("focus")) };
}

async function openUsage(options: Parameters<typeof openBody>[0] = {}) {
  const page = await openBody(options);
  const row = () => viewQueries(page.provider("openai"));
  return {
    ...page,
    row,
    count: (method: string) => page.gateway.calls(method).length,
    summaryText: () => row().texts(".provider-row__meta")[0],
    async open(id = "openai"): Promise<void> {
      page.summary(id).click();
      await settle();
    },
    async refresh(): Promise<void> {
      page.button("Refresh").click();
      await settle();
    },
  };
}

describe("a new name for an account", () => {
  const refusal = "Account name is not editable for this agent";
  const unpublished = "The saved name is not published to live status yet.";

  async function rename() {
    const reply = Promise.withResolvers<object>();
    const readback = Promise.withResolvers<object>();
    onTestFinished(() => {
      reply.resolve({});
      readback.resolve({});
    });
    let held = false;
    const accounts = (displayName: string) =>
      status([
        openai(
          [
            account("studio", { displayName, renameSupported: true }),
            account("backup", { displayName: "Backup", renameSupported: true }),
          ],
          { profileOrder: ["openai:studio", "openai:backup"] },
        ),
      ]);
    const page = await openUsage({
      methods: ACCOUNT_METHODS,
      handlers: {
        "models.authStatus": () => (held ? readback.promise : accounts("Studio")),
        "models.authProfileRename": () => reply.promise,
        "codex.accountUsage": () => ({ updatedAt: 1, providers: [usage({ windows: [] })] }),
      },
    });
    const toasts = installToasts();
    await page.open();
    const names = () => page.row().texts(".model-providers__segment-name .name");
    const editor = () => page.row().query<HTMLInputElement>('input[aria-label="Account name"]');
    await eventually(() => expect(names()).toEqual(["Studio", "Backup"]));
    page.row().get(".model-providers__segment-name").click();
    await settle();
    page.row().get('button[aria-label="Rename Studio"]').click();
    await eventually(() => expect(editor()).not.toBeNull());
    editor()!.value = "  Design  ";
    editor()!.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    expect(names()).toEqual(["Studio", "Backup"]);
    page.row().get('app-account-name-editor button[type="submit"]').click();
    await eventually(() => {
      expect(page.count("models.authProfileRename")).toBe(1);
      expect(names()).toEqual(["Design", "Backup"]);
    });
    return {
      ...page,
      reply,
      readback,
      names,
      editor,
      accounts,
      hold: () => (held = true),
      messages: () => toasts().map(({ message }) => message),
    };
  }

  it("goes again when it is refused, and what was typed stays", async () => {
    const page = await rename();
    page.reply.reject(new GatewayRequestError({ code: "INVALID_REQUEST", message: refusal }));
    await eventually(() => {
      expect(page.names()).toEqual(["Studio", "Backup"]);
      expect(page.editor()).toMatchObject({ value: "  Design  ", readOnly: false });
    });
    expect(page.messages().join()).toContain(refusal);
  });

  it("stays when only the status of the account did not arrive", async () => {
    const page = await rename();
    page.hold();
    page.reply.resolve({
      profileId: "openai:studio",
      displayName: "Design",
      warning: unpublished,
    });
    page.readback.resolve({
      ts: 2,
      providers: [],
      unavailable: { code: "PREPARED_MODEL_AUTH_UNAVAILABLE", message: unpublished },
    });
    await eventually(() => {
      expect(page.editor()).toBeNull();
      expect(page.names()).toEqual(["Design", "Backup"]);
    });
    expect(page.messages().join()).toContain(unpublished);
  });

  it("is looked up when the answer is missing, and not sent twice", async () => {
    const page = await rename();
    const reads = page.count("models.authStatus");
    page.hold();
    page.reply.reject(new Error("Rename reply timed out"));
    await eventually(() => {
      expect(page.count("models.authStatus")).toBe(reads + 1);
      expect(page.editor()?.readOnly).toBe(true);
    });
    page.readback.resolve(page.accounts("Design"));
    await eventually(() => {
      expect(page.names()).toEqual(["Design", "Backup"]);
      expect(page.editor()).toMatchObject({ value: "  Design  ", readOnly: false });
    });
    expect(page.count("models.authProfileRename")).toBe(1);
  });
});

describe("the usage of the providers", () => {
  const failed = "Couldn’t load provider usage. Refresh to try again.";
  /** With accounts, their limits would stand in place of the plan. */
  const withKey = () => status([openai([], { apiKey: { source: "env", envVar: "EXAMPLE_KEY" } })]);

  it("is read again after five minutes, when someone comes back to the page", async () => {
    const { visibility, activate } = lookAtPage();
    let answer: unknown = plan("Original");
    const page = await openUsage({
      handlers: { "models.authStatus": withKey, "usage.status": () => answer },
    });
    await eventually(() => expect(page.summaryText()).toContain("Original"));
    expect(page.count("usage.status")).toBe(1);

    const updated = Promise.withResolvers<unknown>();
    answer = updated.promise;
    const loadedAt = Date.now();
    const now = vi.spyOn(Date, "now").mockReturnValue(loadedAt + FIVE_MINUTES - 60_000);
    onTestFinished(() => now.mockRestore());
    activate();
    await settle();
    expect(page.count("usage.status")).toBe(1);

    now.mockReturnValue(loadedAt + FIVE_MINUTES);
    visibility.mockReturnValue("hidden");
    activate();
    await settle();
    expect(page.count("usage.status")).toBe(1);
    visibility.mockReturnValue("visible");
    activate();
    activate();
    await settle();
    expect(page.count("usage.status")).toBe(2);
    expect(page.count("models.authStatus")).toBe(1);
    expect(page.summaryText()).toContain("Original");

    updated.resolve(plan("Updated"));
    await eventually(() => expect(page.summaryText()).toContain("Updated"));
    activate();
    await settle();
    expect(page.count("usage.status")).toBe(2);
  });

  it("waits with another try until the page is in sight", async () => {
    const { visibility } = lookAtPage();
    visibility.mockReturnValue("hidden");
    let broken = true;
    const page = await openUsage({
      handlers: {
        "models.authStatus": withKey,
        "usage.status": () => {
          if (broken) throw new Error("provider usage unreachable");
          return plan("Original");
        },
      },
    });
    await eventually(() => expect(page.element.textContent).toContain(failed));
    broken = false;
    const reads = page.count("usage.status");
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
    expect(page.count("usage.status")).toBe(reads);

    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    await eventually(() => expect(page.element.textContent).not.toContain(failed));
    expect(page.summaryText()).toContain("Original");
    expect(page.count("usage.status")).toBe(reads + 1);
  });

  it.each(["a reconnect", "Refresh"] as const)(
    "is asked for three more times, and again after %s",
    async (trigger) => {
      lookAtPage();
      vi.useFakeTimers({ shouldAdvanceTime: true });
      onTestFinished(() => void vi.useRealTimers());
      const waitOut = async () => {
        for (const delay of [5_000, 10_000, 20_000]) {
          await vi.advanceTimersByTimeAsync(delay);
          await settle();
        }
      };
      const page = await openUsage({
        handlers: { "usage.status": () => ({ updatedAt: 1, providers: [], refreshing: true }) },
      });
      const stalled = "Couldn’t finish loading provider usage";
      expect(page.element.textContent).not.toContain(stalled);
      await waitOut();
      expect(page.element.textContent).toContain(stalled);
      expect(page.count("usage.status")).toBe(4);
      await waitOut();
      expect(page.count("usage.status")).toBe(4);

      if (trigger === "Refresh") {
        await page.refresh();
      } else {
        page.gateway.publish({ phase: "offline" });
        await settle();
        page.gateway.publish({ phase: "connected" });
        await settle();
      }
      expect(page.count("usage.status")).toBe(5);
      await waitOut();
      expect(page.count("usage.status")).toBe(8);
      page.close();
      await waitOut();
      expect(page.count("usage.status")).toBe(8);
    },
  );

  it("never shows an answer that a newer read has replaced", async () => {
    lookAtPage();
    const stale = Promise.withResolvers<unknown>();
    let reads = 0;
    const page = await openUsage({
      handlers: {
        "models.authStatus": withKey,
        "usage.status": () => (++reads === 1 ? stale.promise : plan("Replacement")),
      },
    });
    await eventually(() => expect(reads).toBe(1));
    await page.refresh();
    stale.resolve(plan("Stale"));
    await eventually(() => expect(page.summaryText()).toContain("Replacement"));
    await settle();
    expect(page.summaryText()).toContain("Replacement");
    expect(reads).toBe(2);
    expect(page.count("sessions.usage")).toBe(0);
  });

  it("waits for the page, and keeps the row and the focus while it comes and goes", async () => {
    lookAtPage();
    const first = Promise.withResolvers<unknown>();
    let reads = 0;
    let broken = true;
    const page = await openUsage({
      loaded: false,
      handlers: {
        "models.authStatus": withKey,
        "usage.status": () => {
          reads += 1;
          if (reads === 1) return first.promise;
          if (broken) throw new Error("Usage temporarily unavailable");
          return { updatedAt: 2, providers: [] };
        },
      },
    });
    const started = () =>
      ["models.authStatus", "models.list", "usage.status"].map((method) => page.count(method));
    expect(started()).toEqual([0, 0, 0]);
    page.gateway.publish({ phase: "offline" });
    page.gateway.publish({ phase: "connected" });
    await settle();
    expect(started()).toEqual([0, 0, 0]);

    const data = await loadModelProvidersRouteData(page.gateway.context, {
      location: { pathname: "/settings/model-providers", search: "", hash: "" },
      signal: new AbortController().signal,
      shouldRun: () => true,
    });
    page.page.setRoute(data, true);
    await eventually(() => expect(page.query('[data-provider-id="openai"]')).not.toBeNull());
    expect(reads).toBe(0);
    const statusReads = page.count("models.authStatus");
    const row = page.provider("openai");
    const summary = page.summary("openai");
    summary.focus();
    const kept = () => {
      expect(page.provider("openai")).toBe(row);
      expect(document.activeElement).toBe(summary);
    };

    page.page.setRoute(data, false);
    await eventually(() => expect(reads).toBe(1));
    expect(page.count("models.authStatus")).toBe(statusReads);
    first.resolve(plan("Pro"));
    await eventually(() => expect(page.summaryText()).toContain("Pro"));
    kept();
    await page.refresh();
    await eventually(() => expect(page.element.textContent).toContain(failed));
    expect(page.summaryText()).toContain("Pro");
    kept();
    broken = false;
    await page.refresh();
    await eventually(() => expect(page.element.textContent).not.toContain(failed));
    await eventually(() => expect(page.summaryText()).not.toContain("Pro"));
    kept();
    expect(page.count("sessions.usage")).toBe(0);
  });
});

it("reads the limits of each account, and not again for a change of the config", async () => {
  const second = Promise.withResolvers<unknown>();
  const slow = Promise.withResolvers<unknown>();
  let usedPercent = 10;
  let reads = 0;
  const handlers: Handlers = {
    "models.authStatus": () =>
      status([
        openai(
          [
            account("one"),
            account("two", { type: "token", status: "static" }),
            account("key", { type: "api_key", status: "static" }),
          ],
          { profileOrder: ["openai:one", "openai:key", "openai:two"] },
        ),
        {
          ...openai([{ profileId: "anthropic:one", type: "oauth", status: "ok" }]),
          provider: "anthropic",
          displayName: "Anthropic",
        },
      ]),
    "codex.accountUsage": async () => {
      reads += 1;
      if (reads === 1) throw new Error("Offline");
      if (reads === 2) return second.promise;
      if (reads === 4) await slow.promise;
      return {
        updatedAt: 1,
        providers: [usage({ windows: [{ label: "5h", usedPercent }] })],
      };
    },
    "models.authOrderSet": () => ({}),
  };
  const page = await openUsage({ methods: ACCOUNT_METHODS, handlers });
  await page.open("anthropic");
  await page.open();
  const chart = () => page.row().get(".model-providers__usage-bars");
  const segments = () => viewQueries(chart()).all("[data-account-segment]");
  const shares = () => segments().map((segment) => page.text(segment));
  const limits = (id: string) =>
    page.query(`[data-profile-id="${id}"] app-account-limits`)?.textContent;

  await eventually(() =>
    expect(viewQueries(chart()).texts('[role="status"]')).toEqual([
      "Loading…",
      "Signed-in account: Offline · Refresh to try again.",
    ]),
  );
  second.reject(new Error("Timed out"));
  await eventually(() =>
    expect(chart().textContent).toContain("Access token: Timed out · Refresh to try again."),
  );
  expect(segments()).toHaveLength(0);

  await page.refresh();
  await eventually(() => expect(shares()).toEqual(["90%", "—"]));
  slow.resolve(null);
  await eventually(() => expect(shares()).toEqual(["90%", "90%"]));
  expect(chart().textContent).not.toContain("Refresh to try again");
  expect(page.gateway.calls("codex.accountUsage").slice(2)).toEqual([
    { agentId: "main", profileId: "openai:one" },
    { agentId: "main", profileId: "openai:two" },
  ]);
  expect(segments().map((segment) => segment.dataset["accountSegment"])).toEqual([
    "openai:one",
    "openai:two",
  ]);
  expect(limits("openai:key")).toBeUndefined();
  expect(page.query('[data-provider-id="anthropic"] app-account-limits')).toBeNull();

  usedPercent = 90;
  await page.gateway.runtimeConfig.refreshDisplay();
  await settle();
  expect(shares()).toEqual(["90%", "90%"]);
  expect(reads).toBe(4);
  await page.refresh();
  await eventually(() => expect(shares()).toEqual(["10%", "10%"]));
  expect(reads).toBe(6);

  segments()[1]!.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }),
  );
  await eventually(() =>
    expect(page.gateway.calls("models.authOrderSet")).toContainEqual({
      provider: "openai",
      agentId: "main",
      profileIds: ["openai:two", "openai:key", "openai:one"],
    }),
  );
});
