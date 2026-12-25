import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { clampText } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  createSettingsTargetId,
  createSettingsTargetReveal,
} from "../../../core/adapters/settings-target";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import {
  SettingsSelect,
  type SettingsSelectOption,
} from "../../../shared/settings-kit/settings-select";
import {
  SettingsSkeleton,
  SettingsStatus,
  SettingsValue,
} from "../../../shared/settings-kit/settings-status";
import { DevicesPageStore } from "../state/devices-page.store";
import { DeviceDisclosure, DeviceMeta } from "./device-disclosure";
import { ExecAllowlist } from "./exec-allowlist";
import { ExecPolicyFields } from "./exec-policy-fields";
import { PolicyFailure } from "./policy-failure";

registerEnglishCatalog(registerDevicesEnglish);

const GATEWAY_HOST = "__gateway__";

/** Which commands run without asking, on the Gateway or on another host. */
@Component({
  selector: "app-exec-approvals",
  imports: [
    CdsButton,
    DeviceDisclosure,
    DeviceMeta,
    ExecAllowlist,
    ExecPolicyFields,
    PolicyFailure,
    SettingsRow,
    SettingsSection,
    SettingsSelect,
    SettingsSkeleton,
    SettingsStatus,
    SettingsValue,
    TranslatePipe,
  ],
  templateUrl: "./exec-approvals-section.html",
  styleUrl: "./styles/policy.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExecApprovals {
  protected readonly store = inject(DevicesPageStore);
  protected readonly revealDefaults = createSettingsTargetReveal("devices.execApprovals.defaults");
  private readonly targetId = createSettingsTargetId();

  protected readonly host = computed(() => {
    const { target, targetNodeId } = this.store.execPolicy();
    return target === "node" ? (targetNodeId ?? "") : GATEWAY_HOST;
  });
  /** Null while there is only the Gateway. */
  protected readonly hostOptions = computed((): SettingsSelectOption[] | null => {
    const { target, targets } = this.store.execPolicy();
    if (targets.length === 0 && target === "gateway") {
      return null;
    }
    return [
      { value: GATEWAY_HOST, label: t("devices.execApprovals.gateway") },
      ...(this.host()
        ? []
        : [{ value: "", label: t("devices.execApprovals.selectNode"), disabled: true }]),
      ...targets.map(({ id, label }) => ({ value: id, label })),
    ];
  });
  protected readonly hostHint = computed(() => {
    const nodesPending = this.store.nodesLoading() && this.store.nodes().length === 0;
    return this.store.execPolicy().targets.length > 0 || nodesPending
      ? null
      : t("devices.execApprovals.noNodes");
  });
  protected readonly nativeRules = computed(() => {
    const native = this.store.execPolicy().native;
    return native?.enabled
      ? native.rules.map((rule) => ({
          pattern: rule.pattern,
          meta: [
            rule.action,
            rule.shells?.join(", ") || t("devices.execApprovals.allShells"),
            t(
              rule.enabled === false
                ? "devices.execApprovals.options.off"
                : "devices.execApprovals.options.on",
            ),
          ],
          description: rule.description ? clampText(rule.description, 120) : "",
        }))
      : [];
  });

  /** The list stays on the old host until the store has left it, which may ask first. */
  protected readonly chooseHost = (host: string): boolean => {
    if (host === GATEWAY_HOST) {
      void this.store.selectExecApprovalsTarget("gateway");
    } else if (host) {
      void this.store.selectExecApprovalsTarget("node", host);
    }
    return false;
  };

  protected agentSetting(agentId: string): `devices.execApprovals.agents.${string}` {
    return `devices.execApprovals.agents.${agentId}`;
  }

  protected revealAgent(agentId: string): boolean {
    const target = this.targetId();
    return (
      target === `devices.execApprovals.allowlist.${agentId}` ||
      target?.startsWith(`${this.agentSetting(agentId)}.`) === true
    );
  }
}
