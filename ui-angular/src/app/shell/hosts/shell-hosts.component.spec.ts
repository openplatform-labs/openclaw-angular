import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { DialogService } from "../../core/dialogs/dialog.service";
import { SecretRevealService } from "../../core/dialogs/secret-reveal.service";
import {
  button,
  installDialogDom,
  nativeDialog,
  openModals,
  press,
} from "../../shared/dialogs/testing/dialog-dom";
import { setupRoot, type RootFixtureOptions } from "../root/testing/root-fixture";
import { ShellHosts } from "./shell-hosts.component";
import { SURFACE_VIEWS } from "./shell-surface.component";

let dom: ReturnType<typeof installDialogDom>;

beforeEach(() => {
  dom = installDialogDom();
});
afterEach(() => dom.restore());

async function render(options: RootFixtureOptions = {}, prepare = () => {}) {
  const root = setupRoot(options);
  prepare();
  const trigger = document.createElement("button");
  document.body.append(trigger);
  trigger.focus();
  const fixture: ComponentFixture<ShellHosts> = TestBed.createComponent(ShellHosts);
  const element: HTMLElement = fixture.nativeElement;
  document.body.append(element);
  const settle = async () => {
    // Once for a view that loads, and once for the Carbon elements in it.
    for (let round = 0; round < 2; round += 1) {
      await fixture.whenStable();
      await vi.dynamicImportSettled();
      await fixture.whenStable();
      await dom.completeFrames();
    }
  };
  await settle();
  return { ...root, trigger, element, settle };
}

const onlyModal = () => {
  const [modal, ...others] = openModals();
  expect(others).toEqual([]);
  if (!modal) {
    throw new Error("No dialog is open.");
  }
  return modal;
};
const words = (element: Element) => element.textContent?.replace(/\s+/gu, " ").trim();

describe("questions of the application", () => {
  it("asks before it deletes, and passes the answer on", async () => {
    const { settle, trigger } = await render();
    const dialogs = TestBed.inject(DialogService);
    const ask = () =>
      dialogs.confirm({
        title: "Delete this session?",
        message: "Its messages are gone then.",
        confirmLabel: "Delete",
        danger: true,
      });

    const deleted = ask();
    await settle();
    expect(nativeDialog(onlyModal()).open).toBe(true);
    expect(words(onlyModal())).toContain("Delete this session?");
    button("Delete").click();
    await expect(deleted).resolves.toBe(true);
    await settle();
    expect(openModals()).toEqual([]);
    expect(document.activeElement).toBe(trigger);

    const kept = ask();
    await settle();
    press("Escape", document.body);
    await expect(kept).resolves.toBe(false);
  });

  it("shows a secret once", async () => {
    const { settle, trigger } = await render();
    const stored = TestBed.inject(SecretRevealService).show({
      title: "New token",
      message: "Copy it.",
      secret: "example-secret",
      acknowledgeLabel: "Stored",
    });
    await settle();
    expect(onlyModal().getAttribute("label") ?? words(onlyModal())).toContain("New token");
    button("Stored").click();
    await stored;
    await settle();
    expect(document.body.innerHTML).not.toContain("example-secret");
    expect(openModals()).toEqual([]);
    expect(document.activeElement).toBe(trigger);
  });
});

describe("gateway of a link", () => {
  const link = { pendingGateway: { token: "link-token" } };

  it("names both gateways and what the link carries, but not its token", async () => {
    const { connect, trigger } = await render(link);
    const modal = onlyModal();
    expect(nativeDialog(modal).getAttribute("aria-label")).toBe("Switch to a different Gateway?");
    expect([...modal.querySelectorAll("code")].map(words)).toEqual([
      "wss://saved.example",
      "wss://other.example:8443/gateway",
    ]);
    expect(words(modal)).toContain("This link includes a token for that Gateway.");
    expect(words(modal)).toContain("Your saved sign-in for saved.example stays here");
    expect(document.body.innerHTML).not.toContain("link-token");
    expect(connect).not.toHaveBeenCalled();
    // Enter must not switch by accident.
    expect(document.activeElement).not.toBe(trigger);
    expect(document.activeElement?.closest("cds-button")).toBeNull();
  });

  it("switches after the confirmation alone", async () => {
    const { runtime, settle } = await render(link);
    button("Switch to other.example:8443").click();
    await settle();
    expect(runtime.confirmPendingGatewayConnection).toHaveBeenCalledOnce();
    expect(runtime.cancelPendingGatewayConnection).not.toHaveBeenCalled();
    expect(openModals()).toEqual([]);
  });

  it.each([
    ["its button", () => button("Keep current Gateway").click()],
    ["Escape", () => void press("Escape", document.body)],
    ["the close button", () => document.querySelector<HTMLElement>(".oc-dialog__close")!.click()],
  ])("stays with the current one after %s", async (_name, leave) => {
    const { runtime, settle, trigger } = await render(link);
    leave();
    await settle();
    expect(runtime.cancelPendingGatewayConnection).toHaveBeenCalledOnce();
    expect(runtime.confirmPendingGatewayConnection).not.toHaveBeenCalled();
    expect(openModals()).toEqual([]);
    expect(document.activeElement).toBe(trigger);
  });

  it("offers to load the question again, or to stay, when its code is missing", async () => {
    const load = vi
      .fn(async () => (await import("./gateway-confirmation-dialog")).GatewayConfirmationDialog)
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("offline"));
    const { element, runtime, settle } = await render(link, () =>
      TestBed.overrideProvider(SURFACE_VIEWS, { useValue: { gateway: load } }),
    );
    expect(openModals()).toEqual([]);
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      "Switch to a different Gateway?",
    );
    button("Retry").click();
    await settle();
    expect(element.querySelector('[role="alert"]')).not.toBeNull();
    button("Retry").click();
    await settle();
    expect(element.querySelector('[role="alert"]')).toBeNull();
    expect(onlyModal().querySelectorAll("code")).toHaveLength(2);
    expect(runtime.cancelPendingGatewayConnection).not.toHaveBeenCalled();
  });

  it("stays with the current gateway when the failed question is closed", async () => {
    const { element, runtime, settle } = await render(link, () =>
      TestBed.overrideProvider(SURFACE_VIEWS, {
        useValue: { gateway: () => Promise.reject(new Error("offline")) },
      }),
    );
    button("Close").click();
    await settle();
    expect(runtime.cancelPendingGatewayConnection).toHaveBeenCalledOnce();
    expect(element.querySelector('[role="alert"]')).toBeNull();
  });
});

describe("sign-in of a proxy", () => {
  it("offers the check once the sign-in was opened, and says how it went", async () => {
    const { runtime, signInDialog, settle } = await render();
    signInDialog.set({ openedSignIn: false, checking: false, result: undefined });
    await settle();
    const modal = onlyModal();
    const status = () => words(modal.querySelector('[role="status"]')!);
    const buttons = () => [...modal.querySelectorAll("cds-button")].map(words);
    expect(status()).toBe("");
    expect(buttons()).toEqual(["Not now", "Sign in"]);
    button("Sign in").click();
    expect(runtime.browserSignIn.signIn).toHaveBeenCalledOnce();

    signInDialog.set({ openedSignIn: true, checking: false, result: undefined });
    await settle();
    expect(onlyModal()).toBe(modal);
    expect(words(modal)).toContain("Finish signing in in the new tab");
    expect(buttons()).toEqual(["Not now", "Check again", "Sign in"]);
    button("Check again").click();
    expect(runtime.browserSignIn.check).toHaveBeenCalledOnce();

    signInDialog.set({ openedSignIn: true, checking: true, result: undefined });
    await settle();
    expect(status()).toBe("Checking access…");
    expect(button("Check again")).toHaveProperty("disabled", true);
    signInDialog.set({ openedSignIn: true, checking: false, result: "sign-in" });
    await settle();
    expect(status()).toContain("Sign-in is still required.");
    signInDialog.set({ openedSignIn: true, checking: false, result: "unavailable" });
    await settle();
    expect(status()).toContain("Couldn’t verify access.");
    expect(button("Check again")).toHaveProperty("disabled", false);
  });

  it("keeps the keyboard at the check when its button was disabled", async () => {
    const { signInDialog, settle } = await render();
    signInDialog.set({ openedSignIn: true, checking: true, result: undefined });
    await settle();
    const focused = vi.spyOn(button("Check again"), "focus");
    // What a browser does with the focus of a button that gets disabled.
    (document.activeElement as HTMLElement).blur();
    signInDialog.set({ openedSignIn: true, checking: false, result: "sign-in" });
    await settle();
    expect(focused).toHaveBeenCalledOnce();
  });

  it("closes with Escape", async () => {
    const { runtime, signInDialog, settle, trigger } = await render();
    signInDialog.set({ openedSignIn: false, checking: false, result: undefined });
    await settle();
    press("Escape", document.body);
    await settle();
    expect(runtime.browserSignIn.dismiss).toHaveBeenCalledOnce();
    expect(openModals()).toEqual([]);
    expect(document.activeElement).toBe(trigger);
  });
});
