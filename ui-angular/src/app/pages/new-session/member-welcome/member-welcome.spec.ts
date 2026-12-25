import { Component, inject, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createCardsContext } from "../../../shared/cards/testing/cards-context";
import { createMemberWelcomeSlot } from "./slot";
import { MemberWelcomeStep } from "./member-welcome-step";

afterEach(() => localStorage.clear());

@Component({
  imports: [MemberWelcomeStep],
  template: `
    @if (shown() && slot.due(); as due) {
      <app-member-welcome-step [due]="due" [answer]="slot.answer" />
    }
  `,
})
class Host {
  readonly shown = signal(true);
  readonly slot = createMemberWelcomeSlot(inject(APPLICATION_CONTEXT));
}

async function mount({
  enabled = true,
  uploads = true,
  answer = async () => ({}) as unknown,
} = {}) {
  const request = vi.fn(async (method: string, _params: unknown) => {
    switch (method) {
      case "openclawId.status":
        return {
          link: { linked: true, hostname: "harbor-a1b2.claws.example.test" },
          connection: {
            kind: "member",
            role: "operator",
            accountId: "acct-sam",
            email: "sam.rivera@example.test",
            displayName: "sam.rivera",
            invitedBy: { name: "Demo owner", email: null },
          },
        };
      case "users.prefs.get":
        return { status: "ok", entries: {} };
      case "users.setDisplayName":
        return answer();
      default:
        return {};
    }
  });
  const app = createCardsContext({ request });
  const updateSelfUser = vi.fn();
  Object.assign(app.gateway, { updateSelfUser });
  const config = {
    current: { openclawIdEnabled: enabled, uploadsEnabled: uploads },
    subscribe: () => () => undefined,
  };
  const context = Object.assign(app.context, { config }) as ApplicationContext;
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: context }],
  });
  const fixture = TestBed.createComponent(Host);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
  });
  const eventually = (check: () => void) =>
    vi.waitFor(() => {
      TestBed.tick();
      check();
    });
  const button = (name: string) =>
    [...root.querySelectorAll("button")].find((entry) => entry.textContent.trim() === name);
  TestBed.tick();
  return { button, eventually, host: fixture.componentInstance, request, root, updateSelfUser };
}

const calls = (request: { mock: { calls: unknown[][] } }, method: string) =>
  request.mock.calls.filter(([name]) => name === method).map(([, params]) => params);

function write(root: HTMLElement, value: string) {
  const field = root.querySelector<HTMLInputElement>("input[name=name]")!;
  field.value = value;
  field.dispatchEvent(new Event("input"));
  TestBed.tick();
  return field;
}

it("does not even ask while OpenClaw ID is off", async () => {
  const { host, request, root } = await mount({ enabled: false });
  await Promise.resolve();
  TestBed.tick();
  expect(request).not.toHaveBeenCalled();
  expect(host.slot.active()).toBe(false);
  expect(root.textContent.trim()).toBe("");
});

it("asks for the name first, again after a failure, and then for a photo", async () => {
  const answer = vi.fn(async (): Promise<unknown> => ({}));
  answer.mockRejectedValueOnce(new TypeError(""));
  const { button, eventually, host, request, root, updateSelfUser } = await mount({ answer });
  await eventually(() => expect(root.textContent).toContain("Welcome to harbor."));
  expect(host.slot.active()).toBe(true);
  expect(root.textContent).toContain("Demo owner invited you.");
  expect(root.textContent).toContain("You are signed in as sam.rivera@example.test.");
  expect(button("Continue")!.disabled).toBe(true);
  const field = write(root, "  Sam Rivera ");
  expect(document.activeElement).toBe(field);
  button("Continue")!.click();
  TestBed.tick();
  expect(button("Skip for now")!.disabled).toBe(true);
  await eventually(() => expect(root.querySelector("[role=alert]")).not.toBeNull());
  expect(field.value).toBe("  Sam Rivera ");
  expect(updateSelfUser).not.toHaveBeenCalled();
  button("Continue")!.click();
  await eventually(() =>
    expect(root.textContent).toContain("Nice to meet you, Sam Rivera. Want to add a photo?"),
  );
  expect(root.querySelector("[role=alert]")).toBeNull();
  expect(calls(request, "users.setDisplayName")[1]).toEqual({
    profileId: "profile-ada",
    displayName: "Sam Rivera",
  });
  expect(updateSelfUser).toHaveBeenCalledExactlyOnceWith({ name: "Sam Rivera" });

  const chooser = root.querySelector<HTMLInputElement>("input[type=file]")!;
  Object.defineProperty(chooser, "files", {
    value: [new File(["not an image"], "notes.txt", { type: "text/plain" })],
  });
  chooser.dispatchEvent(new Event("change"));
  await eventually(() =>
    expect(root.querySelector("[role=alert]")?.textContent).toContain("prepare that photo"),
  );
  expect(calls(request, "users.setAvatar")).toEqual([]);
  button("Not now")!.click();
  await eventually(() => expect(host.slot.active()).toBe(false));
  expect(root.querySelector("app-member-welcome-step")).toBeNull();
});

it("skips the photo where files cannot be uploaded, and keeps an answer that comes late", async () => {
  const saved = Promise.withResolvers<unknown>();
  const { button, eventually, host, request, root } = await mount({
    uploads: false,
    answer: () => saved.promise,
  });
  await eventually(() => expect(button("Continue")).toBeDefined());
  write(root, "Sam");
  button("Continue")!.click();
  host.shown.set(false);
  TestBed.tick();
  saved.resolve({});
  await eventually(() => expect(host.slot.active()).toBe(false));
  expect(calls(request, "users.prefs.set")).toHaveLength(1);
});
