import { TestBed } from "@angular/core/testing";
import { DialogService } from "../../core/dialogs/dialog.service";
import { SecretRevealService } from "../../core/dialogs/secret-reveal.service";
import { ShellHostsService, type ShellModal } from "./shell-hosts.service";
import { setupRoot, type RootFixtureOptions } from "./testing/root-fixture";

function setup(options: RootFixtureOptions = {}) {
  const fixture = setupRoot(options);
  const hosts = TestBed.inject(ShellHostsService);
  TestBed.tick();
  return {
    ...fixture,
    hosts,
    dialogs: TestBed.inject(DialogService),
    secrets: TestBed.inject(SecretRevealService),
    kinds: () => hosts.modals().map(({ kind }) => kind),
  };
}

const active = (hosts: ShellHostsService): ShellModal => {
  const modal = hosts.active();
  if (!modal) {
    throw new Error("Nothing is open.");
  }
  return modal;
};

const question = { title: "Delete?", message: "It is gone then.", confirmLabel: "Delete" };
const token = {
  title: "New token",
  message: "Store it.",
  secret: "secret-token",
  acknowledgeLabel: "Stored",
};

afterEach(() => document.body.replaceChildren());

describe("ShellHostsService", () => {
  it("lays what opened last on top, wherever it comes from", async () => {
    const { hosts, dialogs, secrets, signInDialog, kinds } = setup();
    expect(hosts.active()).toBeNull();
    signInDialog.set({ openedSignIn: false, checking: false, result: undefined });
    expect(kinds()).toEqual(["browser-sign-in"]);
    const answer = dialogs.confirm(question);
    expect(kinds()).toEqual(["browser-sign-in", "dialog"]);
    const [signIn] = hosts.modals();
    void secrets.show(token);
    signInDialog.set({ openedSignIn: true, checking: true, result: undefined });
    expect(kinds()).toEqual(["browser-sign-in", "dialog", "secret"]);
    expect(hosts.modals()[0]?.key).toBe(signIn?.key);
    expect(hosts.modals()[0]).toMatchObject({ signIn: { checking: true } });

    const dialog = hosts.modals()[1]!;
    expect(hosts.dismiss(dialog)).toBe(true);
    expect(await answer).toBe(false);
    expect(kinds()).toEqual(["browser-sign-in", "secret"]);
  });

  it("does not lose a secret by a dismissal", async () => {
    const { hosts, secrets } = setup();
    const stored = secrets.show(token);
    const modal = active(hosts);
    expect(hosts.dismiss(modal)).toBe(false);
    expect(hosts.secretDismissRefused()).toBe(true);
    const next = secrets.show({ ...token, secret: undefined });
    if (modal.kind === "secret") {
      hosts.acknowledgeSecret(modal);
      // A second click must not acknowledge the secret behind it.
      hosts.acknowledgeSecret(modal);
    }
    await stored;
    expect(hosts.secretDismissRefused()).toBe(false);
    expect(hosts.dismiss(modal)).toBe(true);
    const second = active(hosts);
    expect(second.key).not.toBe(modal.key);
    expect(hosts.dismiss(second)).toBe(true);
    await next;
    expect(hosts.active()).toBeNull();
  });

  it("asks before it connects to the gateway of a link", () => {
    const { hosts, runtime, connect } = setup({ pendingGateway: { token: "link-token" } });
    const modal = active(hosts);
    expect(modal).toMatchObject({
      kind: "gateway",
      confirmation: {
        currentUrl: "wss://saved.example",
        nextUrl: "wss://other.example:8443/gateway",
        confirmLabel: expect.stringContaining("other.example:8443"),
      },
    });
    if (modal.kind !== "gateway") {
      return;
    }
    // The host, the token of the link, and the credentials that stay with the current gateway.
    expect(modal.confirmation.notes).toHaveLength(3);
    expect(modal.confirmation.notes[2]).toContain("saved.example");
    expect(connect).not.toHaveBeenCalled();
    modal.confirmation.confirm();
    expect(runtime.confirmPendingGatewayConnection).toHaveBeenCalledOnce();
    expect(hosts.active()).toBeNull();
  });

  it("forgets the link when its question is dismissed", () => {
    const { hosts, runtime, connection } = setup({
      pendingGateway: { gatewayUrl: "wss://saved.example/?view=x" },
    });
    const modal = active(hosts);
    expect(modal).toMatchObject({ confirmation: { notes: [expect.any(String)] } });
    connection.gatewayUrl = " ";
    expect(hosts.dismiss(modal)).toBe(true);
    expect(runtime.cancelPendingGatewayConnection).toHaveBeenCalledOnce();
    expect(runtime.confirmPendingGatewayConnection).not.toHaveBeenCalled();
    expect(hosts.modals()).toEqual([]);
  });

  it("passes the buttons of the sign-in on", async () => {
    const { hosts, signInDialog, runtime } = setup();
    signInDialog.set({ openedSignIn: false, checking: false, result: undefined });
    await hosts.signIn();
    await hosts.checkSignIn();
    expect(runtime.browserSignIn.signIn).toHaveBeenCalledOnce();
    expect(runtime.browserSignIn.check).toHaveBeenCalledOnce();
    expect(hosts.dismiss(active(hosts))).toBe(true);
    expect(hosts.active()).toBeNull();
  });
});
