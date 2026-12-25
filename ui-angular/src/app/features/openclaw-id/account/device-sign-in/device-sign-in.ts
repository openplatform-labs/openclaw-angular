import { computed, signal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import {
  beginOpenClawIdDeviceSignIn,
  finishOpenClawIdDeviceSignIn,
  type OpenClawIdDeviceSignIn,
  type OpenClawIdLinkOutcome,
} from "@ui/lib/openclaw-id/device-sign-in.ts";
import type { OpenClawIdSignedIn } from "@ui/lib/openclaw-id/types.ts";
import { openClawIdUiError, type OpenClawIdUiError } from "@ui/lib/openclaw-id/ui-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import type { OpenClawIdDialogState } from "../dialogs/open-dialog";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);
registerEnglishCatalog(registerOpenClawIdEnglish);

export type DeviceSignInRequest = {
  readonly client: GatewayBrowserClient;
  readonly basePath: string;
  /** Also links the account to the profile of this connection. */
  readonly link?: boolean;
};

export type DeviceSignInResult = {
  readonly signedIn: OpenClawIdSignedIn;
  readonly link?: OpenClawIdLinkOutcome;
};

/** Signs in with a code that the person confirms at OpenClaw ID, while the Gateway asks for it. */
export class DeviceSignIn implements OpenClawIdDialogState {
  readonly #started = signal<OpenClawIdDeviceSignIn | null>(null);
  readonly #error = signal<OpenClawIdUiError | null>(null);
  readonly #stop = new AbortController();

  readonly code = computed(() => this.#started()?.userCode ?? null);
  /** The page of OpenClaw ID that confirms the code. */
  readonly url = computed(() => {
    const started = this.#started();
    return started ? (started.verificationUriComplete ?? started.verificationUri) : null;
  });
  readonly error = this.#error.asReadonly();

  constructor(
    private readonly request: DeviceSignInRequest,
    private readonly finish: (result: DeviceSignInResult) => void,
  ) {}

  start(): void {
    void this.#run();
  }

  close(): void {
    this.#stop.abort();
    this.#started.set(null);
  }

  async #run(): Promise<void> {
    const { client, basePath, link } = this.request;
    const { signal: stopped } = this.#stop;
    try {
      const started = await beginOpenClawIdDeviceSignIn(client);
      stopped.throwIfAborted();
      this.#started.set(started);
      const result = await finishOpenClawIdDeviceSignIn({
        client,
        started,
        basePath,
        signal: stopped,
        link,
      });
      if (!link) {
        showToast({
          severity: "success",
          message: t("openclawId.signedIn", {
            account: result.signedIn.email ?? t("openclawId.accountFallback"),
          }),
        });
      }
      this.finish(result);
    } catch (error) {
      if (!stopped.aborted) {
        this.#started.set(null);
        this.#error.set(openClawIdUiError(error, "signIn"));
      }
    }
  }
}
