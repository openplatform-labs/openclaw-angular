import { TestBed } from "@angular/core/testing";
import { WorkerCapacity, workerCapacity, type WorkerCapacityState } from "./worker-capacity";

it("counts the places in use, and warns when none is free", () => {
  expect(workerCapacity({ workerSlots: { available: 3, total: 4 }, unavailable: false })).toEqual({
    label: "1 of 4 slots busy",
    title: "1 of 4 slots busy",
    slots: { total: 4, used: 1, tone: "accent" },
  });
  expect(
    workerCapacity({ workerSlots: { available: 0, total: 4 }, unavailable: false })?.slots?.tone,
  ).toBe("warn");
});

it("does not claim to know the places of a device that is away", () => {
  const state = workerCapacity({ workerSlots: { available: 2, total: 4 }, unavailable: true });
  expect(state?.slots).toEqual({ total: 4, used: null, tone: "stale" });
  expect(state?.title).toBeUndefined();
});

it("names a device that only runs Codex, and says nothing about others", () => {
  for (const device of [
    { capabilities: ["codex.exec-server"] },
    { capabilities: ["codex.exec-server.stdio.v1"] },
    { commands: ["codex.exec-server.stdio.v1"] },
  ]) {
    const state = workerCapacity({ ...device, unavailable: false });
    expect(state).toEqual({ label: "Codex exec", title: "Codex exec" });
  }
  expect(workerCapacity({ unavailable: false })).toBeUndefined();
  expect(
    workerCapacity({ capabilities: ["other"], commands: [], unavailable: false }),
  ).toBeUndefined();
});

it("draws a meter for places and a text for Codex", async () => {
  const fixture = TestBed.createComponent(WorkerCapacity);
  const root = fixture.nativeElement as HTMLElement;
  const show = async (capacity: WorkerCapacityState) => {
    fixture.componentRef.setInput("capacity", capacity);
    await fixture.whenStable();
  };
  await show({ label: "1 of 4 slots busy", slots: { total: 4, used: 1, tone: "accent" } });
  expect(root.querySelector("app-capacity-meter")?.getAttribute("aria-label")).toBe(
    "1 of 4 slots busy",
  );
  expect(root.textContent.trim()).toBe("");
  await show({ label: "Codex exec" });
  expect(root.querySelector("app-capacity-meter")).toBeNull();
  expect(root.textContent.trim()).toBe("Codex exec");
});
