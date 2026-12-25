import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { formatList } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerDevicesEnglish);

const LIST_LIMIT = 16;

const CAPABILITY_KEYS: ReadonlyMap<string, string> = new Map([
  ...[
    "browser",
    "canvas",
    "screen",
    "computer",
    "file",
    "system",
    "mcp",
    "camera",
    "talk",
    "location",
    "notifications",
    "contacts",
    "calendar",
    "reminders",
    "device",
    "photos",
    "sms",
    "health",
    "motion",
  ].map((name) => [name, name] as const),
  ["local-inference", "localInference"] as const,
]);

const SESSION_RUNTIMES: ReadonlySet<string> = new Set([
  "claude-sessions",
  "codex-cli-sessions",
  "codex-app-server-threads",
  "opencode-sessions",
  "pi-sessions",
]);

export type LabelledText = { label: string; title: string };

/** What a device can do: named capabilities first, then the rest as a count, then agent runtimes. */
export function describeCapabilities(capabilities: readonly string[] | undefined): LabelledText[] {
  const unique = new Set(
    (capabilities ?? []).map((name) =>
      name === "codex-cli-session-source" ? "codex-cli-sessions" : name,
    ),
  );
  const runtimes = [...unique].filter((name) => SESSION_RUNTIMES.has(name));
  const named = [...unique].filter((name) => !SESSION_RUNTIMES.has(name));
  const visible = named.slice(0, LIST_LIMIT - (runtimes.length > 0 ? 1 : 0));
  const overflow = named.length - visible.length;
  return [
    ...visible.map(describeCapability),
    ...(overflow > 0
      ? [
          {
            label: `+${overflow}`,
            title: t("devices.capabilities.overflow", { count: String(overflow) }),
          },
        ]
      : []),
    ...(runtimes.length > 0
      ? [
          {
            label: t(
              runtimes.length === 1
                ? "devices.capabilities.runtime"
                : "devices.capabilities.runtimes",
              { count: String(runtimes.length) },
            ),
            title: runtimes.join(", "),
          },
        ]
      : []),
  ];
}

function describeCapability(name: string): LabelledText {
  const key = CAPABILITY_KEYS.get(name);
  return key
    ? {
        label: t(`devices.capabilities.${key}.label`),
        title: t(`devices.capabilities.${key}.description`),
      }
    : { label: name, title: name };
}

/** Null for an empty list. */
export function cappedList(values: readonly string[] | undefined): string | null {
  if (!values?.length) {
    return null;
  }
  const overflow = values.length - LIST_LIMIT;
  return `${formatList(values.slice(0, LIST_LIMIT))}${overflow > 0 ? ` +${overflow}` : ""}`;
}

export function grantedPermissions(
  permissions: Readonly<Record<string, boolean>> | undefined,
): string | null {
  return cappedList(
    Object.entries(permissions ?? {})
      .filter(([, granted]) => granted)
      .map(([name]) => name)
      .toSorted(),
  );
}
