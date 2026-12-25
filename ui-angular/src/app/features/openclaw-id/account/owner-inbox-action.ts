import type { Injector } from "@angular/core";
import { openOwnerInboxAction } from "@ui/lib/openclaw-id/open-browser-approval.ts";
import type { OpenOwnerInboxAction } from "../../../shell/attention/owner-inbox-action.token";
import { connectOpenClawIdDialogs } from "./dialogs/open-dialog";

/** Opens what an alert of the inbox asks for. OPEN_OWNER_INBOX_ACTION loads it. */
export function createOwnerInboxAction(injector: Injector): OpenOwnerInboxAction {
  connectOpenClawIdDialogs(injector);
  return openOwnerInboxAction;
}
