import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { expect, it } from "vitest";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { renderPage } from "../floating/testing/fixture";
import { ParticipantAvatar } from "./participant-avatar";
import { createIdentityContext } from "./testing/identity-context";
import type { FacepileUser } from "./viewer-avatar";

const agent: FacepileUser = {
  id: "reviewer",
  identity: { type: "agent", id: "reviewer" },
  name: "Reviewer",
  watchedSessions: [],
};

@Component({
  imports: [ParticipantAvatar],
  template: `<openclaw-participant-avatar [user]="user()" [decorative]="decorative()" ring />`,
})
class Host {
  readonly user = signal(agent);
  readonly decorative = signal(false);
}

it("gives an agent its own avatar from the roster, and a person theirs", async () => {
  const { context } = createIdentityContext({
    agents: [{ id: "reviewer", identity: { emoji: "🦉" } }],
  });
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: context }],
  });
  const page = await renderPage(Host);
  const disc = () => page.get(".viewer-avatar");
  expect(page.get(".identity-avatar__text").dataset["avatar"]).toBe("🦉");
  expect(disc().getAttribute("aria-label")).toBe("Reviewer");
  expect(disc().classList.contains("viewer-avatar--ring")).toBe(true);
  // An unknown agent still has a face, and a decoration has no name.
  page.host.user.set({ ...agent, identity: { type: "agent", id: "gone" } });
  page.host.decorative.set(true);
  await page.settle();
  expect(disc().querySelector("svg")).not.toBeNull();
  expect([disc().getAttribute("aria-label"), disc().getAttribute("aria-hidden")]).toEqual([
    null,
    "true",
  ]);
  page.host.user.set({ id: "ada", name: "Ada", watchedSessions: [] });
  await page.settle();
  expect(page.root.querySelector(".identity-avatar--agent")).toBeNull();
  expect(page.get(".viewer-avatar__initials").textContent).toBe("A");
});
