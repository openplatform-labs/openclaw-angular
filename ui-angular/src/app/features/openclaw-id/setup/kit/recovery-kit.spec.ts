import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  decodeKit,
  deriveRootSigner,
  formatEd25519PublicKey,
} from "@openclaw/openclaw-id-protocol";
import type { RecoveryKitDetails } from "@ui/lib/openclaw-id/kit-export.ts";
import { createOpenClawIdCeremony } from "@ui/lib/openclaw-id/link.ts";
import { describe, expect, it, vi } from "vitest";
import { button } from "../../../../shared/dialogs/testing/dialog-dom";
import { openClawIdPage, watchClipboard } from "../../account/testing/dialog-fixture";
import { checkboxes, toggle } from "../../people/testing/controls";
import { watchDownloads } from "../testing/remote-setup-fixture";
import { RecoveryKit } from "./recovery-kit";

const shown = signal(true);
const kit = signal<RecoveryKitDetails | null>(null);
const email = signal<string | null>(null);
const continued = vi.fn();

@Component({
  imports: [RecoveryKit],
  template: `
    @let details = kit();
    @if (shown() && details) {
      <app-recovery-kit
        [details]="details"
        [accountEmail]="email()"
        [(saved)]="saved"
        (continued)="continued()"
      />
      <button type="submit" form="openclaw-recovery-kit" [disabled]="!saved()">Continue</button>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Page {
  protected readonly shown = shown;
  protected readonly kit = kit;
  protected readonly email = email;
  protected readonly saved = signal(false);
  protected readonly continued = continued;
}

async function mountKit(accountEmail: string | null = "owner@example.test") {
  const ceremony = createOpenClawIdCeremony();
  const created = await ceremony.createKit();
  ceremony.discard();
  shown.set(true);
  kit.set({
    kit: created,
    hostname: "demo-e61zr.claws.test",
    owner: "Example owner",
    createdAt: new Date(),
  });
  email.set(accountEmail);
  continued.mockReset();
  const page = await openClawIdPage();
  const fixture = TestBed.createComponent(Page);
  document.body.append(fixture.nativeElement);
  await page.settle();
  const form = document.querySelector("form")!;
  return {
    ...page,
    kit: created,
    form,
    username: form.querySelector<HTMLInputElement>('[autocomplete="username"]')!,
    password: form.querySelector<HTMLInputElement>('[autocomplete="new-password"]')!,
    async save() {
      toggle(checkboxes()[0]);
      await page.settle();
    },
    async unmount() {
      shown.set(false);
      TestBed.tick();
    },
  };
}

/** Lets a message that was posted before now arrive. */
const nextMessage = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.addEventListener("message", () => {
      port1.close();
      port2.close();
      resolve();
    });
    port1.start();
    port2.postMessage(null);
  });

// Port of ui/src/components/openclaw-id/recovery-kit-form.test.tsx.
describe("RecoveryKit", () => {
  it("uses native credential semantics and the exact importable code, not the export document", async () => {
    const view = await mountKit();
    expect(view.form.id).toBe("openclaw-recovery-kit");
    expect(view.form.name).toBe("openclaw-recovery-kit");
    expect(view.username.name).toBe("username");
    expect(view.username.value).toBe("owner@example.test");
    expect(view.username.readOnly).toBe(true);
    expect(view.password.name).toBe("password");
    expect(view.password.type).toBe("password");
    expect(view.password.readOnly).toBe(true);
    expect(view.password.value === view.kit.text).toBe(true);
    const secret = await decodeKit(view.password.value);
    const root = await deriveRootSigner(secret);
    secret.fill(0);
    expect(formatEd25519PublicKey(root.publicKey)).toBe(view.kit.rootPub);
    expect(continued).not.toHaveBeenCalled();
    expect(button("Continue").hasAttribute("disabled")).toBe(true);
  });

  it("reveals only on request, keeps confirmation explicit and continues once through submit", async () => {
    const view = await mountKit(null);
    expect(view.username.value).toBe("OpenClaw recovery kit · demo");
    await view.click("Show");
    expect(view.password.type).toBe("text");
    expect(view.password.value === view.kit.text).toBe(true);
    await view.click("Hide");
    expect(view.password.type).toBe("password");
    view.form.requestSubmit();
    await nextMessage();
    expect(continued).not.toHaveBeenCalled();
    await view.save();
    expect(continued).not.toHaveBeenCalled();
    const submit = vi.fn((event: SubmitEvent) => ({
      prevented: event.defaultPrevented,
      exactCode: view.password.value === view.kit.text,
    }));
    view.form.addEventListener("submit", submit);
    await view.click("Continue");
    expect(submit).toHaveBeenCalledOnce();
    expect(submit.mock.results[0]?.value).toEqual({ prevented: true, exactCode: true });
    await vi.waitFor(() => expect(continued).toHaveBeenCalledOnce());
    view.form.requestSubmit();
    await nextMessage();
    expect(continued).toHaveBeenCalledOnce();
  });

  it("cancels a queued continuation if the kit is discarded during submit", async () => {
    const view = await mountKit();
    await view.save();
    view.form.addEventListener("submit", () => void view.unmount(), { once: true });
    button("Continue").click();
    await nextMessage();
    expect(continued).not.toHaveBeenCalled();
    expect(view.password.value).toBe("");
  });

  it("clears both retained input nodes when the kit is discarded", async () => {
    const view = await mountKit();
    await view.click("Show");
    await view.unmount();
    for (const input of [view.username, view.password]) {
      expect(input.value).toBe("");
      expect(input.defaultValue).toBe("");
    }
    expect(view.password.type).toBe("password");
    view.form.requestSubmit();
    await nextMessage();
    expect(continued).not.toHaveBeenCalled();
  });

  it("saves, copies and prints the kit, and says when it cannot", async () => {
    const view = await mountKit();
    const files = watchDownloads();
    await view.click("Download as text file");
    expect(files.map(({ name }) => name)).toEqual(["openclaw-recovery-kit.txt"]);
    expect((await files[0]!.text).includes(view.kit.text)).toBe(true);
    const copied = watchClipboard();
    await view.click("Copy");
    expect(copied.length === 1 && copied[0] === view.kit.text).toBe(true);
    vi.spyOn(window, "open").mockReturnValue(null);
    await view.click("Print or save as PDF");
    expect(view.toasts().map(({ severity }) => severity)).toEqual(["error"]);
    vi.restoreAllMocks();
  });
});
