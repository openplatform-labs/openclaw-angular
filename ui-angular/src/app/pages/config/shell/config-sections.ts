import type { Type } from "@angular/core";

/**
 * The parts of the settings pages that load on their own, one file each. How to write one:
 * ../README.md
 */
export const CONFIG_SECTIONS = {
  /** The generated form with the setup below it. */
  form: () => import("../editor/form.section").then((m) => m.FormSection),
  updates: () => import("../updates/updates.section").then((m) => m.UpdatesSection),

  appearance: () => import("../appearance/appearance.section").then((m) => m.AppearanceSection),
  notifications: () =>
    import("../notifications/notifications.section").then((m) => m.NotificationsSection),
  security: () => import("../security/security.section").then((m) => m.SecuritySection),
  mcp: () => import("../mcp/mcp.section").then((m) => m.McpSection),
  memory: () => import("../memory/memory.section").then((m) => m.MemorySection),
  "meeting-capture": () =>
    import("../meeting-capture/meeting-capture.section").then((m) => m.MeetingCaptureSection),
  "session-storage": () =>
    import("../storage/session-storage.section").then((m) => m.SessionStorageSection),
  talk: () => import("../talk/talk.section").then((m) => m.TalkSection),
} as const satisfies Record<string, () => Promise<Type<unknown>>>;

export type ConfigSectionName = keyof typeof CONFIG_SECTIONS;
