import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { RecoveryKitDetails } from "@ui/lib/openclaw-id/kit-export.ts";
import { createOpenClawIdCeremony } from "@ui/lib/openclaw-id/link.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { openClawIdPage } from "../../account/testing/dialog-fixture";
import { RecoveryKit } from "./recovery-kit";

const kit = signal<RecoveryKitDetails | null>(null);
const email = signal<string | null>(null);
const continued = vi.fn();
const saved = vi.fn();

@Component({
  imports: [RecoveryKit],
  template: `
    @if (kit(); as details) {
      <app-recovery-kit
        [details]="details"
        [accountEmail]="email()"
        [saved]="false"
        (savedChange)="saved($event)"
        (continued)="continued()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Page {
  protected readonly kit = kit;
  protected readonly email = email;
  protected readonly saved = saved;
  protected readonly continued = continued;
}

type SaveRequest = {
  title: string;
  fields: { autocomplete: string; value: string }[];
  notes: string;
  urls: string[];
};

function decode(value: string): SaveRequest {
  const bytes = Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
  // SAFETY: the package encodes this shape.
  return JSON.parse(new TextDecoder().decode(bytes)) as SaveRequest;
}

async function mountKit(accountEmail: string | null = "owner@example.test") {
  const ceremony = createOpenClawIdCeremony();
  const created = await ceremony.createKit();
  ceremony.discard();
  kit.set({
    kit: created,
    hostname: "demo-e61zr.claws.test",
    owner: null,
    createdAt: new Date(),
  });
  email.set(accountEmail);
  continued.mockReset();
  saved.mockReset();
  const added = vi.fn();
  const logged = (["error", "warn", "info", "log"] as const).map((name) => vi.spyOn(console, name));
  document.addEventListener("OPButtonAdded", added);
  onTestFinished(() => {
    document.removeEventListener("OPButtonAdded", added);
    vi.restoreAllMocks();
  });
  const page = await openClawIdPage();
  const fixture = TestBed.createComponent(Page);
  document.body.append(fixture.nativeElement);
  await page.settle();
  const element = document.querySelector("onepassword-save-button")!;
  return {
    ...page,
    kit: created,
    added,
    logged,
    element,
    button: element.shadowRoot!.querySelector<HTMLButtonElement>("[data-onepassword-save-button]")!,
    block: document.querySelector<HTMLElement>("app-onepassword-kit-save")!,
  };
}

// Port of ui/src/components/openclaw-id/onepassword-kit-save.browser.test.tsx.
describe("OnePasswordKitSave", () => {
  it("offers the official login save only when enabled, without confirming or submitting", async () => {
    const { kit: created, added, logged, element, button, block, settle } = await mountKit();
    expect(element.getAttribute("data-onepassword-type")).toBe("login");
    expect(button.textContent?.trim()).toBe("Save in 1Password");
    expect(button.disabled).toBe(true);
    expect(block.hidden).toBe(true);
    expect(added).toHaveBeenCalledOnce();
    const payload = decode(button.value);
    expect(payload.title).toBe("OpenClaw recovery kit · demo");
    expect(payload.urls).toEqual(["https://demo-e61zr.claws.test"]);
    expect(payload.fields.map(({ autocomplete }) => autocomplete)).toEqual([
      "username",
      "new-password",
    ]);
    expect(payload.fields[0]?.value).toBe("owner@example.test");
    expect(payload.fields[1]?.value === created.text).toBe(true);
    expect(payload.notes).toContain("https://demo-e61zr.claws.test");
    expect(payload.notes).toContain(created.rootFingerprint);
    expect(payload.notes).toContain("Set up this browser");

    button.disabled = false;
    await settle();
    await vi.waitFor(() => expect(block.hidden).toBe(false));
    expect(block.textContent).toContain("Other ways to save your kit are below.");
    button.click();
    await settle();
    expect(saved).not.toHaveBeenCalled();
    expect(continued).not.toHaveBeenCalled();
    expect(document.querySelector("form input[autocomplete='new-password']")).not.toBeNull();

    button.disabled = true;
    await vi.waitFor(() => expect(block.hidden).toBe(true));

    kit.set(null);
    await settle();
    expect(element.isConnected).toBe(false);
    expect(element.hasAttribute("value")).toBe(false);
    expect(button.value).toBe("");
    expect(button.disabled).toBe(true);
    for (const log of logged) {
      expect(log).not.toHaveBeenCalled();
    }
  });

  it("names the kit where no account is known, and stays outside the form", async () => {
    const { button, element } = await mountKit(null);
    expect(decode(button.value).fields[0]?.value).toBe("OpenClaw recovery kit · demo");
    expect(element.closest("form")).toBeNull();
    kit.set(null);
  });
});
