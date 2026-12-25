import { TestBed } from "@angular/core/testing";
import type { CronCompactJob } from "@ui/api/types.ts";
import { expect, it } from "vitest";
import { prepareJsdomForCarbon } from "../../carbon/testing/jsdom";
import { BoundAutomationCards } from "./bound-automation-cards";
import { CloudProfileIcon } from "./cloud-profile-icon";

prepareJsdomForCarbon();

const job = (id: string, more: Partial<CronCompactJob> = {}): CronCompactJob => ({
  id,
  name: id,
  enabled: true,
  updatedAtMs: 1,
  nextRunAt: null,
  nextRunAtMs: null,
  scheduleKind: "every",
  lastRunAt: null,
  lastRunAtMs: null,
  lastRunStatus: null,
  lastRunError: null,
  ...more,
});

it("lists the automations of a session and counts the rest", async () => {
  const fixture = TestBed.createComponent(BoundAutomationCards);
  fixture.componentRef.setInput("jobs", [
    job("daily", { displayName: "Daily report", schedule: { kind: "every", everyMs: 3_600_000 } }),
    job("weekly"),
  ]);
  fixture.componentRef.setInput("total", 5);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const rows = [...root.querySelectorAll("li")].map((row) => row.textContent ?? "");
  expect(rows).toHaveLength(2);
  expect(rows[0]).toContain("Daily report");
  expect(rows[1]).toContain("weekly");
  expect(root.querySelector("p")?.textContent).toContain("3");
  fixture.componentRef.setInput("total", 2);
  await fixture.whenStable();
  expect(root.querySelector("p")).toBeNull();
});

it.each([
  [{ providerId: "hetzner" }, "hetzner"],
  [undefined, undefined],
])("draws the brand of %o or a cloud", async (profile, provider) => {
  const fixture = TestBed.createComponent(CloudProfileIcon);
  fixture.componentRef.setInput("profile", profile);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  expect(root.querySelector<HTMLElement>("[data-provider-icon]")?.dataset["providerIcon"]).toBe(
    provider,
  );
  expect(root.querySelector("svg") === null).toBe(provider !== undefined);
  expect(root.getAttribute("aria-hidden")).toBe("true");
});
