import { computed, signal, type Signal } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerSettingsEnglish);

const PRESETS = ["hourly", "daily", "weekly", "custom"] as const;
export type SchedulePreset = (typeof PRESETS)[number];
const DAYS = ["0", "1", "2", "3", "4", "5", "6"] as const;

export type ScheduleInput = {
  /** Cron expression. Undefined: hourly, the default. */
  readonly expression: string | undefined;
  readonly disabled: boolean;
  readonly change: (expression: string | undefined) => void;
};

type ParsedSchedule = {
  readonly preset: SchedulePreset;
  readonly time: string;
  readonly day: string;
};

export function readSchedule(expression: string | undefined): ParsedSchedule {
  if (expression === undefined) {
    return { preset: "hourly", time: "03:00", day: "0" };
  }
  const match = /^(\d+)\s+(\d+)\s+\*\s+\*\s+(\*|[0-6])$/u.exec(expression.trim());
  const [, minute = "", hour = "", day = ""] = match ?? [];
  return match && Number(minute) < 60 && Number(hour) < 24
    ? {
        preset: day === "*" ? "daily" : "weekly",
        time: `${hour.padStart(2, "0")}:${minute.padStart(2, "0")}`,
        day: day === "*" ? "0" : day,
      }
    : { preset: "custom", time: "03:00", day: "0" };
}

function writeSchedule(time: string, day: string): string {
  const [hour, minute] = time.split(":").map(Number);
  return `${minute} ${hour} * * ${day}`;
}

export type UpdatesScheduleView = {
  readonly disabled: boolean;
  readonly preset: SchedulePreset;
  readonly presets: readonly { readonly value: SchedulePreset; readonly label: string }[];
  /** Null: the preset has no such setting. */
  readonly time: string | null;
  readonly day: string | null;
  readonly days: readonly { readonly value: string; readonly label: string }[];
  readonly expression: string | null;
};

/** When automatic updates are installed, as presets over the cron expression of the config. */
export function createUpdatesSchedule(input: () => ScheduleInput) {
  const custom = signal(false);
  const parsed = computed(() => readSchedule(input().expression));
  const preset = computed(() => (custom() ? "custom" : parsed().preset));
  const change = (expression: string | undefined) => {
    const { disabled, change: save } = input();
    if (!disabled) {
      save(expression);
    }
  };
  const view: Signal<UpdatesScheduleView> = computed(() => {
    const { expression, disabled } = input();
    const { time, day } = parsed();
    const current = preset();
    return {
      disabled,
      preset: current,
      presets: PRESETS.map((value) => ({
        value,
        label: t(`updates.page.schedulePreset.${value}`),
      })),
      time: current === "daily" || current === "weekly" ? time : null,
      day: current === "weekly" ? day : null,
      days: DAYS.map((value) => ({ value, label: t(`updates.page.scheduleWeekday.${value}`) })),
      expression: current === "custom" ? (expression ?? "0 * * * *") : null,
    };
  });
  return {
    view,
    choose(value: SchedulePreset): void {
      if (input().disabled) {
        return;
      }
      custom.set(value === "custom");
      const { time, day } = parsed();
      if (value === "hourly") {
        change(undefined);
      } else if (value !== "custom") {
        change(writeSchedule(time, value === "weekly" ? day : "*"));
      }
    },
    setTime(value: string): void {
      if (/^\d{2}:\d{2}$/u.test(value)) {
        change(writeSchedule(value, preset() === "weekly" ? parsed().day : "*"));
      }
    },
    setDay(value: string): void {
      change(writeSchedule(parsed().time, value));
    },
    setExpression(value: string): void {
      change(value.trim());
    },
  };
}

export type UpdatesSchedule = ReturnType<typeof createUpdatesSchedule>;
