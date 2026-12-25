import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { formatHostForUrl } from "@openclaw-src/infra/net/hostname.ts";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { currentSavedConfig, type RuntimeConfigState } from "@ui/lib/config/config-state-model.ts";
import type { RuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerDevicesEnglish);

export type SshMachine = { name: string; host: string; user: string; port: number };

export const SSH_HELP_URL = "https://docs.openclaw.ai/nodes/node-exec#ssh-machines";

/** The config that the gateway is known to run, or null when that is uncertain. */
export function confirmedConfig(state: RuntimeConfigState): Record<string, unknown> | null {
  return state.configSnapshot?.valid &&
    !state.configReadFailed &&
    !state.configRecoveryError &&
    !state.configNeedsApply
    ? currentSavedConfig(state)
    : null;
}

export function findSshMachine(
  config: Readonly<Record<string, unknown>> | null,
  name: string,
): SshMachine | undefined {
  const nodes = asNullableRecord(asNullableRecord(config?.gateway)?.nodes);
  const machines = asNullableRecord(nodes?.ssh);
  const saved = machines && Object.hasOwn(machines, name) ? asNullableRecord(machines[name]) : null;
  return typeof saved?.host === "string" &&
    typeof saved.user === "string" &&
    typeof saved.port === "number"
    ? { name, host: saved.host, user: saved.user, port: saved.port }
    : undefined;
}

export function sshMachineAddress({ user, host, port }: SshMachine): string {
  return `${user}@${formatHostForUrl(host)}${port === 22 ? "" : `:${port}`}`;
}

/**
 * Adds, replaces, renames or (without `next`) removes a machine in the saved config. Rejects with
 * the text to show, for example when `previous` no longer matches what is saved.
 */
export async function changeSshMachine(
  config: Pick<RuntimeConfigCapability, "patchFromSnapshot" | "state">,
  previous: SshMachine | undefined,
  next: SshMachine | undefined,
): Promise<void> {
  const saved = await config.patchFromSnapshot((base) => {
    const current = previous && findSshMachine(base, previous.name);
    if (
      previous &&
      (current?.host !== previous.host ||
        current.user !== previous.user ||
        current.port !== previous.port)
    ) {
      return { error: t("devices.ssh.changed") };
    }
    const changes: Record<string, unknown> = Object.create(null);
    if (previous && previous.name !== next?.name) {
      changes[previous.name] = null;
    }
    if (next) {
      const { name, ...settings } = next;
      if (name !== previous?.name && findSshMachine(base, name)) {
        return { error: t("devices.ssh.duplicate") };
      }
      changes[name] = settings;
    }
    return {
      options: { note: "Update SSH machines", raw: { gateway: { nodes: { ssh: changes } } } },
    };
  });
  if (!saved) {
    throw new Error(config.state.lastError ?? t("devices.ssh.failed"));
  }
}
