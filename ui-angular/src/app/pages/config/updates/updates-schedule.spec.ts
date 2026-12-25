import { signal } from "@angular/core";
import { createUpdatesSchedule, readSchedule } from "./updates-schedule";

function mount(expression?: string, disabled = false) {
  const input = signal({ expression, disabled });
  const change = vi.fn((next: string | undefined) =>
    input.update((current) => ({ ...current, expression: next })),
  );
  return { change, ...createUpdatesSchedule(() => ({ ...input(), change })) };
}

it.each([
  [undefined, { preset: "hourly", time: "03:00", day: "0" }],
  ["5 4 * * *", { preset: "daily", time: "04:05", day: "0" }],
  ["  30  22 * * 6 ", { preset: "weekly", time: "22:30", day: "6" }],
  ["60 4 * * *", { preset: "custom", time: "03:00", day: "0" }],
  ["0 24 * * *", { preset: "custom", time: "03:00", day: "0" }],
  ["0 3 1 * *", { preset: "custom", time: "03:00", day: "0" }],
  ["0 3 * * 7", { preset: "custom", time: "03:00", day: "0" }],
  ["*/5 * * * *", { preset: "custom", time: "03:00", day: "0" }],
  ["", { preset: "custom", time: "03:00", day: "0" }],
])("reads the schedule %j", (expression, expected) => {
  expect(readSchedule(expression)).toEqual(expected);
});

it("offers the settings of each preset", () => {
  const { view, choose, setTime, setDay, setExpression, change } = mount();
  expect(view()).toMatchObject({ preset: "hourly", time: null, day: null, expression: null });
  expect(view().presets.map(({ label }) => label)).toEqual([
    "Hourly (default)",
    "Daily",
    "Weekly",
    "Custom cron",
  ]);
  choose("daily");
  expect(change).toHaveBeenLastCalledWith("0 3 * * *");
  setTime("22:05");
  expect(change).toHaveBeenLastCalledWith("5 22 * * *");
  choose("weekly");
  expect(change).toHaveBeenLastCalledWith("5 22 * * 0");
  setDay("3");
  expect(change).toHaveBeenLastCalledWith("5 22 * * 3");
  setTime("01:00");
  expect(change).toHaveBeenLastCalledWith("0 1 * * 3");
  expect(view()).toMatchObject({ preset: "weekly", time: "01:00", day: "3" });

  change.mockClear();
  choose("custom");
  expect(change).not.toHaveBeenCalled();
  expect(view()).toMatchObject({ preset: "custom", time: null, expression: "0 1 * * 3" });
  setExpression(" */5 * * * * ");
  expect(change).toHaveBeenLastCalledWith("*/5 * * * *");
  choose("hourly");
  expect(change).toHaveBeenLastCalledWith(undefined);
  expect(view().preset).toBe("hourly");
});

it("ignores incomplete times and everything while disabled", () => {
  const editable = mount("0 3 * * *");
  editable.setTime("");
  expect(editable.change).not.toHaveBeenCalled();
  const locked = mount("0 3 * * *", true);
  locked.choose("custom");
  locked.choose("weekly");
  locked.setTime("04:00");
  locked.setDay("1");
  locked.setExpression("* * * * *");
  expect(locked.change).not.toHaveBeenCalled();
  expect(locked.view()).toMatchObject({ preset: "daily", disabled: true });
});
