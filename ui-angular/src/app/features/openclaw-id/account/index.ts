/**
 * The OpenClaw ID of the person and of this Claw. For the folders beside this one, which build the
 * other dialogs: the shell and the pages load the parts they need by their file, on demand.
 */

// Dialogs. Each `show…Dialog` of the feature opens with showOpenClawIdDialog.
export {
  connectOpenClawIdDialogs,
  showOpenClawIdDialog,
  type OpenClawIdDialogState,
} from "./dialogs/open-dialog";
export { OpenClawIdErrorMessage } from "./dialogs/error-message";
export { OpenClawIdCode } from "./dialogs/verification-code";

// The account of this browser.
export {
  guardOpenClawIdAccount,
  openClawIdAccount,
  readOpenClawIdSignOutGeneration,
  requestOpenClawIdLinkCode,
  signInWithOpenClawId,
  signOutOfOpenClawId,
  subscribeOpenClawIdAccount,
} from "./substitutes/account";
export { showDeviceSignInDialog } from "./device-sign-in/device-sign-in-dialog";
export type { DeviceSignInRequest, DeviceSignInResult } from "./device-sign-in/device-sign-in";
export { profileNotice, SetupProfileNotice, type ProfileNotice } from "./setup-profile-notice";

// The remote access of the Claw.
export { showResetDialog } from "./reset/reset-dialog";
export type { ResetTarget } from "./reset/remote-access-reset";
export type { RemoteSetupAction, RemoteSetupOwner } from "../setup/remote/remote-setup-offer";
