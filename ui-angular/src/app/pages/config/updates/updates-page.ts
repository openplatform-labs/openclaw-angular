import { computed } from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context-types.ts";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import { confirmAndStartUpdate, createUpdateProgressWatcher } from "@ui/app/update-confirmation.ts";
import { canReportUpdateFailure } from "@ui/app/update-failure-report-owner.ts";
import { CONTROL_UI_BUILD_INFO } from "@ui/build-info.ts";
import { canCallGatewayMethod, isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import { projectOwner } from "@ui/lib/reactive/projection.ts";
import type { ConfigPageState } from "../shell/config-page-state";
import { createDeviceUpdates } from "./device-updates";
import { createUpdatesView, type UpdatesInput } from "./updates-view";

export type UpdatesPageState = Pick<
  ConfigPageState,
  "configObject" | "nowMs" | "mutationDisabled" | "updateBusy" | "updates"
>;

/**
 * The updates page: updates of the gateway and of the app around this page. `state` is that of the
 * config page, `full` its `fullHistory`. Call it in the view, which exists only on this page.
 */
export function createUpdatesPage(
  context: ApplicationContext,
  state: UpdatesPageState,
  full: () => boolean,
) {
  const gateway = projectOwner(context.gateway, ({ snapshot }) => snapshot);
  const overlays = projectOwner(context.overlays, ({ snapshot }) => snapshot);
  const config = projectOwner(context.config, ({ current }) => current);
  const { runtimeConfig } = context;

  const input = computed(
    (): UpdatesInput => {
      const snapshot = gateway.read();
      const { client, hello } = snapshot;
      const admin = (method: string) => canCallGatewayMethod(snapshot, method, "operator.admin");
      return {
        full: full(),
        historyHref: `${pathForRoute("updates", context.basePath)}?tab=history`,
        update: overlays.read(),
        statusRead: state.updates.read(),
        commandScope: client ?? context.overlays,
        historyClient: admin("update.runs.list") ? client : null,
        captureCommandPresentation: state.updates.captureCommandPresentation,
        nativeDeviceSettings: context.nativeDeviceSettings,
        configObject: state.configObject(),
        gatewayVersion: hello?.server?.version ?? config.read().serverVersion ?? null,
        gatewayBuildId: hello?.server?.buildId ?? null,
        controlUiCommit: CONTROL_UI_BUILD_INFO.commit,
        connected: snapshot.phase === "connected",
        configBusy: state.mutationDisabled(),
        canAdmin: hasOperatorAdminAccess(hello?.auth ?? null),
        canUpdate: isGatewayMethodAdvertised(snapshot, "update.run") === true,
        canCheckStatus: admin("update.status"),
        canHoldUpdate: admin("update.hold"),
        canReport: canReportUpdateFailure(snapshot),
        canDiagnose: admin("openclaw.chat"),
        updateBusy: state.updateBusy(),
        nowMs: state.nowMs(),
        onChannelChange: (channel) => runtimeConfig.patchForm(["update", "channel"], channel),
        onUpdateChecksChange: (enabled) =>
          runtimeConfig.patchForm(["update", "checkOnStart"], enabled),
        onAutomaticUpdatesChange: (enabled) =>
          runtimeConfig.patchForm(["update", "auto", "enabled"], enabled),
        onAutomaticScheduleChange: (expression) =>
          runtimeConfig.patchForm(["update", "auto", "schedule"], expression),
        onUpdateNow: () => {
          const { updateAvailable, updateSchedule } = context.overlays.snapshot;
          return confirmAndStartUpdate({
            isCurrentTarget: context.overlays.captureUpdateTarget(),
            startGatewayUpdate: () => void context.overlays.runUpdate(),
            watchUpdateProgress: createUpdateProgressWatcher(context),
            onCheckStatus: () => context.overlays.refreshUpdateStatus(),
            onAcknowledge: () => context.overlays.acknowledgeUpdateRun(),
            updateAvailable,
            updateSchedule,
            viaNativeApp: false,
          });
        },
        onHoldUpdate: () => context.overlays.holdUpdate(),
        onCheckStatus: () => state.updates.refresh(),
        onReportFailure: (attemptId) => context.overlays.reportUpdateFailure(attemptId),
        onDiagnoseFailure: (attemptId) => context.overlays.diagnoseUpdateFailure(attemptId),
      };
    },
    { equal: () => false },
  );

  return {
    gateway: createUpdatesView(input),
    /** Its view is null without an updater in the app, and in the full history. */
    device: createDeviceUpdates(
      context.nativeDeviceSettings,
      state.updates.captureCommandPresentation,
    ),
    showDevice: computed(() => !full()),
    /** For createDebugReport(). Null: this operator cannot read reports. */
    reportClient: computed(() => input().historyClient ?? null),
  };
}

export type UpdatesPage = ReturnType<typeof createUpdatesPage>;
