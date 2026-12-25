import type { SystemAgentSetupDetectResult } from "@ui/api/types.ts";
import type { ModelSetupModel } from "../state/model-setup-owner";

export const canSetUp = (view: ModelSetupModel): boolean => view.canAdmin && !view.gatewayTooOld;

/** While something runs, or while nobody knows how the last attempt ended. */
export const choicesDisabled = (view: ModelSetupModel): boolean =>
  view.actionsDisabled || view.activationUnresolved;

export const foundModels = (view: ModelSetupModel): SystemAgentSetupDetectResult | null =>
  view.page.phase === "ready" ? view.page.result : null;
