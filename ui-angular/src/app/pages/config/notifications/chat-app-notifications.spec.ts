import { TestBed } from "@angular/core/testing";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { createApplicationGateway } from "@ui/test-helpers/application-context-fixtures.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { flush, installToasts, waitForSettled } from "../../agents/state/testing/page-root";
import {
  button,
  renderAppearancePart,
  selectedValue,
  selectValue,
} from "../appearance-preferences/testing/appearance-fixture";
import { descriptionOf, flip, switchIn } from "../security/testing/settings-rows";
import { ChatAppNotifications } from "./chat-app-notifications";

const PREFERENCES = "notifications.channels.v1";
const ACCOUNT = '["telegram","default","42"]';
const row = (field: string, suffix = "") =>
  `notifications.chatApps.${field}.telegram.default.42${suffix}`;

type Setup = {
  readonly links?: string[];
  readonly allowFrom?: string[];
  readonly stored?: unknown;
  readonly scopes?: string[];
  readonly answers?: Record<string, () => unknown>;
};

function render({ links = ["42"], allowFrom = [], stored, scopes, answers = {} }: Setup = {}) {
  let linked = links;
  const request = vi.fn(async (method: string, _params?: unknown) => {
    if (answers[method]) {
      return answers[method]();
    }
    switch (method) {
      case "channels.status":
        return {
          channelOrder: ["telegram"],
          channelLabels: { telegram: "Telegram" },
          channelAccounts: { telegram: [{ accountId: "default", allowFrom }] },
        };
      case "users.channelIdentity":
        return {
          status: "ready",
          accounts: [
            {
              accountId: "default",
              senderIds: linked,
              unreachable: linked.map((senderId) => ({ senderId, reason: "bot blocked" })),
            },
          ],
        };
      case "users.linkChannelIdentity":
        linked = allowFrom;
        return {};
      case "users.prefs.get":
        return { status: "ok", entries: stored ? { [PREFERENCES]: stored } : {} };
      default:
        return { status: "ok" };
    }
  });
  const { gateway, publish } = createApplicationGateway();
  Object.assign(gateway.snapshot, {
    phase: "connected",
    client: createTestGatewayClient(request),
    selfUser: { id: "alice" },
    hello: {
      server: { connId: "c1" },
      auth: { role: "operator", scopes: scopes ?? ["operator.admin"] },
    },
  });
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: { gateway } }],
  });
  const view = renderAppearancePart(ChatAppNotifications);
  const saved = () =>
    request.mock.calls.filter(([method]) => method === "users.prefs.set").map(([, body]) => body);
  return { ...view, gateway, publish, request, saved };
}

const enabled = { accounts: { [ACCOUNT]: { enabled: true } } };

it("turns a linked account on and shows its choices", async () => {
  const answer = createDeferred<unknown>();
  const view = render({ answers: { "users.prefs.set": () => answer.promise } });
  await waitForSettled(() => expect(view.title("Telegram · 42")).toBeTruthy());
  const account = view.row(row("enabled"));
  expect(descriptionOf(account)).toBe(
    "Direct messages from the default account · Notification issue reported: bot blocked",
  );
  expect(view.element.querySelector(".settings-subrows")).toBeNull();
  flip(switchIn(account));
  expect(view.saved()).toEqual([{ entries: { [PREFERENCES]: enabled } }]);
  expect(switchIn(account).toggled).toBe(true);
  expect(switchIn(account).disabled).toBe(false);
  expect(view.row(row("sessionScope")).querySelector("cds-select")).toHaveProperty(
    "disabled",
    true,
  );
  answer.resolve({ status: "ok" });
  await waitForSettled(() =>
    expect(view.row(row("sessionScope")).querySelector("cds-select")).toHaveProperty(
      "disabled",
      false,
    ),
  );
  expect(switchIn(account).toggled).toBe(true);
});

it("stores overrides of one account and takes them back", async () => {
  const view = render({ stored: enabled });
  await waitForSettled(() => expect(view.row(row("detailLevel"))).toBeTruthy());
  await view.settled();
  const finding = view.row(row("categories", ".agentFinished"));
  expect(selectedValue(finding)).toBe("inherit");
  selectValue(finding, "off");
  expect(selectedValue(finding)).toBe("off");
  await waitForSettled(() =>
    expect(view.row(row("detailLevel")).querySelector("cds-select")).toHaveProperty(
      "disabled",
      false,
    ),
  );
  expect(selectedValue(finding)).toBe("off");
  selectValue(finding, "inherit");
  await waitForSettled(() => expect(view.saved()).toHaveLength(2));
  expect(view.saved()).toEqual([
    {
      entries: {
        [PREFERENCES]: {
          accounts: { [ACCOUNT]: { enabled: true, categories: { agentFinished: false } } },
        },
      },
    },
    {
      entries: { [PREFERENCES]: { accounts: { [ACCOUNT]: { enabled: true, categories: {} } } } },
    },
  ]);
});

it("brings the stored value back when the gateway refuses a change", async () => {
  const toasts = installToasts();
  const view = render({
    stored: enabled,
    answers: { "users.prefs.set": () => ({ status: "conflict" }) },
  });
  await waitForSettled(() => expect(view.row(row("detailLevel"))).toBeTruthy());
  await view.settled();
  const detail = view.row(row("detailLevel"));
  selectValue(detail, "detailed");
  expect(selectedValue(detail)).toBe("detailed");
  await waitForSettled(() => expect(selectedValue(detail)).toBe("private"));
  expect(toasts()).toMatchObject([
    {
      severity: "error",
      message: "Couldn’t complete the notification request. Try again.",
    },
  ]);
});

it("does not carry a change over to another account", async () => {
  const view = render({
    stored: enabled,
    answers: { "users.prefs.set": () => new Promise(() => undefined) },
  });
  await waitForSettled(() => expect(view.row(row("detailLevel"))).toBeTruthy());
  await view.settled();
  selectValue(view.row(row("detailLevel")), "detailed");
  expect(selectedValue(view.row(row("detailLevel")))).toBe("detailed");
  view.publish({ ...view.gateway.snapshot, selfUser: { id: "bob" } });
  await waitForSettled(() => expect(view.row(row("detailLevel"))).toBeTruthy());
  await view.settled();
  expect(selectedValue(view.row(row("detailLevel")))).toBe("private");
  expect(view.row(row("detailLevel")).querySelector("cds-select")).toHaveProperty(
    "disabled",
    false,
  );
});

it("offers to link an account of the allowlist, and links it on request only", async () => {
  const view = render({ links: [], allowFrom: ["42"] });
  const prompt = "Link 42 on Telegram to you?";
  await waitForSettled(() => expect(view.title(prompt)).toBeTruthy());
  expect(view.element.textContent).not.toContain("No linked chat accounts");
  const methods = () => view.request.mock.calls.map(([method]) => method);
  expect(methods()).not.toContain("users.linkChannelIdentity");
  const link = button(view.element, "Link");
  link.click();
  flush();
  expect(link.getAttribute("aria-busy")).toBe("true");
  expect(button(view.element, "Dismiss")).toHaveProperty("disabled", true);
  await waitForSettled(() => expect(view.title("Telegram · 42")).toBeTruthy());
  expect(view.element.textContent).not.toContain(prompt);
});

it("does not ask again after a dismissal", async () => {
  const view = render({ links: [], allowFrom: ["42"] });
  await waitForSettled(() => button(view.element, "Dismiss").click());
  await waitForSettled(() => expect(view.element.textContent).toContain("No linked chat accounts"));
  expect(view.saved()).toEqual([{ entries: { [PREFERENCES]: { linkPromptDismissed: true } } }]);
});

it("reports what could not be read", async () => {
  const view = render({
    answers: {
      "users.channelIdentity": () => {
        throw new Error("Identity unavailable");
      },
    },
  });
  await waitForSettled(() =>
    expect(view.element.querySelector('.settings-row[role="alert"]')?.textContent).toContain(
      "Identity unavailable",
    ),
  );
  expect(view.element.textContent).not.toContain("No linked chat accounts");
});

it("stays away without permission to read, and stops with the page", () => {
  const view = render({ scopes: [] });
  expect(view.element.querySelector(".settings-section")).toBeNull();
  expect(view.request).not.toHaveBeenCalled();
  view.fixture.destroy();
  expect(view.element.textContent).toBe("");
});
