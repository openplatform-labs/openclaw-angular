import { inject, InjectionToken, Injector } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context-types.ts";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import type { SidebarAttentionItem } from "@ui/components/sidebar-attention-entries.ts";

export type OwnerInboxAction = Extract<
  SidebarAttentionItem["action"],
  { kind: "openClawIdBrowserApproval" | "openClawIdRecovery" }
>;

/** Same contract as openOwnerInboxAction() in ui/src/lib/openclaw-id/open-browser-approval.ts. */
export type OpenOwnerInboxAction = (
  context: ApplicationContext,
  action: OwnerInboxAction,
  current: () => boolean,
) => Promise<void>;

/**
 * Opens the OpenClaw ID dialog that an alert asks for: enrolment, the approval of a browser, or the
 * recovery of a key. Loads features/openclaw-id for it.
 */
export const OPEN_OWNER_INBOX_ACTION = new InjectionToken<OpenOwnerInboxAction>(
  "openOwnerInboxAction",
  {
    providedIn: "root",
    factory: () => {
      const injector = inject(Injector);
      return async (context, action, current) => {
        const { createOwnerInboxAction } = await retryControlUiImport(
          () => import("../../features/openclaw-id/account/owner-inbox-action"),
        );
        await createOwnerInboxAction(injector)(context, action, current);
      };
    },
  },
);
