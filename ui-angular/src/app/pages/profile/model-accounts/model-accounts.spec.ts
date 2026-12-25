import { ChangeDetectionStrategy, Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type {
  UserModelAccount,
  UsersAuthConnectStatusResult,
  WizardStep,
} from "@openclaw/gateway-protocol";
import { i18n, t } from "@ui/i18n/index.ts";
import { beforeAll, beforeEach, expect, it } from "vitest";
import { innerInput, type } from "../../../features/github-connections/testing/view-queries";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import {
  overlaySettled,
  prepareJsdomForPopovers,
} from "../../../shared/floating/testing/popover-dom";
import { delegateCarbonFocus } from "../../../shared/model/testing/carbon-fields";
import { provideProfileIdentity } from "../state/identity.store";
import { profileHello } from "../state/testing/profile-fixture";
import { openProfile, type OpenOptions } from "../testing/open-profile";
import { ModelAccounts } from "./model-accounts";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeAll(() => delegateCarbonFocus());
beforeEach(() => i18n.setLocale("en"));

/** Knows whose accounts they are, as the profile page does. */
@Component({
  selector: "app-model-accounts-host",
  imports: [ModelAccounts],
  template: `<openclaw-model-accounts />`,
  providers: [provideProfileIdentity()],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {}

const copy = (key: string) => t(`profilePage.modelAccounts.${key}`);
const personal: UserModelAccount = {
  authProfileId: "openai:personal",
  provider: "openai",
  label: "Ada · Personal workspace",
  authType: "oauth",
  selected: true,
};
const work = { ...personal, authProfileId: "openai:work", label: "Work", selected: false };
const catalog = {
  providers: [
    { id: "openai", label: "OpenAI", methods: [{ id: "browser", label: "Browser sign-in" }] },
    { id: "xai", label: "Grok", methods: [{ id: "api-key", label: "API key" }] },
  ],
};
const redirect: WizardStep = {
  id: "redirect-1",
  type: "text",
  message: "Paste the redirect URL or wait for sign-in to finish.",
  externalUrl: "https://auth.openai.com/oauth/authorize?state=1",
};
const inventory = (accounts: UserModelAccount[]) => ({
  profileId: "profile-1",
  accounts,
  links: accounts
    .filter(({ selected }) => selected)
    .map(({ provider, authProfileId }) => ({ provider, authProfileId, updatedAt: 1 })),
});

async function open({
  accounts = [],
  step = redirect,
  scopes = ["operator.write"],
  ...options
}: OpenOptions & { accounts?: UserModelAccount[]; step?: WizardStep; scopes?: string[] } = {}) {
  let listed = accounts;
  const page = openProfile({
    component: Host,
    ...options,
    snapshot: { hello: profileHello(scopes), ...options.snapshot },
    handlers: {
      "users.listModelAccounts": () => inventory(listed),
      "users.authConnect.catalog": () => catalog,
      "users.authConnect.start": () => ({
        connectId: "connect-1",
        expiresAtMs: Date.now() + 60_000,
      }),
      "users.authConnect.status": () => ({ status: "pending", step }),
      ...options.handlers,
    },
  });
  const add = () => page.query<HTMLElement & { disabled: boolean }>(".profile-auth-add-account");
  const trigger = (picker: string) =>
    page.get<HTMLButtonElement>(`${picker} .picker-select__trigger`);
  const choose = async (picker: string, value: string) => {
    await page.settled(() => expect(trigger(picker).disabled).toBe(false));
    page.press(trigger(picker));
    await overlaySettled();
    await page.settled(() =>
      expect(document.querySelector(`[role="option"][data-value="${value}"]`)).not.toBeNull(),
    );
    page.press(document.querySelector<HTMLElement>(`[role="option"][data-value="${value}"]`)!);
    await overlaySettled();
    TestBed.tick();
  };
  return {
    ...page,
    add,
    trigger,
    choose,
    show: (next: UserModelAccount[]) => (listed = next),
    async openSignIn() {
      await page.settled(() => expect(add()?.disabled).toBe(false));
      page.press(add()!);
      await page.settled(() => expect(trigger(".profile-auth-provider").disabled).toBe(false));
    },
    async start(provider: string) {
      await page.settled(() => expect(trigger(".profile-auth-provider").disabled).toBe(false));
      await choose(".profile-auth-provider", provider);
      const start = page.get<HTMLElement & { disabled: boolean }>(".profile-auth-connect-start");
      await page.settled(() => expect(start.disabled).toBe(false));
      page.press(start);
      await page.settled(() => expect(page.query(".model-accounts-flow")).not.toBeNull());
    },
  };
}

it("explains the shared default, and gives the focus to the form and back", async () => {
  const page = await open();
  await page.settled(() =>
    expect(page.text()).toContain("New sessions use the shared default account."),
  );
  await page.openSignIn();
  expect(page.add()).toBeNull();
  expect(page.query(".profile-auth-link-input")).toBeNull();
  const group = page.get('[role="group"].model-account-sign-in');
  expect(group.getAttribute("aria-label")).toBe(copy("addAccount"));
  await page.settled(() => expect(document.activeElement).toBe(group));
  expect(page.text()).toContain("ws://gateway.example.test/control");
  page.press(page.get(".profile-auth-connect-cancel"));
  await page.settled(() => expect(document.activeElement).toBe(page.add()));
  expect(page.query(".model-account-sign-in")).toBeNull();
});

it.each([
  ["identity", { selfUser: null }],
  ["write", { hello: profileHello(["operator.read"]) }],
] as const)("says why accounts are out of reach: %s", async (reason, snapshot) => {
  const page = await open({ accounts: [personal], snapshot });
  await page.settled(() => expect(page.text()).toContain(copy(`unavailable.${reason}`)));
  expect(page.add()).toBeNull();
  expect(page.query(".profile-auth-account-picker")).toBeNull();
  page.press(page.button("Connection settings"));
  expect(page.navigate).toHaveBeenCalledWith("connection");
});

it("shows the choice at once and goes back when the gateway refuses", async () => {
  const answer = Promise.withResolvers<unknown>();
  const page = await open({
    accounts: [personal, work],
    handlers: { "users.selectModelAccount": () => answer.promise },
  });
  const picker = ".profile-auth-account-picker";
  await page.settled(() => expect(page.text(page.trigger(picker))).toContain(personal.label));
  expect(page.trigger(picker).getAttribute("aria-label") ?? page.text(page.get(picker))).toContain(
    "OpenAI",
  );
  await page.choose(picker, work.authProfileId);
  expect(page.calls("users.selectModelAccount")).toEqual([
    { profileId: "profile-1", authProfileId: work.authProfileId },
  ]);
  expect(page.text(page.trigger(picker))).toContain("Work");
  expect(page.get("openclaw-model-accounts").getAttribute("aria-busy")).toBe("true");
  answer.reject(new Error("The account store is read-only."));
  await page.settled(() => expect(page.text(page.trigger(picker))).toContain(personal.label));
  expect(page.text(page.get(".model-accounts-error"))).toContain("The account store is read-only.");
});

it("keeps the accounts but not the changes while the connection is away", async () => {
  const page = await open({ accounts: [personal] });
  await page.settled(() => expect(page.text()).toContain(personal.label));
  page.publish({ phase: "reconnecting" });
  expect(page.text()).toContain(copy("unavailable.disconnected"));
  expect(page.text(page.trigger(".profile-auth-account-picker"))).toContain(personal.label);
  expect(page.add()?.disabled).toBe(true);
});

it("adds an account through a secret step, and never keeps the secret", async () => {
  const added = {
    ...personal,
    authProfileId: "xai:personal",
    provider: "xai",
    label: "Ada · Grok",
  };
  const saving = Promise.withResolvers<void>();
  const invalid = "That answer is not valid. Check the sign-in instructions and try again.";
  const step: WizardStep = { id: "key", type: "text", title: "Grok API key", sensitive: true };
  const replies: UsersAuthConnectStatusResult[] = [{ status: "pending", step, error: invalid }];
  const page = await open({
    step,
    handlers: {
      "users.authConnect.answer": async () => {
        const reply = replies.shift();
        if (reply) return reply;
        await saving.promise;
        page.show([added]);
        return {
          status: "connected",
          authProfileId: added.authProfileId,
          links: [{ provider: "xai", authProfileId: added.authProfileId, updatedAt: 1 }],
        };
      },
    },
  });
  await page.openSignIn();
  await page.start("xai");
  expect(page.calls("users.authConnect.start")).toEqual([
    { profileId: "profile-1", provider: "xai", method: "api-key" },
  ]);
  await page.settled(() => expect(page.query("app-sensitive-input")).not.toBeNull());
  const secret = () => {
    const field = page.get("app-sensitive-input");
    return (field.querySelector("input") ??
      field
        .querySelector("cds-text-input")
        ?.shadowRoot?.querySelector("input")) as HTMLInputElement;
  };
  const send = async (value: string) => {
    type(secret(), value);
    TestBed.tick();
    const submit = page
      .all<HTMLElement & { disabled: boolean }>("app-step-controls :is(cds-button, button)")
      .find((button) => ["Continue", "Submit"].includes(page.text(button)))!;
    await page.settled(() => expect(submit.disabled).toBe(false));
    page.press(submit);
  };
  await send("invalid");
  await page.settled(() => expect(page.text()).toContain(invalid));
  await send("synthetic-grok-key");
  await page.settled(() => expect(page.calls("users.authConnect.answer")).toHaveLength(2));
  expect(secret()?.value ?? "").toBe("");
  saving.resolve();
  await page.settled(() => expect(page.text()).toContain(added.label));
  expect(page.query(".model-accounts-flow")).toBeNull();
  expect(page.element.innerHTML).not.toContain("synthetic-grok-key");
  expect(page.calls("users.authConnect.answer")).toEqual([
    { profileId: "profile-1", connectId: "connect-1", stepId: "key", value: "invalid" },
    { profileId: "profile-1", connectId: "connect-1", stepId: "key", value: "synthetic-grok-key" },
  ]);
});

it("ends an attempt only when the gateway has cancelled it", async () => {
  const cancelled = Promise.withResolvers<unknown>();
  const page = await open({
    handlers: { "users.authConnect.cancel": () => cancelled.promise },
  });
  await page.openSignIn();
  await page.start("openai");
  await page.settled(() => expect(page.text()).toContain(redirect.message!));
  const cancel = page.get<HTMLElement & { disabled: boolean }>(".profile-auth-connect-cancel");
  cancel.focus();
  page.press(cancel);
  expect(page.calls("users.authConnect.cancel")).toEqual([
    { profileId: "profile-1", connectId: "connect-1" },
  ]);
  expect(page.query(".model-accounts-flow")).not.toBeNull();
  cancelled.resolve({ status: "cancelled" });
  await page.settled(() => expect(page.query(".model-accounts-flow")).toBeNull());
  expect(page.text(page.get(".model-accounts-notice"))).toBe(copy("notices.cancelled"));
  expect(page.get(".model-accounts-notice").getAttribute("role")).toBe("status");
});

it("lets an admin link an account by its name, also with Enter", async () => {
  const page = await open({
    scopes: ["operator.write", "operator.admin"],
    handlers: {
      "users.linkAuthProfile": () => ({ links: [] }),
      "users.selectModelAccount": () => ({ links: [] }),
    },
  });
  await page.openSignIn();
  const field = page.get<HTMLElementTagNameMap["cds-text-input"]>(".profile-auth-link-input");
  const submit = page.get<HTMLElement & { disabled: boolean }>(".profile-auth-link-submit");
  expect(submit.disabled).toBe(true);
  await field.updateComplete;
  type(innerInput(field), "openai:shared");
  TestBed.tick();
  expect(submit.disabled).toBe(false);
  innerInput(field).dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true, composed: true, cancelable: true }),
  );
  await page.settled(() => expect(page.calls("users.linkAuthProfile")).toHaveLength(1));
  expect(page.calls("users.linkAuthProfile")).toEqual([
    { profileId: "profile-1", authProfileId: "openai:shared" },
  ]);
});
