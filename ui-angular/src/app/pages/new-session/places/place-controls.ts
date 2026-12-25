import { computed, type Signal } from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import * as catalog from "@ui/pages/new-session/catalog-target.ts";
import { resolveProjectChip } from "@ui/pages/new-session/project-chip.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import { draftWhereChipParams, resolveWhereChip } from "@ui/pages/new-session/where-chip.ts";
import { createReadState } from "./read-state";

registerEnglishCatalog(registerNewSessionSetupEnglish);

/** The Gateway decides where sessions run. Nothing can be chosen. */
export type RequiredPlacement = {
  readonly label: string;
  /** The policy or its worker is not there; `retry` asks again. */
  readonly failed: boolean;
  readonly loading: boolean;
  retry(): void;
};

export type PlaceControls = {
  /** Set instead of all pickers. */
  readonly required: RequiredPlacement | null;
  /** The address asks for a terminal program, which has its own host picker. */
  readonly nativeTerminal: boolean;
  readonly where: ReturnType<typeof resolveWhereChip>;
  /** A hosted workspace has no folder: `newSession.hostedWorkspace`. */
  readonly hosted: boolean;
  readonly project: ReturnType<typeof resolveProjectChip>;
  /** The folder of the agent is not known yet. */
  readonly projectPending: boolean;
  readonly checkout: "hidden" | "loading" | "shown";
};

/** What the row under the composer shows. Call it in an injection context. */
export function createPlaceControls(
  read: () => NewSessionPlaceControlsOptions,
): Signal<PlaceControls> {
  const options = computed(read, { equal: () => false });
  const profilesRead = createReadState(() => options().gateway.cloudProfilesRead);
  return computed(() => {
    const { context, data, gateway, place } = options();
    const { browser } = place;
    const nativeTerminal = catalog.isTarget(data);
    const workspace = place.workspacePath();
    const recents =
      nativeTerminal || browser.projectQuery.trim()
        ? []
        : browser.resolveProjectRecents({
            sessions: context?.sessions.state.result?.sessions ?? [],
            workspace,
            workspaceRoots: place.knownWorkspaceRoots(),
            isAdmin: place.isAdmin(),
          });
    const roster = context?.agents.state;
    const projectPending = Boolean(
      roster?.agentsLoading &&
      !roster.agentsList &&
      !workspace &&
      !place.folder &&
      !place.deviceFolder &&
      !place.freshWorkspace &&
      !browser.remoteProject &&
      !browser.projectId,
    );
    const checkoutPending =
      projectPending && !nativeTerminal && !place.hostedEnvironment && place.canWrite();
    const checkoutHidden =
      !(checkoutPending || place.checkoutVisible) || (nativeTerminal && place.terminalOnNode);
    return {
      required: place.requiredPlacement
        ? requiredPlacement(gateway, profilesRead().kind === "pending")
        : null,
      nativeTerminal,
      where: resolveWhereChip(
        draftWhereChipParams(place, gateway, nativeTerminal ? [] : gateway.cloudProfiles),
      ),
      hosted: Boolean(place.hostedEnvironment),
      project: resolveProjectChip({
        folder: place.deviceFolder?.path ?? place.folder,
        workspace,
        selectedProject: nativeTerminal ? undefined : browser.listedProject,
        selectedRemoteProject: browser.remoteProject,
        recents,
        projectQuery: browser.projectQuery,
        freshWorkspace: place.freshWorkspace,
      }),
      projectPending,
      checkout: checkoutHidden
        ? "hidden"
        : checkoutPending || place.repositoryState.checkoutPending
          ? "loading"
          : "shown",
    };
  });
}

export function requiredPlacement(
  gateway: NewSessionPlaceControlsOptions["gateway"],
  loading: boolean,
): RequiredPlacement {
  const profile = gateway.cloudProfiles.find(({ id }) => id === gateway.requiredProfile);
  const label = !gateway.placementPolicyReady
    ? "newSession.placementNotReady"
    : !profile
      ? "newSession.requiredWorkerUnavailable"
      : profile.inference === "worker"
        ? "newSession.openClawWorker"
        : "newSession.requiredWorker";
  return {
    label: t(label),
    failed: !gateway.placementPolicyReady || !profile,
    loading,
    retry: () => void gateway.retryRequiredPlacement(),
  };
}
