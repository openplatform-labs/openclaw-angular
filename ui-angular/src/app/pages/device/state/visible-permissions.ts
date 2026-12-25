import type { NativeDeviceSettingsSnapshot } from "@ui/app/native-device-settings.ts";

export type NativePermission = NativeDeviceSettingsSnapshot["permissions"]["entries"][number];

export type PermissionRow = {
  readonly id: NativePermission["id"];
  readonly granted: boolean;
  /** i18n keys. */
  readonly title: string;
  readonly hint: string;
  readonly status: string;
  /** What helps: the system asks, its settings have to be opened, or both are offered. */
  readonly canRequest: boolean;
  readonly canOpenSettings: boolean;
};

const TEXTS = "configPage.deviceSettings";
/** macOS only tells that these are not granted, also after somebody refused them. */
const BINARY_ON_MAC = new Set<string>(["screenRecording", "accessibility", "eventPosting"]);

export function listPermissions(snapshot: NativeDeviceSettingsSnapshot): PermissionRow[] {
  const mac = snapshot.device.platform === "macos";
  return withoutRepeated(snapshot.permissions.entries).map(({ id, status }) => {
    const asksOnce = mac && BINARY_ON_MAC.has(id) && status === "notDetermined";
    const limited = id === "eventPosting" && status === "limited";
    return {
      id,
      granted: status === "granted",
      title: `${TEXTS}.permissions.${id}.title`,
      hint: `${TEXTS}.permissions.${id}.${limited ? "limitedHint" : "hint"}`,
      status: `${TEXTS}.permissionStatuses.${asksOnce ? "notGranted" : status}`,
      canRequest: status === "notDetermined",
      canOpenSettings: status === "denied" || limited || asksOnce,
    };
  });
}

/** Mouse and keyboard control comes with Accessibility. It is shown when it needs its own step. */
function withoutRepeated(entries: readonly NativePermission[]): readonly NativePermission[] {
  const access = entries.find(({ id }) => id === "accessibility")?.status;
  if (access !== "granted" && access !== "notDetermined") {
    return entries;
  }
  return entries.filter(
    ({ id, status }) => id !== "eventPosting" || (status !== "granted" && status !== access),
  );
}
