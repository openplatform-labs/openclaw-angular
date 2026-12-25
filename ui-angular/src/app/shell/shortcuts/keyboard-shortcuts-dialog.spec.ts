import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ShellNewSessionHost } from "@ui/app/app-shell-new-session.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ChatSendShortcut } from "@ui/app/settings.ts";
import { ModalDialog } from "../../shared/dialogs/modal-dialog";
import { installDialogDom, nativeDialog, press } from "../../shared/dialogs/testing/dialog-dom";
import { requireElementTag } from "../frame/shell-elements";
import { KeyboardShortcutsDialog } from "./keyboard-shortcuts-dialog";
import type { KeyboardShortcutsDialogElement } from "./keyboard-shortcuts-dialog.element";

@Component({
  imports: [KeyboardShortcutsDialog, ModalDialog],
  template: `
    <openclaw-keyboard-shortcuts-dialog
      [sendShortcut]="sendShortcut()"
      [newSessionHost]="newSessionHost()"
    />
    @if (otherModal()) {
      <openclaw-modal-dialog id="other" label="Other"><button>Other</button></openclaw-modal-dialog>
    }
  `,
})
class Page {
  readonly sendShortcut = signal<ChatSendShortcut>("enter");
  readonly newSessionHost = signal<ShellNewSessionHost | undefined>(undefined);
  readonly otherModal = signal(false);
}

const background = "Start new session in background (from the new-session page)";
let dom: ReturnType<typeof installDialogDom>;

function mount(sendShortcut: ChatSendShortcut = "enter") {
  const fixture = TestBed.createComponent(Page);
  const page = fixture.componentInstance;
  page.sendShortcut.set(sendShortcut);
  document.body.append(fixture.nativeElement);
  TestBed.tick();
  const dialog = document.querySelector<KeyboardShortcutsDialogElement>(
    "openclaw-keyboard-shortcuts-dialog",
  )!;
  return {
    fixture,
    page,
    dialog,
    open(): void {
      dialog.toggle();
      TestBed.tick();
    },
    modal: () => dialog.querySelector("openclaw-modal-dialog"),
    labels: () =>
      [...dialog.querySelectorAll(".shortcut-row > span:first-child")].map(
        (label) => label.textContent,
      ),
    chips(label: string): (string | undefined)[] {
      const row = [...dialog.querySelectorAll(".shortcut-row")].find(
        (candidate) => candidate.firstElementChild?.textContent === label,
      );
      return [...(row?.querySelectorAll("kbd") ?? [])].map((key) => key.textContent?.trim());
    },
  };
}

beforeEach(() => {
  dom = installDialogDom();
});

afterEach(() => {
  TestBed.resetTestingModule();
  dom.restore();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("KeyboardShortcutsDialog", () => {
  it("is the element that the shell expects", () => {
    const { dialog } = mount();
    expect(() => requireElementTag("keyboardShortcuts", dialog)).not.toThrow();
    expect(dialog.isOpen).toBe(false);
  });

  it.each([
    ["Win32", "Ctrl", "Enter"],
    ["MacIntel", "⌘", "⏎"],
  ])("shows the groups and how to send on %s", (platform, modifier, enter) => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);
    const { page, dialog, open, chips, modal } = mount();
    open();
    expect(dialog.querySelector("h2")?.textContent).toBe("Keyboard shortcuts");
    expect(dialog.querySelectorAll("section")).toHaveLength(6);
    expect(chips("Send message")).toEqual([enter]);
    expect(chips("Start new session (from the new-session page)")).toEqual([enter]);
    expect(chips(background)).toEqual([modifier, enter]);
    expect(dialog.textContent).not.toContain("shortcutsOverlay.");

    page.sendShortcut.set("modifier-enter");
    TestBed.tick();
    expect(chips("Send message")).toEqual([modifier, enter]);
    expect(chips("Start new session (from the new-session page)")).toEqual([modifier, enter]);
    expect(chips(background)).toEqual([modifier, "⇧", enter]);

    dialog.querySelector<HTMLButtonElement>("button[aria-label='Close']")?.click();
    TestBed.tick();
    expect(dialog.isOpen).toBe(false);
    expect(modal()).toBeNull();
  });

  it("keeps mobile Return for a new line and omits submission shortcuts", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Android");
    vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux armv8l");
    const { open, chips, labels } = mount("modifier-enter");
    open();
    expect(chips("Insert new line")).toEqual(["Enter"]);
    for (const label of [
      "Send message",
      "Start a background session (in the command palette)",
      "Start new session (from the new-session page)",
      background,
      "Steer active response",
      "Save queued message",
    ]) {
      expect(labels()).not.toContain(label);
    }
  });

  it("closes on Escape and on its own shortcut", () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("Win32");
    const { dialog, open, modal } = mount();
    open();
    const cancellation = new CustomEvent("modal-cancel", { cancelable: true });
    modal()!.dispatchEvent(cancellation);
    expect(cancellation.defaultPrevented).toBe(true);
    expect(dialog.isOpen).toBe(false);
    TestBed.tick();

    open();
    expect(press("x", nativeDialog(modal()!)).defaultPrevented).toBe(false);
    expect(dialog.isOpen).toBe(true);
    const outside = vi.fn();
    document.addEventListener("keydown", outside);
    const event = new KeyboardEvent("keydown", {
      key: "/",
      code: "Slash",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    nativeDialog(modal()!).dispatchEvent(event);
    document.removeEventListener("keydown", outside);
    expect(event.defaultPrevented).toBe(true);
    // The shell would open it again.
    expect(outside).not.toHaveBeenCalled();
    expect(dialog.isOpen).toBe(false);
  });

  describe("the shortcut for a new session", () => {
    function setup(platform: string, native: boolean) {
      vi.stubGlobal("__OPENCLAW_NATIVE_WEB_CHROME__", native);
      vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);
      const openNewSession = vi.fn(() => {
        expect(document.openClawModalLayers?.size ?? 0).toBe(0);
      });
      const auth = { role: "operator", scopes: ["operator.write"] };
      const hello = { auth, features: { methods: ["sessions.create"] } };
      const context = () =>
        ({
          gateway: { snapshot: { client: {}, phase: "connected", hello } },
          agentSelection: { state: { selectedId: "research" } },
        }) as unknown as ApplicationContext;
      const host = {
        isConnected: true,
        context: context(),
        onboardingMode: false,
        pendingNativeNewSession: false,
        shellNavigation: { openNewSession },
      };
      const mounted = mount();
      mounted.page.newSessionHost.set(host);
      mounted.open();
      const key = (init: KeyboardEventInit = {}) => {
        const event = new KeyboardEvent("keydown", {
          metaKey: platform === "MacIntel",
          ctrlKey: platform !== "MacIntel",
          key: native ? "n" : "O",
          code: native ? "KeyN" : "KeyO",
          shiftKey: !native,
          bubbles: true,
          composed: true,
          cancelable: true,
          ...init,
        });
        nativeDialog(mounted.modal()!).dispatchEvent(event);
        return event;
      };
      return { ...mounted, auth, context, host, key, openNewSession };
    }

    it.each(
      ["MacIntel", "Win32", "Linux x86_64"].flatMap((platform) =>
        [false, true].map((native) => ({ platform, native })),
      ),
    )("works after the help closed: $platform/native=$native", ({ platform, native }) => {
      const { page, dialog, host, auth, key, chips, openNewSession } = setup(platform, native);
      const chord = [platform === "MacIntel" ? "⌘" : "Ctrl", ...(native ? ["N"] : ["⇧", "O"])];
      expect(chips("Open New Session")).toEqual(chord);
      page.sendShortcut.set("modifier-enter");
      TestBed.tick();
      expect(chips("Open New Session")).toEqual(chord);

      const blocked = () => {
        expect(key().defaultPrevented).toBe(false);
        expect(dialog.isOpen).toBe(true);
      };
      expect(key({ repeat: true }).defaultPrevented).toBe(false);
      page.otherModal.set(true);
      TestBed.tick();
      expect(nativeDialog(document.querySelector("#other")!).open).toBe(true);
      blocked();
      page.otherModal.set(false);
      page.newSessionHost.set(undefined);
      TestBed.tick();
      blocked();
      page.newSessionHost.set(host);
      auth.scopes = ["operator.read"];
      TestBed.tick();
      blocked();
      host.onboardingMode = true;
      auth.scopes = ["operator.sessions.write"];
      blocked();
      host.onboardingMode = false;
      expect(openNewSession).not.toHaveBeenCalled();
      expect(key().defaultPrevented).toBe(true);
      TestBed.tick();
      expect(dialog.isOpen).toBe(false);
      expect(openNewSession).toHaveBeenCalledExactlyOnceWith("research");
    });

    it.each(["another connection", "a removed shell", "a reopened list", "a removed list"])(
      "starts nothing for %s",
      (change) => {
        const { fixture, dialog, host, context, key, openNewSession } = setup("Win32", false);
        expect(key().defaultPrevented).toBe(true);
        if (change === "another connection") {
          host.context = context();
        } else if (change === "a removed shell") {
          host.isConnected = false;
        } else if (change === "a reopened list") {
          dialog.toggle();
        } else {
          fixture.destroy();
        }
        TestBed.tick();
        expect(openNewSession).not.toHaveBeenCalled();
      },
    );
  });
});
