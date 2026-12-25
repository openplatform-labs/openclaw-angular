import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { DialogService } from "../../core/dialogs/dialog.service";
import type { ConfirmDialogOptions } from "../../core/dialogs/dialog-ref";
import { type, viewQueries } from "../../features/github-connections/testing/view-queries";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import type { Handlers } from "../agents/state/testing/page-fixture";
import { installToasts } from "../agents/state/testing/page-root";
import { eventually, HANDLERS, METHODS, openBody, settle } from "./testing/open-body";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeAll(installDialogPolyfill);
beforeEach(async () => {
  sessionStorage.clear();
  await i18n.setLocale("en");
});

const account = (id: string, more: object = {}) => ({
  profileId: `openai:${id}`,
  type: "oauth",
  status: "ok",
  email: `${id}@example.invalid`,
  logoutSupported: true,
  renameSupported: true,
  ...more,
});

/** The gateway keeps the accounts and their order, as the real one does. */
function accounts(ids: readonly string[], provider: object = {}) {
  let order = ids.map((id) => `openai:${id}`);
  let known = ids.map((id) => account(id));
  return {
    set: (next: string[] | null) => (order = next ?? ids.map((id) => `openai:${id}`)),
    remove: (removed: readonly string[]) => {
      known = known.filter(({ profileId }) => !removed.includes(profileId));
      order = order.filter((id) => !removed.includes(id));
    },
    get order() {
      return order;
    },
    status: () => ({
      ...Object(HANDLERS["models.authStatus"]!({})),
      providers: [
        {
          provider: "openai",
          displayName: "OpenAI",
          status: "ok",
          profiles: known,
          profileOrder: order,
          effectiveProfileOrder: order,
          profileOrderStored: true,
          ...provider,
        },
      ],
    }),
  };
}

async function openAccounts(handlers: Handlers, methods?: readonly string[]) {
  const page = await openBody({ handlers, ...(methods ? { methods } : {}) });
  const toasts = installToasts();
  const open = async () => {
    if (page.summary("openai").getAttribute("aria-expanded") !== "true") {
      page.summary("openai").click();
      await settle();
    }
  };
  await open();
  return {
    ...page,
    toasts,
    open,
    row: () => viewQueries(page.provider("openai")),
    listed: () =>
      viewQueries(page.provider("openai"))
        .all("[data-profile-id]")
        .map((row) => row.dataset.profileId!.replace("openai:", "")),
  };
}

describe("signing out", () => {
  /** Answers the questions of the page instead of the dialog of the shell. */
  function answerQuestions() {
    const asked: { options: ConfirmDialogOptions; answer: (yes: boolean) => void }[] = [];
    vi.spyOn(TestBed.inject(DialogService), "confirm").mockImplementation((options) => {
      const { promise, resolve } = createDeferred<boolean>();
      options.signal?.addEventListener("abort", () => resolve(false));
      asked.push({ options, answer: resolve });
      return promise;
    });
    return asked;
  }

  it("removes only the account that was confirmed", async () => {
    const store = accounts(["work", "home"]);
    let answer: Promise<unknown> = Promise.reject(new Error("The account could not be logged out"));
    answer.catch(() => {});
    const page = await openAccounts({
      "models.authStatus": store.status,
      "models.authLogout": () => answer,
    });
    const asked = answerQuestions();
    const calls = () => page.gateway.calls("models.authLogout");
    const buttons = () => page.row().all<HTMLButtonElement>(".model-providers__profile-logout");
    const ask = async () => {
      buttons()[0]!.click();
      await eventually(() => expect(asked.at(-1)?.options.signal?.aborted).toBe(false));
      return asked.at(-1)!;
    };

    const first = await ask();
    expect(first.options.title).toContain("work@example.invalid");
    expect(first.options.danger).toBe(true);
    first.answer(false);
    await settle();
    expect(calls()).toEqual([]);

    (await ask()).answer(true);
    await eventually(() =>
      expect(page.toasts().at(-1)).toMatchObject({
        message: expect.stringContaining("The account could not be logged out"),
        severity: "error",
      }),
    );
    expect(page.listed()).toEqual(["work", "home"]);
    await eventually(() => expect(buttons().every((button) => !button.disabled)).toBe(true));

    const held = createDeferred<unknown>();
    answer = held.promise;
    (await ask()).answer(true);
    await eventually(() => expect(calls()).toHaveLength(2));
    await eventually(() => expect(buttons().every((button) => button.disabled)).toBe(true));
    expect(calls()[1]).toEqual({
      provider: "openai",
      profileIds: ["openai:work"],
      agentId: "main",
    });
    store.remove(["openai:work"]);
    held.resolve({ warning: "The other clients still know it." });
    await eventually(() => expect(page.listed()).toEqual(["home"]));
    expect(page.toasts().map(({ message }) => message)).toContainEqual(
      expect.stringContaining("The other clients still know it."),
    );
    await eventually(() => expect(buttons().every((button) => !button.disabled)).toBe(true));
  });

  it.each(["agent", "connection", "page"] as const)(
    "takes the question back when the %s goes",
    async (gone) => {
      const store = accounts(["work", "home"]);
      const page = await openAccounts({
        "models.authStatus": store.status,
        "models.authLogout": () => ({}),
      });
      const asked = answerQuestions();
      page.row().get(".model-providers__profile-logout").click();
      await eventually(() => expect(asked).toHaveLength(1));
      if (gone === "agent") {
        page.gateway.select("writer");
      } else if (gone === "connection") {
        page.gateway.publish({ phase: "reconnecting" });
      } else {
        page.close();
      }
      await eventually(() => expect(asked[0]!.options.signal?.aborted).toBe(true));
      asked[0]!.answer(true);
      await settle();
      expect(page.gateway.calls("models.authLogout")).toEqual([]);
    },
  );

  it("asks before it removes all saved access, and says what stays", async () => {
    const store = accounts(["work", "home"], {
      apiKey: { source: "env", envVar: "EXAMPLE_API_KEY" },
    });
    const page = await openAccounts({
      "models.authStatus": store.status,
      "models.authLogout": (params) => {
        store.remove(["openai:work", "openai:home"]);
        return { removedProfiles: Object(params).profileIds };
      },
    });
    const asked = answerQuestions();
    page.row().get(".provider-row__remove").click();
    await eventually(() => expect(asked).toHaveLength(1));
    expect(asked[0]!.options.message).toContain("EXAMPLE_API_KEY");
    expect(page.gateway.calls("models.authLogout")).toEqual([]);
    asked[0]!.answer(true);
    await eventually(() => expect(page.gateway.calls("models.authLogout")).toHaveLength(1));
    await eventually(() => expect(page.listed()).toEqual([]));
  });
});

describe("the order of the accounts", () => {
  const move = (page: Awaited<ReturnType<typeof openAccounts>>, id: string, key: string) =>
    page
      .row()
      .get(`[data-profile-id="openai:${id}"] .model-providers__profile-grip`)
      .dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  const sent = (page: Awaited<ReturnType<typeof openAccounts>>) =>
    page.gateway
      .calls("models.authOrderSet")
      .map((params) => (Object(params).profileIds as string[]).map((id) => id.slice(7)));

  it("shows a move at once and saves only the last of several", async () => {
    const store = accounts(["one", "two", "three"]);
    const first = createDeferred<unknown>();
    let saves = 0;
    const page = await openAccounts({
      "models.authStatus": store.status,
      "models.authOrderSet": (params) => {
        store.set(Object(params).profileIds);
        saves += 1;
        return saves === 1
          ? first.promise
          : { billingRouteWarnings: ["Billing route changed for the main model."] };
      },
    });
    move(page, "one", "ArrowDown");
    await settle();
    expect(page.listed()).toEqual(["two", "one", "three"]);
    move(page, "one", "ArrowDown");
    await settle();
    move(page, "two", "ArrowDown");
    await settle();
    expect(page.listed()).toEqual(["three", "two", "one"]);
    expect(sent(page)).toEqual([["two", "one", "three"]]);
    first.resolve({});
    await eventually(() =>
      expect(sent(page)).toEqual([
        ["two", "one", "three"],
        ["three", "two", "one"],
      ]),
    );
    await eventually(() => expect(page.page.view().profileOrders).toEqual({}));
    expect(page.listed()).toEqual(["three", "two", "one"]);
    expect(page.toasts().map(({ message }) => message)).toEqual([
      "Billing route changed for the main model.",
    ]);
  });

  it("keeps the wanted order and the handles after a refused save", async () => {
    const store = accounts(["one", "two"]);
    const page = await openAccounts({
      "models.authStatus": store.status,
      "models.authOrderSet": () => {
        throw new Error("The order was not saved");
      },
    });
    move(page, "one", "ArrowDown");
    await eventually(() =>
      expect(page.toasts()).toMatchObject([
        { message: expect.stringContaining("The order was not saved"), severity: "error" },
      ]),
    );
    expect(page.listed()).toEqual(["two", "one"]);
    page.gateway.handlers["models.authOrderSet"] = (params) => {
      store.set(Object(params).profileIds);
      return {};
    };
    move(page, "one", "ArrowUp");
    await eventually(() => expect(sent(page).at(-1)).toEqual(["one", "two"]));
    await eventually(() => expect(page.page.view().profileOrders).toEqual({}));
    expect(page.listed()).toEqual(["one", "two"]);
  });

  it("does not send a waiting order after the page was left", async () => {
    const store = accounts(["one", "two", "three"]);
    const first = createDeferred<unknown>();
    const page = await openAccounts({
      "models.authStatus": store.status,
      "models.authOrderSet": () => first.promise,
    });
    move(page, "one", "ArrowDown");
    await settle();
    move(page, "one", "ArrowDown");
    await settle();
    page.close();
    first.resolve({});
    await settle();
    expect(sent(page)).toEqual([["two", "one", "three"]]);
  });
});

describe("a new key", () => {
  const SECRET = "made-up-value-0815";

  async function openKey(handlers: Handlers) {
    const page = await openBody({
      handlers: {
        "models.authStatus": () => ({
          ts: 1,
          providers: [
            {
              provider: "openai",
              displayName: "OpenAI",
              status: "static",
              profiles: [],
              apiKey: { source: "env", envVar: "EXAMPLE_API_KEY" },
            },
          ],
          providerCapabilities: [{ provider: "openai", apiKeySupported: true }],
        }),
        ...handlers,
      },
    });
    const row = () => viewQueries(page.provider("openai"));
    const field = () => row().query<HTMLInputElement>("app-provider-key-form input");
    const save = async () => {
      if (page.summary("openai").getAttribute("aria-expanded") !== "true") {
        page.summary("openai").click();
        await settle();
      }
      row().button("Replace API key: OpenAI").click();
      await settle();
      type(field()!, SECRET);
      await settle();
      row().button("Save").click();
    };
    return { ...page, row, field, save };
  }

  it("keeps the newer check of the access when an older one ends last", async () => {
    const saved = createDeferred<unknown>();
    let checks = 0;
    const page = await openKey({
      "models.authSetApiKey": () => ({ provider: "openai", profileId: "openai:key" }),
      "models.probe": () => {
        checks += 1;
        return checks === 1
          ? saved.promise
          : { provider: "openai", status: "billing", results: [] };
      },
    });
    await page.save();
    await eventually(() => expect(checks).toBe(1));
    await eventually(() => expect(page.row().button("Test access: OpenAI").disabled).toBe(false));
    page.row().button("Test access: OpenAI").click();
    const status = () => page.row().get(".provider-row__status").textContent?.trim();
    await eventually(() => expect(status()).toBe("Billing problem"));
    saved.resolve({ provider: "openai", status: "ok", results: [] });
    await eventually(() => expect(page.page.view().busy["key:openai"]).toBeUndefined());
    await settle();
    expect(status()).toBe("Billing problem");
    expect(page.row().text()).toContain("API key saved.");
    expect(page.row().text()).not.toContain("API key saved and verified.");
  });

  it.each(["agent", "connection", "page"] as const)(
    "is forgotten when the %s goes while it is saved",
    async (gone) => {
      const answer = createDeferred<unknown>();
      const page = await openKey({ "models.authSetApiKey": () => answer.promise });
      await page.save();
      await eventually(() =>
        expect(page.gateway.calls("models.authSetApiKey")).toMatchObject([
          { provider: "openai", agentId: "main" },
        ]),
      );
      if (gone === "agent") {
        page.gateway.select("writer");
      } else if (gone === "connection") {
        page.gateway.replaceClient();
      } else {
        page.close();
      }
      await settle();
      answer.reject(new Error(`Refused ${SECRET}`));
      await settle();
      expect(page.page.view().keyDraft).toBe("");
      expect(page.text()).not.toContain("Refused");
      expect(document.body.innerHTML).not.toContain(SECRET);
    },
  );
});

describe("a lost connection", () => {
  it("keeps the providers on the page and takes the actions away until it is back", async () => {
    const store = accounts(["work", "home"]);
    const page = await openAccounts({ "models.authStatus": store.status }, METHODS);
    page.gateway.publish({ phase: "reconnecting" });
    await settle();
    expect(page.listed()).toEqual(["work", "home"]);
    expect(page.page.view().canMutate).toBe(false);
    expect(
      page
        .row()
        .all<HTMLButtonElement>(".model-providers__profile-logout")
        .every((button) => button.disabled),
    ).toBe(true);
    store.remove(["openai:home"]);
    page.gateway.publish({ phase: "connected" });
    page.page.view().onRefresh();
    await eventually(() => expect(page.listed()).toEqual(["work"]));
    await eventually(() => expect(page.page.view().canMutate).toBe(true));
  });
});
