import { computed, signal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import { announceOwnerDeviceKey, ensureOwnerDeviceSigner } from "@ui/lib/openclaw-id/device-key.ts";
import type { RecoveryKitDetails } from "@ui/lib/openclaw-id/kit-export.ts";
import {
  LINK_STEPS,
  runLinkSteps,
  watchRelay,
  type LinkStep,
  type LinkStepState,
} from "@ui/lib/openclaw-id/link-steps.ts";
import {
  createOpenClawIdCeremony,
  type OpenClawIdLinkPreparation,
} from "@ui/lib/openclaw-id/link.ts";
import type {
  OpenClawIdPublication,
  OpenClawIdSignedIn,
  OpenClawIdStatusResult,
} from "@ui/lib/openclaw-id/types.ts";
import { openClawIdUiError, type OpenClawIdUiError } from "@ui/lib/openclaw-id/ui-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { showConfirmDialog } from "../../../../core/dialogs/ui-dialogs";
import type { OpenClawIdDialogState } from "../../account/dialogs/open-dialog";
import { profileNotice, type ProfileNotice } from "../../account/setup-profile-notice";
import { requestOpenClawIdLinkCode } from "../../account/substitutes/account";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);
registerEnglishCatalog(registerOpenClawIdEnglish);

export type MakeReachableOptions = {
  readonly client: GatewayBrowserClient;
  readonly loaderDomain: string;
  readonly signedIn?: OpenClawIdSignedIn | null;
  /** Links the profile of this connection to the account as well. */
  readonly linkProfile?: boolean;
};

export type MakeReachableStep =
  | { readonly kind: "name" }
  | {
      readonly kind: "kit";
      readonly preparation: OpenClawIdLinkPreparation;
      readonly details: RecoveryKitDetails;
    }
  | { readonly kind: "linking"; readonly hostname: string }
  | {
      readonly kind: "done";
      readonly hostname: string;
      readonly publication: OpenClawIdPublication | null;
    }
  | { readonly kind: "failed"; readonly hostname: string };

export type NameCheck = { readonly hostname: string; readonly available: boolean };

/** What the setup needs from outside: the keys, the account, and questions to the person. */
export const MAKE_REACHABLE_SERVICES = {
  createCeremony: createOpenClawIdCeremony,
  ensureDevice: ensureOwnerDeviceSigner,
  announceDevice: announceOwnerDeviceKey,
  requestLinkCode: requestOpenClawIdLinkCode,
  confirm: showConfirmDialog,
};
export type MakeReachableServices = typeof MAKE_REACHABLE_SERVICES;

type Ceremony = ReturnType<typeof createOpenClawIdCeremony>;
type SignedStatements = Awaited<ReturnType<Ceremony["sign"]>>;

const DEFAULT_CLAW_NAME = "claw";

function publicationError(publication: OpenClawIdPublication | null): OpenClawIdUiError {
  if (publication?.state === "failed") {
    const mapped = openClawIdUiError(publication, "setup");
    if (publication.retryable === true) {
      return { ...mapped, message: `${mapped.message} ${t("openclawId.setupRetrying")}` };
    }
    return ["unavailable", "registration_unavailable"].includes(publication.code)
      ? { ...mapped, message: t("openclawId.publicationStopped") }
      : mapped;
  }
  return {
    message: t(
      publication?.state === "needs_enrollment_code"
        ? "openclawId.doneNeedsLinkCode"
        : "openclawId.publicationPending",
    ),
    detail: "",
  };
}

/**
 * Gives this Claw a public address: name, recovery kit, then the four steps of linking. The keys of
 * the kit exist only between its creation and the signature.
 */
export class MakeReachableState implements OpenClawIdDialogState {
  readonly #step = signal<MakeReachableStep>({ kind: "name" });
  readonly #saved = signal(false);
  readonly #preparing = signal(false);
  readonly #code = signal("");
  readonly #name = signal(DEFAULT_CLAW_NAME);
  readonly #check = signal<NameCheck | null>(null);
  readonly #nameError = signal<OpenClawIdUiError | null>(null);
  readonly #codeError = signal<OpenClawIdUiError | null>(null);
  readonly #cancelError = signal<OpenClawIdUiError | null>(null);
  readonly #profile = signal<ProfileNotice | null>(null);
  readonly #links = signal<Readonly<Record<LinkStep, LinkStepState>>>({
    sign: { state: "waiting" },
    pin: { state: "waiting" },
    reserve: { state: "waiting" },
    relay: { state: "waiting" },
  });
  readonly #codeFromAccount;
  readonly #ceremony: Ceremony;
  readonly #ended = new AbortController();
  #checks = 0;
  #relayTimer: ReturnType<typeof setTimeout> | undefined;

  readonly step = this.#step.asReadonly();
  readonly saved = this.#saved.asReadonly();
  readonly preparing = this.#preparing.asReadonly();
  readonly code = this.#code.asReadonly();
  readonly name = this.#name.asReadonly();
  readonly check = this.#check.asReadonly();
  readonly nameError = this.#nameError.asReadonly();
  readonly codeError = this.#codeError.asReadonly();
  /** Why the question before cancelling could not be asked. */
  readonly cancelError = this.#cancelError.asReadonly();
  readonly profile = this.#profile.asReadonly();
  readonly links = this.#links.asReadonly();
  /** Whether the account provides the link code. Otherwise the person enters one. */
  readonly codeFromAccount;

  readonly canPrepare = computed(() => {
    const { enrollmentCode, name } = this.#request();
    return Boolean(
      !this.#preparing() && enrollmentCode && name && this.#check()?.available !== false,
    );
  });
  readonly needsAttention = computed(
    () =>
      this.#profile() !== null ||
      LINK_STEPS.some((id) => ["warning", "failed"].includes(this.#links()[id].state)),
  );

  constructor(
    readonly options: MakeReachableOptions,
    private readonly finish: (linked: boolean) => void,
    private readonly services: MakeReachableServices = MAKE_REACHABLE_SERVICES,
  ) {
    this.#ceremony = services.createCeremony();
    this.#codeFromAccount = signal(Boolean(options.signedIn));
    this.codeFromAccount = this.#codeFromAccount.asReadonly();
  }

  start(): void {
    if (this.options.signedIn) {
      void this.#fillCode(this.options.signedIn);
    }
  }

  close(): void {
    this.#ended.abort();
    clearTimeout(this.#relayTimer);
    this.#ceremony.discard();
    this.#code.set("");
  }

  /** Whether the dialog is still there. */
  readonly active = (): boolean => !this.#ended.signal.aborted;

  enterCode(code: string): void {
    this.#code.set(code);
    this.#dropCheck();
  }

  enterName(name: string): void {
    this.#name.set(name);
    this.#dropCheck();
    this.#nameError.set(null);
  }

  setSaved(saved: boolean): void {
    this.#saved.set(saved);
  }

  setProfile(notice: ProfileNotice | null): void {
    this.#profile.set(notice);
  }

  /** What is wrong with a step of the link, for the person to read. */
  linkError(id: LinkStep): OpenClawIdUiError | null {
    const step = this.#step();
    const link = this.#links()[id];
    if (step.kind === "done" && id === "reserve" && step.publication?.state !== "published") {
      return publicationError(step.publication);
    }
    return "message" in link ? { message: link.message, detail: "" } : null;
  }

  async checkName(): Promise<void> {
    this.#dropCheck();
    this.#nameError.set(null);
    const request = this.#request();
    if (!request.enrollmentCode || !request.name) {
      return;
    }
    const check = this.#checks;
    try {
      const result = await this.options.client.request<NameCheck>("openclawId.authority", {
        action: "check_name",
        ...request,
      });
      if (check === this.#checks) {
        this.#check.set(result);
      }
    } catch (error) {
      if (check === this.#checks) {
        this.#nameError.set(openClawIdUiError(error, "setup"));
      }
    }
  }

  async prepare(): Promise<void> {
    if (!this.canPrepare() || !this.active()) {
      return;
    }
    this.#preparing.set(true);
    this.#nameError.set(null);
    const { client, signedIn } = this.options;
    try {
      const preparation = await client.request<OpenClawIdLinkPreparation>("openclawId.authority", {
        action: "prepare",
        ...this.#request(),
      });
      if (!this.active()) {
        return;
      }
      const kit = await this.#ceremony.createKit();
      if (!this.active()) {
        this.#ceremony.discard();
        return;
      }
      this.#saved.set(false);
      this.#step.set({
        kind: "kit",
        preparation,
        details: {
          kit,
          hostname: preparation.hostname,
          owner: signedIn?.email ?? signedIn?.name ?? null,
          createdAt: new Date(),
        },
      });
    } catch (error) {
      this.#nameError.set(openClawIdUiError(error, "setup"));
    } finally {
      this.#preparing.set(false);
    }
  }

  /** Signs with the keys of the kit, which end here, and has the Gateway publish the address. */
  async link(): Promise<void> {
    const step = this.#step();
    if (step.kind !== "kit" || !this.active()) {
      return;
    }
    const { preparation } = step;
    const { hostname } = preparation;
    this.#step.set({ kind: "linking", hostname });
    let signed: SignedStatements | undefined;
    let profileLink: string | null = null;
    try {
      const publication = await runLinkSteps(
        {
          sign: async () => {
            const device = await this.services.ensureDevice(preparation.claw_id);
            this.#ended.signal.throwIfAborted();
            signed = await this.#ceremony.sign(preparation, device, t("openclawId.thisBrowser"));
            this.#ceremony.discard();
          },
          commit: async () => {
            this.#ended.signal.throwIfAborted();
            const { client, linkProfile, signedIn } = this.options;
            const idToken = linkProfile ? signedIn?.idToken : undefined;
            const result = await client.request<{
              publication: OpenClawIdPublication | null;
              profileLink?: string | null;
            }>("openclawId.authority", {
              action: "commit",
              ...signed,
              enrollmentCode: this.#request().enrollmentCode,
              ...(idToken ? { idToken } : {}),
            });
            this.services.announceDevice();
            profileLink = result.profileLink ?? null;
            return result.publication;
          },
        },
        { notPublished: (outcome) => publicationError(outcome).message },
        this.#report,
      );
      this.#code.set("");
      if (this.options.linkProfile) {
        this.#profile.set(profileNotice(profileLink));
      }
      this.#step.set({ kind: "done", hostname, publication });
      this.#watchRelay();
    } catch (error) {
      this.#ceremony.discard();
      if (this.active()) {
        this.#step.set({ kind: "failed", hostname });
        showToast({ severity: "error", message: openClawIdUiError(error, "setup").message });
      }
    }
  }

  /** The kit is shown only once, so leaving it takes a question. Linking cannot be left. */
  async leave(): Promise<void> {
    const { kind } = this.#step();
    if (kind === "linking" || !this.active()) {
      return;
    }
    if (kind === "kit") {
      this.#cancelError.set(null);
      try {
        const leave = await this.services.confirm({
          title: t("common.cancel"),
          message: t("openclawId.kitBody"),
          confirmLabel: t("common.cancel"),
          cancelLabel: t("common.back"),
          signal: this.#ended.signal,
        });
        if (!leave) {
          return;
        }
      } catch (error) {
        this.#cancelError.set(openClawIdUiError(error, "setup"));
        return;
      }
    }
    if (this.active()) {
      this.finish(this.#step().kind === "done");
    }
  }

  async #fillCode(signedIn: OpenClawIdSignedIn): Promise<void> {
    try {
      const code = await this.services.requestLinkCode(this.options.client, signedIn);
      if (this.active()) {
        this.#code.set(code);
        await this.checkName();
      }
    } catch (error) {
      this.#codeFromAccount.set(false);
      this.#codeError.set(openClawIdUiError(error, "linkCode"));
    }
  }

  #request(): { enrollmentCode: string; name: string } {
    return { enrollmentCode: this.#code().trim(), name: this.#name().trim().toLowerCase() };
  }

  /** An answer that is still on its way is about other input. */
  #dropCheck(): void {
    this.#checks += 1;
    this.#check.set(null);
  }

  readonly #report = (id: LinkStep, state: LinkStepState): void =>
    this.#links.update((links) => ({ ...links, [id]: state }));

  #watchRelay(): void {
    void watchRelay(
      {
        relayOnline: async () => {
          const { status } = await this.options.client.request<OpenClawIdStatusResult>(
            "openclawId.status",
            {},
          );
          const { tunnel } = status;
          return (
            status.state === "on" && tunnel?.state === "running" && tunnel.relayOnline === true
          );
        },
        sleep: (ms) =>
          new Promise((resolve) => {
            this.#relayTimer = setTimeout(resolve, ms);
          }),
        active: this.active,
        now: () => Date.now(),
      },
      t("openclawId.stepRelayOffline"),
      this.#report,
    );
  }
}
