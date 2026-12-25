import { computed, signal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import { openClawIdUiError, type OpenClawIdUiError } from "@ui/lib/openclaw-id/ui-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import type { OpenClawIdDialogState } from "../account/dialogs/open-dialog";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);
registerEnglishCatalog(registerOpenClawIdEnglish);

export type UnlinkPreview = {
  readonly claw_id: string;
  readonly hostname: string;
  readonly people: number;
  readonly devices: number;
  readonly ownerDevices: number;
  readonly memberDevices: number;
  readonly nodes: number;
};

type UnlinkResult = {
  readonly hostname: string;
  readonly discovery: "confirmed" | "local_only" | "pending" | "refused" | "unconfigured";
  readonly discoveryCode?: string;
  readonly followUpError?: string;
};

export type UnlinkTarget = { readonly client: GatewayBrowserClient; readonly hostname: string };

export function unlinkLosesAccess({
  people,
  devices,
}: Pick<UnlinkPreview, "people" | "devices">): string {
  return t("openclawId.unlinkLosesAccess", {
    people:
      people === 1
        ? t("openclawId.unlinkPeopleOne")
        : t("openclawId.unlinkPeopleMany", { count: String(people) }),
    devices:
      devices === 1
        ? t("openclawId.unlinkDevicesOne")
        : t("openclawId.unlinkDevicesMany", { count: String(devices) }),
  });
}

function reportUnlinked({ hostname, discovery, followUpError }: UnlinkResult): void {
  const message = t("openclawId.unlinkDone", { host: hostname });
  if (followUpError !== undefined) {
    showToast({
      severity: "warning",
      message,
      description: t("openclawId.unlinkFollowUpFailed"),
    });
  } else if (discovery === "pending" || discovery === "refused") {
    showToast({
      severity: "warning",
      message,
      description: t(
        discovery === "pending" ? "openclawId.unlinkPending" : "openclawId.unlinkRefused",
      ),
    });
  } else {
    showToast({
      severity: "success",
      message,
      ...(discovery === "local_only" ? { description: t("openclawId.unlinkLocalOnly") } : {}),
    });
  }
}

/**
 * Takes this Claw out of the OpenClaw ID. Once the request is sent, the dialog waits for its end,
 * also when the feature is turned off meanwhile.
 */
export class UnlinkState implements OpenClawIdDialogState {
  readonly #preview = signal<UnlinkPreview | null>(null);
  readonly #loading = signal(true);
  readonly #unlinking = signal(false);
  readonly #error = signal<OpenClawIdUiError | null>(null);
  #closed = false;

  readonly preview = this.#preview.asReadonly();
  readonly unlinking = this.#unlinking.asReadonly();
  readonly error = this.#error.asReadonly();
  readonly hostname = computed(() => this.#preview()?.hostname ?? this.target.hostname);
  readonly canUnlink = computed(
    () => !this.#loading() && !this.#unlinking() && this.#preview() !== null,
  );

  constructor(
    private readonly target: UnlinkTarget,
    private readonly finish: (unlinked: boolean) => void,
    /** Ends when the feature is turned off. */
    private readonly feature: AbortSignal,
  ) {}

  start(): void {
    this.feature.addEventListener("abort", this.#featureEnded, { once: true });
    void this.#read();
  }

  close(): void {
    this.#closed = true;
    this.feature.removeEventListener("abort", this.#featureEnded);
  }

  leave(): void {
    if (!this.#unlinking()) {
      this.finish(false);
    }
  }

  async unlink(): Promise<void> {
    const preview = this.#preview();
    if (!preview || !this.canUnlink()) {
      return;
    }
    this.#unlinking.set(true);
    this.#error.set(null);
    let result: UnlinkResult;
    try {
      result = await this.target.client.request<UnlinkResult>("openclawId.authority", {
        action: "unlink",
        clawId: preview.claw_id,
      });
    } catch (cause) {
      this.#error.set(openClawIdUiError(cause, "unlink"));
      return;
    } finally {
      this.#unlinking.set(false);
    }
    reportUnlinked(result);
    this.finish(true);
  }

  readonly #featureEnded = () => this.leave();

  async #read(): Promise<void> {
    try {
      const preview = await this.target.client.request<UnlinkPreview>("openclawId.authority", {
        action: "unlink_preview",
      });
      if (!this.#closed) {
        this.#preview.set(preview);
      }
    } catch (cause) {
      if (!this.#closed) {
        this.#error.set(openClawIdUiError(cause, "setup"));
      }
    } finally {
      this.#loading.set(false);
    }
  }
}
