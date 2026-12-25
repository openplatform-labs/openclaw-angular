import { Component, signal } from "@angular/core";
import { expect, it } from "vitest";
import { renderPage } from "../floating/testing/fixture";
import { AvatarStatus, type AvatarActivity } from "./avatar-status";

@Component({
  imports: [AvatarStatus],
  template: `
    <openclaw-avatar-status [activity]="activity()" [labelled]="labelled()"
      ><b>AL</b></openclaw-avatar-status
    >
  `,
})
class Host {
  readonly activity = signal<AvatarActivity | undefined>(undefined);
  readonly labelled = signal(false);
}

it("adds a dot for what is known, and says it only where nothing else does", async () => {
  const page = await renderPage(Host);
  const dot = () => page.root.querySelector("[data-presence-activity]");
  const avatar = page.get("b");
  expect(dot()).toBeNull();
  page.host.activity.set("idle");
  await page.settle();
  expect(dot()!.getAttribute("data-presence-activity")).toBe("idle");
  expect([dot()!.getAttribute("aria-hidden"), dot()!.getAttribute("aria-label")]).toEqual([
    "true",
    null,
  ]);
  page.host.labelled.set(true);
  const names: (string | null)[] = [];
  for (const activity of ["active", "idle", "unknown", "offline"] as const) {
    page.host.activity.set(activity);
    await page.settle();
    names.push(dot()!.getAttribute("aria-label"));
  }
  expect(new Set(names).size).toBe(4);
  expect(names.every(Boolean)).toBe(true);
  expect([dot()!.getAttribute("role"), dot()!.getAttribute("aria-hidden")]).toEqual(["img", null]);
  expect(page.get("b")).toBe(avatar);
});
