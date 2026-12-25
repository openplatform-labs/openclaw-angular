import { computed } from "@angular/core";
import type { RemoteSetupState } from "./remote-setup.state";

/** The keys of the texts that belong to the step: heading, main button, progress and number. */
export function remoteSetupTexts(setup: RemoteSetupState) {
  const title = computed(() => {
    const upgrade = setup.upgrade() !== null;
    switch (setup.step()) {
      case "changes":
        return upgrade ? "openclawId.remoteChanges" : "openclawId.remoteSetup";
      case "sign":
        return setup.resumes() ? "openclawId.remoteResume" : "openclawId.signIn";
      case "address":
        return "openclawId.remoteAddress";
      case "kit":
        return upgrade ? "openclawId.remoteUpgradeKit" : "openclawId.remoteKit";
      case "confirm":
        return upgrade ? "openclawId.remoteConfirmUpgrade" : "openclawId.remoteConfirm";
      case "expired":
        return "openclawId.remoteExpired";
      case "progress":
        return upgrade ? "openclawId.remoteUpgrade" : "openclawId.remoteSetup";
      case "failed":
      case "cancel":
        return "openclawId.remoteFailed";
      case "people":
        return "openclawId.remoteUpgraded";
      case "done":
        return "openclawId.remoteDone";
      case "unsupported":
        return "openclawId.remoteKit";
    }
  });
  const action = computed(() => {
    const upgrade = setup.upgrade() !== null;
    switch (setup.step()) {
      case "changes":
        return upgrade ? "openclawId.remoteUpgradeSign" : "openclawId.continue";
      case "sign":
        return "openclawId.signIn";
      case "address":
        return upgrade || setup.checked()?.available
          ? "openclawId.continue"
          : "openclawId.remoteCheck";
      case "kit":
        return "openclawId.continue";
      case "confirm":
        return upgrade ? "openclawId.remoteSwitch" : "openclawId.remoteFinish";
      case "expired":
        return "openclawId.remoteSignInAgain";
      case "progress":
        return "common.refresh";
      case "failed":
        return "openclawId.remoteAgain";
      case "cancel":
        return "openclawId.remoteCancelSignIn";
      case "people":
        return "openclawId.remoteDismiss";
      case "done":
      case "unsupported":
        return "common.close";
    }
  });
  const dismissal = computed(() => {
    switch (setup.step()) {
      case "people":
        return "openclawId.remoteLater";
      case "progress":
      case "cancel":
        return "common.close";
      default:
        return "common.cancel";
    }
  });
  const progress = computed(() => {
    switch (setup.upgrade()?.state) {
      case "retiring":
        return "openclawId.remoteRetiring";
      case "confirmed":
        return "openclawId.remoteConfirmed";
      case "preparing":
        return "openclawId.remotePreparing";
      default:
        return "openclawId.remoteSwitching";
    }
  });
  /** The number of the step in an upgrade, or null. */
  const stage = computed(() => {
    if (!setup.upgrade() && setup.step() !== "people") {
      return null;
    }
    switch (setup.step()) {
      case "changes":
        return 1;
      case "kit":
        return 2;
      case "confirm":
      case "expired":
      case "progress":
        return 3;
      case "people":
        return 4;
      default:
        return null;
    }
  });
  return { title, action, dismissal, progress, stage };
}
