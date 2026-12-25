import { InjectionToken } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";

export type AutomationResultReader = Pick<
  ApplicationContext["sidebarAttention"],
  "markAutomationResultRead"
>;

/** The shell's attention store. Null until the shell provides it: results then stay unread. */
export const AUTOMATION_RESULT_READER = new InjectionToken<AutomationResultReader | null>(
  "AUTOMATION_RESULT_READER",
  { providedIn: "root", factory: () => null },
);
