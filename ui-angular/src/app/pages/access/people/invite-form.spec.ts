import { signal } from "@angular/core";
import type { Role } from "@ui/pages/access/types.ts";
import { describe, expect, it, vi } from "vitest";
import { linked, role } from "../testing/access-fixtures";
import { createHost, fill, mountAccess, text } from "../testing/access-harness";
import { InviteForm } from "./invite-form";
import { PeopleMotion } from "./people-motion";
import type { SandboxSetup } from "./people.state";

/** Port of sandbox-role-notice.test.tsx and the form tests of people-page.test.tsx. */

type Readiness = Extract<Role, { defined: true }>["sandbox"];

const guest = (sandbox?: Readiness): Role =>
  role("guest", { sessions: "view", requiresSandbox: true, ...(sandbox ? { sandbox } : {}) });

async function open(inputs: Record<string, unknown> = {}) {
  const create = vi.fn(async (email: string) => ({
    inviteId: "invite-friend",
    email,
    url: "https://example.test/#synthetic-invite",
    expiresAt: 1_800_600_000,
  }));
  const page = await mountAccess(
    InviteForm,
    createHost(() => undefined),
    { roles: linked("").link.roles, create, ...inputs },
    [PeopleMotion],
  );
  return {
    ...page,
    create,
    email: () => page.find<HTMLElementTagNameMap["cds-text-input"]>(".ocid-access__email")!,
  };
}

describe("InviteForm", () => {
  it("says what an invitation gives, and forgets the link afterwards", async () => {
    const page = await open();
    expect(page.text()).toContain("The link expires in 7 days.");
    expect(page.text()).toContain("Invites cannot grant owner access.");
    const options = page.rolePicker().options();
    expect(options.find((option) => option.value === "operator")).toMatchObject({
      label: "Operator",
      description:
        "Read and change other people's sessions · Sandbox follows agent settings · No administrator access",
    });
    expect(options.some((option) => option.value === "owner")).toBe(false);
    fill(page.email(), "Friend@Example.test ");
    page.rolePicker().valueChange.emit("viewer");
    await page.settled();
    page.press("Create invite link");
    await page.waitFor(() => expect(page.text()).toContain("Send this link privately."));
    expect(page.text()).toContain(
      "Anyone with it can request access, but only you can approve them.",
    );
    expect(page.create).toHaveBeenCalledExactlyOnceWith(
      "friend@example.test",
      "viewer",
      false,
      undefined,
    );
    expect(page.find("form")).toBeNull();
    expect(page.text()).toContain("Viewer invite · expires");
    expect(document.activeElement).toBe(page.button("Invite someone"));
    // jsdom does not hand the focus on into a shadow root.
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    page.press("Invite someone");
    await page.settled();
    expect(page.email().value).toBe("");
    expect(focus.mock.contexts).toContain(page.email());
    focus.mockRestore();
    expect(page.rolePicker().value()).toBe("operator");
    expect(page.root.innerHTML).not.toContain("synthetic-invite");
  });

  it("copies the link and says so", async () => {
    const page = await open();
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    fill(page.email(), "friend@example.test");
    await page.settled();
    page.press("Create invite link");
    await page.waitFor(() => expect(page.button("Copy link")).toBeDefined());
    page.press("Copy link");
    await page.waitFor(() => expect(page.button("Copied")).toBeDefined());
    expect(writeText).toHaveBeenCalledExactlyOnceWith("https://example.test/#synthetic-invite");
  });

  it("submits with Enter in the address, but not while it is composed or wrong", async () => {
    const page = await open();
    const enter = (isComposing = false) => {
      const input = page.email().shadowRoot!.querySelector("input")!;
      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          composed: true,
          cancelable: true,
          isComposing,
        }),
      );
    };
    fill(page.email(), "friend");
    await page.settled();
    enter();
    fill(page.email(), "friend@example.test");
    await page.settled();
    enter(true);
    expect(page.create).not.toHaveBeenCalled();
    enter();
    expect(page.create).toHaveBeenCalledOnce();
  });

  it("does not move the focus when an invite is ready after the page has gone", async () => {
    const page = await open();
    const next = document.body.appendChild(document.createElement("button"));
    fill(page.email(), "friend@example.test");
    await page.settled();
    page.press("Create invite link");
    expect(page.create).toHaveBeenCalledOnce();
    page.destroy();
    next.focus();
    await Promise.resolve();
    await Promise.resolve();
    expect(document.activeElement).toBe(next);
  });

  it("blocks a role whose sandbox cannot start and offers to ask OpenClaw", async () => {
    const status = signal<"idle" | "asking" | "asked" | "failed">("idle");
    const setup = { status, ask: vi.fn(), checkAgain: vi.fn() } satisfies SandboxSetup;
    const missing: Readiness = {
      ready: false,
      reason: "image_missing",
      backend: "docker",
      image: "openclaw-sandbox:trixie-slim",
      doctorBuilds: true,
    };
    const page = await open({ roles: [role("operator"), guest(missing)], sandboxSetup: setup });
    const readiness = (next?: Readiness) => page.set("roles", [role("operator"), guest(next)]);
    const notice = () => page.find(".ocid-access__role-notice[role=status]");
    expect(text(notice())).toContain(
      "The guest role needs a sandbox. The image this role needs to start its sandbox is missing.",
    );
    expect(text(notice())).not.toMatch(/openclaw (doctor|config)|--fix|docker build/u);
    page.press("Ask OpenClaw to set it up");
    expect(setup.ask).toHaveBeenCalledWith([expect.objectContaining({ name: "guest" })]);
    status.set("asking");
    await page.settled();
    page.press("Ask OpenClaw to set it up");
    expect(setup.ask).toHaveBeenCalledOnce();
    status.set("asked");
    await page.settled();
    expect(text(notice())).toContain("OpenClaw is working on this in the chat beside this page");
    page.press("Check again");
    expect(setup.checkAgain).toHaveBeenCalledOnce();
    status.set("idle");
    await page.settled();

    const picker = page.rolePicker();
    const option = () => picker.options().find((entry) => entry.value === "guest");
    expect(option()).toMatchObject({
      disabled: true,
      description: expect.stringContaining("Required sandbox unavailable"),
    });
    picker.valueChange.emit("guest");
    await page.settled();
    expect(picker.value()).toBe("operator");

    await readiness({ ready: false, reason: "engine_unavailable", backend: "podman" });
    expect(text(notice())).toContain("OpenClaw can’t check this role’s sandbox with Podman.");
    await readiness({ ready: true });
    expect(notice()).toBeNull();
    expect(option()?.disabled).toBe(false);
    picker.valueChange.emit("guest");
    fill(page.email(), "guest@example.test");
    await page.settled();
    expect(picker.value()).toBe("guest");
    expect(page.button("Create invite link")?.disabled).toBe(false);

    await readiness({ ready: false, reason: "engine_unavailable", backend: "docker" });
    expect(picker.value()).toBe("guest");
    expect(page.button("Create invite link")?.disabled).toBe(true);
    await readiness({ ready: null, backend: "ssh" });
    expect(notice()).toBeNull();
    await readiness();
    expect(notice()).toBeNull();
    expect(picker.value()).toBe("guest");
  });

  it("creates nothing while every role waits for its sandbox", async () => {
    const page = await open({
      roles: [guest({ ready: false, reason: "engine_unavailable", backend: "docker" })],
    });
    expect(page.rolePicker().disabled()).toBe(true);
    expect(page.button("Create invite link")?.disabled).toBe(true);
    expect(page.text()).toContain("OpenClaw can’t check this role’s sandbox with Docker.");
    expect(page.button("Ask OpenClaw to set it up")).toBeUndefined();
  });
});
