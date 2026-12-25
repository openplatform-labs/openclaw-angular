import { Component, signal } from "@angular/core";
import type { SessionParticipant } from "@openclaw/gateway-protocol/schema/session-participant";
import type { SessionCreatedActor } from "@ui/lib/session-owner.ts";
import { beforeEach, describe, expect, it } from "vitest";
import { renderPage, type Page } from "../floating/testing/fixture";
import { SessionOwnerChip } from "./session-owner-chip";

@Component({
  imports: [SessionOwnerChip],
  template: `
    <openclaw-session-owner-chip
      [owner]="owner()"
      [size]="size()"
      [attribution]="attribution()"
      [viewingNow]="viewingNow()"
      [participants]="participants"
      [participantCount]="count()"
    />
  `,
})
class Host {
  readonly owner = signal<SessionCreatedActor | null>({ type: "human", id: "ada", label: "Ada" });
  readonly size = signal<"row" | "header">("row");
  readonly attribution = signal<"created" | "owned" | "archived">("created");
  readonly viewingNow = signal<boolean | undefined>(undefined);
  readonly participants: SessionParticipant[] = [
    { identity: { type: "profile", id: "bob" }, label: "Bob" },
  ];
  readonly count = signal(0);
}

let page: Page<Host>;
const chip = () => page.root.querySelector<HTMLElement>(".session-owner-chip");
const stack = () => page.root.querySelector(".session-owner-stack");
const name = () => chip()!.getAttribute("aria-label");

describe("SessionOwnerChip", () => {
  beforeEach(async () => {
    page = await renderPage(Host);
  });

  it("shows initials and says what the person did", async () => {
    expect(chip()!.textContent.trim()).toBe("A");
    expect([name(), chip()!.title]).toEqual(["Created by Ada", "Created by Ada"]);
    page.host.attribution.set("archived");
    await page.settle();
    expect(name()).toBe("Archived by Ada");
  });

  it("dims an owner who is away and tells who is looking right now", async () => {
    const isAway = () => chip()!.classList.contains("session-owner-chip--away");
    expect(isAway()).toBe(false);
    page.host.viewingNow.set(false);
    await page.settle();
    expect(isAway()).toBe(true);
    page.host.viewingNow.set(true);
    await page.settle();
    expect(isAway()).toBe(false);
    expect(name()).toBe("Created by Ada · viewing now");
  });

  it("stands for the others with their avatar or their number, in a row only", async () => {
    page.host.attribution.set("owned");
    expect(stack()).toBeNull();
    page.host.count.set(1);
    await page.settle();
    expect(stack()!.getAttribute("aria-label")).toBe("Owned by Ada · with Bob");
    expect(stack()!.querySelector(".session-owner-stack__back .viewer-avatar")).not.toBeNull();
    page.host.count.set(3);
    await page.settle();
    expect(stack()!.querySelector(".session-owner-stack__count")!.textContent).toBe("+3");
    expect(stack()!.getAttribute("aria-label")).toContain("3");
    page.host.size.set("header");
    await page.settle();
    expect(stack()).toBeNull();
    expect(chip()).not.toBeNull();
  });

  it("shows the avatar of an agent or a profile, and nothing without an owner", async () => {
    page.host.owner.set({
      type: "agent",
      id: "reviewer",
      label: "Reviewer",
      identity: { type: "agent", id: "reviewer" },
    });
    await page.settle();
    expect(chip()!.querySelector(".identity-avatar--agent")).not.toBeNull();
    expect(chip()!.querySelector(".session-owner-chip__initials")).toBeNull();
    page.host.owner.set(null);
    await page.settle();
    expect(chip()).toBeNull();
  });
});
