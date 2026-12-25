import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  InjectionToken,
  input,
  untracked,
} from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { readGatewayOperatorAccess } from "@ui/app/operator-access.ts";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import { pauseOwnerApprovalNotifications } from "@ui/lib/openclaw-id/owner-approval-notifications.ts";
import { canSetUpRemoteAccess, type FormerPeople } from "@ui/lib/openclaw-id/remote-setup.ts";
import type { OpenClawIdStatusResult } from "@ui/lib/openclaw-id/types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { getSafeSessionStorage } from "@ui/local-storage.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { Button } from "../../../../shared/ui/button";
import type { showRemoteSetupDialog } from "./remote-setup-dialog";
import {
  REMOTE_SETUP_LABELS,
  remoteSetupOffer,
  type RemoteSetupMode,
  type RemoteSetupOwner,
} from "./remote-setup-offer";

registerEnglishCatalog(registerOpenClawIdEnglish);

type RemoteSetupDialogModule = { readonly showRemoteSetupDialog: typeof showRemoteSetupDialog };

function remoteSetupMode(status: OpenClawIdStatusResult): RemoteSetupMode | null {
  if (!canSetUpRemoteAccess(status) || status.status.state === "off") {
    return null;
  }
  if (status.pendingSetup) {
    return "resume";
  }
  if (status.upgrade) {
    return "upgrade";
  }
  if (status.protocol?.active === "v2" && status.link.linked && status.owner) {
    return "people";
  }
  return !status.link.linked &&
    status.protocol?.active === null &&
    status.protocol.offered === "v2" &&
    status.remoteAccessSetup !== null
    ? "setup"
    : null;
}

/** Whether an upgrade of this address was under way in this tab. A value notes it. */
function interruptedUpgrade(hostname: string | undefined, value?: boolean): boolean {
  if (!hostname) {
    return false;
  }
  const key = `openclaw.remoteUpgrade.${hostname}`;
  try {
    const store = getSafeSessionStorage();
    if (value === true) {
      store?.setItem(key, "1");
    }
    if (value === false) {
      store?.removeItem(key);
    }
    return store?.getItem(key) === "1";
  } catch {
    return false;
  }
}

/** The setup is loaded when somebody opens it. A test puts its own in this place. */
export const LOAD_REMOTE_SETUP_DIALOG = new InjectionToken<() => Promise<RemoteSetupDialogModule>>(
  "LoadRemoteSetupDialog",
  { factory: () => () => import("./remote-setup-dialog") },
);

/**
 * Offers to set up the remote access, to upgrade it, or to go on after an interruption. An
 * interrupted attempt and people who wait to be invited back open the dialog by themselves.
 */
@Component({
  selector: "app-remote-setup-banner",
  imports: [Button, TranslatePipe],
  template: `
    @if (label(); as label) {
      <button
        appButton
        type="button"
        kind="primary"
        size="md"
        data-testid="remote-access-banner"
        (click)="open()"
      >
        {{ label | t }}
      </button>
    }
  `,
  styles: `
    button {
      width: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RemoteSetupBanner {
  readonly owner = input.required<RemoteSetupOwner>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly loadDialog = inject(LOAD_REMOTE_SETUP_DIALOG);
  private readonly offer = remoteSetupOffer(this.context.gateway);
  /** The list of the people has a place of its own, in Access and in the menu. */
  protected readonly label = computed(() => {
    const mode = this.offer()?.mode;
    return mode && mode !== "people" ? REMOTE_SETUP_LABELS[mode] : null;
  });
  /** An answer counts only when nothing changed since its question. */
  private generation = 0;
  private opened = false;
  private destroyed = false;

  constructor() {
    const { gateway } = this.context;
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.offer.set(null);
    });
    afterNextRender(() => {
      const stop = gateway.subscribeEvents(({ event, payload }) => {
        if (
          event !== "openclawId.people.changed" ||
          asNullableRecord(payload)?.["activityOnly"] === true
        ) {
          return;
        }
        if (this.opened) {
          this.generation += 1;
        } else {
          void this.load(false);
        }
      });
      destroyRef.onDestroy(stop);
      void this.load(true);
    });
  }

  protected readonly open = async (): Promise<void> => {
    if (this.opened || !this.current()) {
      return;
    }
    this.opened = true;
    const { gateway, basePath, navigate } = this.context;
    const owner = untracked(this.owner);
    let resumeNotices: (() => void) | undefined;
    try {
      const { showRemoteSetupDialog } = await retryControlUiImport(this.loadDialog);
      const status = await this.readLatestStatus();
      const mode = status && remoteSetupMode(status);
      if (!mode) {
        return;
      }
      if (mode === "upgrade") {
        resumeNotices = pauseOwnerApprovalNotifications(gateway);
      }
      const hostname = status.upgrade?.hostname ?? status.link.hostname;
      const result = await showRemoteSetupDialog({
        ...owner,
        status,
        gateway,
        basePath,
        interrupted: interruptedUpgrade(hostname),
        attempt: (underWay) => void interruptedUpgrade(hostname, underWay),
      });
      if (typeof result === "object" && this.current()) {
        navigate("access", result);
      }
    } catch {
      if (this.current()) {
        showToast({ severity: "error", message: t("openclawId.error_setup") });
      }
    } finally {
      resumeNotices?.();
      this.opened = false;
      if (this.current()) {
        void this.load(false);
      }
    }
  };

  /** Asks again as long as something changes meanwhile. Null once the connection is gone. */
  private async readLatestStatus(): Promise<OpenClawIdStatusResult | null> {
    let status: OpenClawIdStatusResult;
    let read: number;
    do {
      if (!this.current()) {
        return null;
      }
      read = ++this.generation;
      status = await untracked(this.owner).client.request<OpenClawIdStatusResult>(
        "openclawId.status",
        {},
      );
    } while (read !== this.generation);
    return this.current() ? status : null;
  }

  private async load(resume: boolean): Promise<void> {
    const read = ++this.generation;
    const { client } = untracked(this.owner);
    const valid = () => read === this.generation && this.current();
    const status = await client
      .request<OpenClawIdStatusResult>("openclawId.status", {})
      .catch(() => null);
    if (!valid()) {
      return;
    }
    const mode = status && remoteSetupMode(status);
    if (!status || !mode) {
      this.offer.set(null);
      return;
    }
    if (mode === "people") {
      interruptedUpgrade(status.link.hostname, false);
      const people = await client
        .request<FormerPeople | null>("openclawId.formerPeople", {})
        .catch(() => null);
      if (!valid()) {
        return;
      }
      if (!people) {
        this.offer.set(null);
        return;
      }
    }
    this.offer.set({ mode, open: this.open });
    const { upgrade } = status;
    if (
      resume &&
      (mode === "resume" ||
        mode === "people" ||
        (upgrade &&
          upgrade.state !== "unavailable" &&
          (upgrade.state !== "available" || interruptedUpgrade(upgrade.hostname))))
    ) {
      void this.open();
    }
  }

  private current(): boolean {
    const { gateway } = this.context;
    const { client, revision } = untracked(this.owner);
    return (
      !this.destroyed &&
      gateway.snapshot.phase === "connected" &&
      gateway.snapshot.client === client &&
      gateway.connectionRevision === revision &&
      readGatewayOperatorAccess(gateway.snapshot).canAdmin
    );
  }
}
