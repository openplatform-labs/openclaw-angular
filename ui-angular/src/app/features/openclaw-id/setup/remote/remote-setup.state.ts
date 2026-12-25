import { computed, signal, untracked, type WritableSignal } from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { readGatewayOperatorAccess } from "@ui/app/operator-access.ts";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import { automationRecovery } from "@ui/lib/cron/reset-recovery.ts";
import type { RecoveryKitDetails } from "@ui/lib/openclaw-id/kit-export.ts";
import {
  canSetUpRemoteAccess,
  distinguishMembers,
  prepareRemoteSetup,
  supportsOwnerKit,
  type FormerPeople,
  type RemoteSetupApproval,
} from "@ui/lib/openclaw-id/remote-setup.ts";
import type { OpenClawIdSignedIn, OpenClawIdStatusResult } from "@ui/lib/openclaw-id/types.ts";
import { openClawIdErrorCode } from "@ui/lib/openclaw-id/ui-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { showConfirmDialog, type ConfirmDialogOptions } from "../../../../core/dialogs/ui-dialogs";
import { showDeviceSignInDialog } from "../../account/device-sign-in/device-sign-in-dialog";
import type { OpenClawIdDialogState } from "../../account/dialogs/open-dialog";
import { profileNotice, type ProfileNotice } from "../../account/setup-profile-notice";
import {
  guardOpenClawIdAccount,
  requestOpenClawIdLinkCode,
  signInWithOpenClawId,
} from "../../account/substitutes/account";
import {
  hasInsecureDiscovery,
  isPreparation,
  notReachableYet,
  remoteRefusal,
  type RemoteRefusal,
  type RemoteSetupOptions,
  type RemoteSetupOutcome,
  type RemoteSetupStep,
} from "./remote-setup-types";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);
registerEnglishCatalog(registerOpenClawIdEnglish);

/** What the setup needs from outside: the account, the keys, and questions to the person. */
export const REMOTE_SETUP_SERVICES = {
  signIn: signInWithOpenClawId,
  signInOnDevice: showDeviceSignInDialog,
  requestLinkCode: requestOpenClawIdLinkCode,
  guardAccount: guardOpenClawIdAccount,
  supportsOwnerKit,
  prepare: prepareRemoteSetup,
  confirm: showConfirmDialog,
};
export type RemoteSetupServices = typeof REMOTE_SETUP_SERVICES;

type PreparedSetup = Awaited<ReturnType<typeof prepareRemoteSetup>>;
type CheckedName = { readonly hostname: string; readonly available: boolean };

// Leaves time for the Gateway and Discovery to accept the confirmation before the approval expires.
const APPROVAL_MARGIN_MS = 15_000;
/** A sign-in that ends sooner than this does not last through the next step. */
const SIGN_IN_MARGIN_MS = 60_000;

/**
 * Sets up the remote access of this Claw, or moves an older one to the current protocol. The
 * Gateway keeps the truth: after every interruption the status says at which step to go on.
 *
 * The recovery kit, the sign-in and the approval live here only, and only until the step is over
 * that needs them.
 */
export class RemoteSetupState implements OpenClawIdDialogState {
  readonly #status: WritableSignal<OpenClawIdStatusResult>;
  readonly #step = signal<RemoteSetupStep>("progress");
  readonly #message = signal("");
  readonly #busy = signal(false);
  readonly #signingIn = signal(false);
  readonly #httpsRefused = signal(false);
  readonly #excluded = signal<ReadonlySet<string>>(new Set());
  readonly #name = signal("claw");
  readonly #checked = signal<CheckedName | null>(null);
  readonly #prepared = signal<PreparedSetup | null>(null);
  readonly #kit = signal<RecoveryKitDetails | null>(null);
  readonly #approval = signal<RemoteSetupApproval | null>(null);
  readonly #saved = signal(false);
  readonly #matched = signal(false);
  readonly #people = signal<FormerPeople | null>(null);
  readonly #peopleError = signal(false);
  readonly #profile = signal<ProfileNotice | null>(null);
  readonly #recoveryRevision = signal(0);

  readonly #usesDeviceCode: boolean;
  readonly #lifetime = new AbortController();
  #account: OpenClawIdSignedIn | null = null;
  #ownerAccountId: string | undefined;
  #signedInAs: string | undefined;
  #linkCode = "";
  #checkAccount: () => void = () => {};
  /** The Gateway holds a setup of this dialog that has to be cancelled or finished. */
  #attempt = false;
  /** The commit was sent. Nothing can be cancelled from here on. */
  #switching = false;
  #cancelling = false;
  #running = false;
  #closed = false;
  #peopleRead = 0;
  #stops: (() => unknown)[] = [];
  #stopRecovery: (() => unknown) | undefined;

  readonly step = this.#step.asReadonly();
  readonly busy = this.#busy.asReadonly();
  /** Waits for the person to sign in elsewhere. The dialog can be closed meanwhile. */
  readonly signingIn = this.#signingIn.asReadonly();
  readonly name = this.#name.asReadonly();
  readonly checked = this.#checked.asReadonly();
  readonly saved = this.#saved.asReadonly();
  readonly matched = this.#matched.asReadonly();
  readonly people = this.#people.asReadonly();
  readonly peopleError = this.#peopleError.asReadonly();
  readonly profile = this.#profile.asReadonly();
  readonly upgrade = computed(() => this.#status().upgrade ?? null);
  readonly resumes = computed(() => Boolean(this.#status().pendingSetup));
  readonly link = computed(() => this.#status().link);
  readonly hostname = computed(() => {
    const { pendingSetup, link } = this.#status();
    return (
      this.upgrade()?.hostname ??
      pendingSetup?.hostname ??
      this.#checked()?.hostname ??
      link.hostname ??
      ""
    );
  });
  /** The kit to save, while the person saves it. */
  readonly kit = this.#kit.asReadonly();
  readonly kitId = computed(() => this.#prepared()?.kitId ?? "");

  readonly members = computed(() => distinguishMembers(this.upgrade()?.members ?? []));
  /** Members without a role cannot be invited back here. */
  readonly eligible = computed(() =>
    this.members().flatMap(({ accountId, label, role }) =>
      role === null ? [] : [{ accountId, label, role }],
    ),
  );
  readonly selected = computed(() =>
    this.eligible().filter(({ accountId }) => !this.#excluded().has(accountId)),
  );

  readonly needsHttps = computed(
    () =>
      this.#step() === "changes" &&
      this.upgrade() !== null &&
      (this.#httpsRefused() || hasInsecureDiscovery(this.#status())),
  );
  readonly message = computed(() =>
    this.needsHttps() ? t("openclawId.remoteRequiresHttps") : this.#message(),
  );
  /** Not everyone and everything is back yet. */
  readonly incomplete = computed(() => {
    const people = this.#people();
    return (
      this.#step() === "people" &&
      people !== null &&
      (people.ownerDevices.some(({ state }) => state !== "reconnected") ||
        people.members.some(({ state }) => state !== "joined") ||
        people.nodes.some(({ state }) => state !== "paired") ||
        this.#peopleError() ||
        this.#hasPausedAutomations())
    );
  });
  /** An upgrade that this dialog did not start, for example after a reload. */
  readonly canRecover = computed(
    () => this.#step() === "progress" && isPreparation(this.#status()) && !this.#attemptSignal(),
  );
  readonly canClose = computed(
    () => !this.#busy() || this.#step() === "progress" || this.#signingIn(),
  );
  readonly canAdvance = computed(() => {
    if (this.#busy() || this.needsHttps()) {
      return false;
    }
    switch (this.#step()) {
      case "kit":
        return this.#saved();
      case "confirm":
        return this.#matched();
      case "address":
        return this.upgrade() !== null || Boolean(this.#name().trim());
      default:
        return true;
    }
  });
  readonly #attemptSignal = signal(false);

  constructor(
    readonly options: RemoteSetupOptions,
    private readonly finish: (outcome: RemoteSetupOutcome) => void,
    private readonly services: RemoteSetupServices = REMOTE_SETUP_SERVICES,
  ) {
    this.#status = signal(options.status);
    this.#usesDeviceCode = options.status.accountSignIn === "device";
  }

  start(): void {
    const { gateway, status, interrupted } = this.options;
    this.#stops = [
      gateway.subscribe(() => {
        if (!this.current()) {
          this.finish(false);
        }
      }),
      gateway.subscribeEvents(({ event, payload }) => {
        if (
          event !== "openclawId.people.changed" ||
          asNullableRecord(payload)?.["activityOnly"] === true
        ) {
          return;
        }
        const step = untracked(this.#step);
        if (step === "people") {
          void this.readPeople();
        } else if (step === "progress" && !this.#running) {
          void this.run(() => this.#refresh());
        }
      }),
    ];
    void this.run(() => this.#reconcile(status, interrupted));
  }

  close(): void {
    this.#closed = true;
    this.#lifetime.abort();
    this.#stopRecovery?.();
    for (const stop of this.#stops.splice(0)) {
      stop();
    }
    this.#prepared.set(null);
    this.#kit.set(null);
    this.#approval.set(null);
    this.#account = null;
    this.#linkCode = "";
  }

  /** The dialog is open and still belongs to the connection it was opened for. */
  readonly current = (): boolean => {
    const { gateway, client, revision } = this.options;
    return (
      !this.#closed &&
      gateway.snapshot.phase === "connected" &&
      gateway.snapshot.client === client &&
      gateway.connectionRevision === revision &&
      readGatewayOperatorAccess(gateway.snapshot).canAdmin
    );
  };

  isInvited(accountId: string): boolean {
    return this.selected().some((member) => member.accountId === accountId);
  }

  invite(accountId: string, include: boolean): void {
    this.#excluded.update((previous) => {
      const next = new Set(previous);
      if (include) {
        next.delete(accountId);
      } else {
        next.add(accountId);
      }
      return next;
    });
  }

  inviteAll(include: boolean): void {
    this.#excluded.set(
      new Set(include ? [] : untracked(this.members).map(({ accountId }) => accountId)),
    );
  }

  rename(name: string): void {
    this.#checked.set(null);
    this.#name.set(name);
  }

  setSaved(saved: boolean): void {
    this.#saved.set(saved);
  }

  setMatched(matched: boolean): void {
    this.#matched.set(matched);
  }

  setProfile(notice: ProfileNotice | null): void {
    this.#profile.set(notice);
  }

  /** Goes on in the page Access with one request. */
  review(search: string): void {
    this.finish({ search });
  }

  /** The person closes the dialog. An attempt of this dialog is cancelled first. */
  leave(): void {
    const step = untracked(this.#step);
    const signingIn = untracked(this.#signingIn);
    if (this.#running && step !== "progress" && !signingIn) {
      return;
    }
    if (!this.#attempt || this.#switching || step === "cancel") {
      this.finish(false);
      return;
    }
    if (step === "expired" && signingIn) {
      this.#cancelling = true;
      void this.#cancelAndClose().catch(() => {
        this.#cancelling = false;
        if (!this.current()) {
          this.finish(false);
          return;
        }
        this.#step.set("cancel");
        this.#message.set(t("openclawId.remoteCancelPending"));
      });
      return;
    }
    void this.run(() => this.#cancelAndClose());
  }

  /** The main button of the step. */
  advance(): Promise<void> {
    return this.run(() => this.#advance());
  }

  /** Signs in to cancel an upgrade that this dialog did not start. */
  recover(): Promise<void> {
    return this.run(() => this.#signIn());
  }

  /** Asks the person. The question ends with this dialog. */
  ask(question: ConfirmDialogOptions): Promise<boolean> {
    return this.services.confirm({ ...question, signal: this.#lifetime.signal });
  }

  /** One piece of work at a time. Tells what went wrong, or where the setup stands now. */
  readonly run = async (work: () => Promise<void>): Promise<void> => {
    if (this.#running || !this.current()) {
      return;
    }
    this.#running = true;
    this.#busy.set(true);
    if (untracked(this.#step) !== "failed") {
      this.#message.set("");
    }
    try {
      await work();
    } catch (error) {
      if (this.current()) {
        this.#explain(error);
      }
    } finally {
      this.#running = false;
      if (this.current()) {
        this.#busy.set(false);
      }
    }
  };

  async readPeople(): Promise<void> {
    const read = ++this.#peopleRead;
    const latest = () => this.current() && read === this.#peopleRead;
    try {
      const people = await this.#formerPeople();
      if (!latest() || untracked(this.#step) !== "people") {
        return;
      }
      if (!people) {
        this.finish(true);
        return;
      }
      this.#peopleError.set(false);
      this.#people.set(people);
    } catch {
      if (latest()) {
        this.#peopleError.set(true);
      }
    }
  }

  #explain(error: unknown): void {
    const step = untracked(this.#step);
    const refusal = remoteRefusal(error);
    if (
      step === "cancel" ||
      (this.#attempt &&
        !this.#switching &&
        (openClawIdErrorCode(error) === "setup_refused" || this.#signInEndsWithin(0)))
    ) {
      this.#step.set("cancel");
      this.#message.set(
        refusal
          ? `${t(refusal)} ${t("openclawId.remoteCancelPending")}`
          : t("openclawId.remoteCancelPending"),
      );
    } else if (refusal === "openclawId.remoteRequiresHttps" && !this.#switching) {
      this.#httpsRefused.set(true);
      this.#step.set("changes");
    } else if (step === "people") {
      this.#message.set(t("openclawId.remoteDismissError"));
    } else if (this.#switching || step === "progress") {
      this.#step.set("progress");
      this.#message.set(t("openclawId.remoteUnknown"));
    } else {
      this.#message.set(t(refusal ?? "openclawId.remoteError"));
      this.#step.set("failed");
    }
  }

  // The status of the Gateway.

  #readStatus(): Promise<OpenClawIdStatusResult> {
    return this.options.client.request<OpenClawIdStatusResult>("openclawId.status", {});
  }

  #formerPeople(): Promise<FormerPeople | null> {
    return this.options.client.request<FormerPeople | null>("openclawId.formerPeople", {});
  }

  async #refresh(interrupted = true): Promise<void> {
    await this.#reconcile(await this.#readStatus(), interrupted);
  }

  /** Goes to the step that belongs to `next`. `interrupted` tells that an attempt came to nothing. */
  async #reconcile(
    next: OpenClawIdStatusResult,
    interrupted: boolean,
    refusal?: RemoteRefusal,
  ): Promise<void> {
    if (!this.current()) {
      return;
    }
    const { upgrade } = next;
    if (
      next.channel === "local_operator" &&
      upgrade?.state === "available" &&
      refusal === "openclawId.remoteMembersChanged"
    ) {
      this.#keepReviewed(upgrade.members ?? []);
      this.#resetAttempt();
      this.#status.set(next);
      this.#message.set(t(refusal));
      await this.#showChanges(next);
      return;
    }
    this.#status.set(next);
    this.#message.set(upgrade?.reason ?? "");
    if (!canSetUpRemoteAccess(next)) {
      this.finish(false);
      return;
    }
    if (next.setupProblem) {
      this.#message.set(next.setupProblem);
      this.#step.set("failed");
      return;
    }
    if (next.pendingSetup) {
      if (this.#switching) {
        this.#message.set(
          t(
            refusal && refusal !== "openclawId.remoteProfilesChanged"
              ? refusal
              : "openclawId.remotePending",
          ),
        );
      }
      this.#switching = false;
      this.#setAttempt(false);
      this.#step.set("sign");
      return;
    }
    if (upgrade?.state === "failed" || upgrade?.state === "unavailable") {
      this.#message.set(upgrade.reason ?? t("openclawId.remoteError"));
      this.#step.set("failed");
      return;
    }
    if (upgrade && upgrade.state !== "available") {
      this.#resetAttempt(true);
      this.#step.set("progress");
      return;
    }
    if (next.protocol?.active === "v2" && next.link.linked) {
      await this.#showResult(next);
      return;
    }
    if (interrupted) {
      this.options.attempt(false);
      this.#message.set(
        upgrade?.reason ??
          t(refusal ?? (upgrade ? "openclawId.remoteRetry" : "openclawId.remoteError")),
      );
      this.#step.set("failed");
      return;
    }
    await this.#showChanges(next);
  }

  async #showChanges(next: OpenClawIdStatusResult): Promise<void> {
    const unsupported =
      next.upgrade && !hasInsecureDiscovery(next) && !(await this.services.supportsOwnerKit());
    this.#step.set(unsupported ? "unsupported" : "changes");
  }

  async #showResult(next: OpenClawIdStatusResult): Promise<void> {
    this.options.attempt(false);
    const waiting = notReachableYet(next);
    if (waiting) {
      this.#step.set("progress");
      this.#message.set(t(waiting));
      return;
    }
    const people = next.channel === "local_operator" ? await this.#formerPeople() : null;
    if (!this.current()) {
      return;
    }
    this.#people.set(people);
    this.#step.set(people ? "people" : "done");
    if (people && !this.#stopRecovery) {
      this.#stopRecovery = automationRecovery(this.options.gateway).subscribe(() =>
        this.#recoveryRevision.update((revision) => revision + 1),
      );
    }
  }

  /** Automations that the upgrade paused, or an answer about them that is still missing. */
  #hasPausedAutomations(): boolean {
    this.#recoveryRevision();
    const { state } = automationRecovery(this.options.gateway);
    return !state.loaded || state.jobs.length > 0 || Boolean(state.error) || state.busy;
  }

  /** Leaves out whom the person has not seen with this role. */
  #keepReviewed(members: readonly { accountId: string; role: string | null }[]): void {
    const reviewed = new Map(
      untracked(this.selected).map(({ accountId, role }) => [accountId, role]),
    );
    this.#excluded.set(
      new Set(
        members
          .filter(({ accountId, role }) => reviewed.get(accountId) !== role)
          .map(({ accountId }) => accountId),
      ),
    );
  }

  // Cancelling.

  #setAttempt(attempt: boolean): void {
    this.#attempt = attempt;
    this.#attemptSignal.set(attempt);
  }

  #resetAttempt(underWay = false): void {
    this.#setAttempt(false);
    this.#switching = false;
    this.options.attempt(underWay);
    this.#dropKit();
    this.#approval.set(null);
    this.#saved.set(false);
    this.#matched.set(false);
    this.#checked.set(null);
  }

  #dropKit(): void {
    this.#prepared.set(null);
    this.#kit.set(null);
  }

  async #cancel(): Promise<void> {
    const recovering = untracked(this.canRecover);
    if (!this.current() || this.#switching || (!this.#attempt && !recovering)) {
      return;
    }
    try {
      await this.options.client.request("openclawId.authority", {
        action: "setup_cancel",
        ...(this.#attempt && this.#usesDeviceCode ? { idToken: this.#signedIn().idToken } : {}),
      });
    } catch (error) {
      const upgrade = untracked(this.upgrade);
      if (!this.current() || !upgrade) {
        throw error;
      }
      const latest = await this.#readStatus();
      if (recovering) {
        await this.#followRefusedRecovery(latest, error);
        return;
      }
      if (latest.upgrade?.state !== "available" || latest.upgrade.hostname !== upgrade.hostname) {
        throw error;
      }
    }
    if (!this.current()) {
      return;
    }
    this.#setAttempt(false);
    this.options.attempt(false);
    if (recovering) {
      await this.#refresh(false);
    }
  }

  async #followRefusedRecovery(latest: OpenClawIdStatusResult, error: unknown): Promise<void> {
    if (this.current() && latest.upgrade?.state === "available") {
      this.options.attempt(false);
    }
    await this.#reconcile(latest, false);
    if (this.current() && isPreparation(latest)) {
      this.#message.set(
        t(
          openClawIdErrorCode(error) === "setup_refused"
            ? "openclawId.remoteCancelRefused"
            : "openclawId.remoteError",
        ),
      );
    }
  }

  async #cancelAndClose(): Promise<void> {
    await this.#cancel();
    if (this.current() && (untracked(this.#prepared) || untracked(this.#saved))) {
      showToast({ severity: "info", message: t("openclawId.remoteCancelled") });
    }
    this.finish(false);
  }

  // The steps.

  async #advance(): Promise<void> {
    switch (untracked(this.#step)) {
      case "failed":
        await this.#cancel();
        this.#resetAttempt();
        await this.#refresh(false);
        return;
      case "changes":
        if (untracked(this.upgrade)) {
          if (!untracked(this.needsHttps)) {
            await this.#signIn();
          }
        } else {
          this.#step.set((await this.services.supportsOwnerKit()) ? "sign" : "unsupported");
        }
        return;
      case "cancel":
      case "expired":
      case "sign":
        await this.#signIn();
        return;
      case "address":
        await this.#prepare();
        return;
      case "kit":
        if (untracked(this.#saved)) {
          await this.#authorize();
        }
        return;
      case "confirm":
        if (untracked(this.#matched)) {
          await this.#publish(untracked(this.#approval));
        }
        return;
      case "progress":
        await this.#refresh();
        return;
      case "people":
        await this.#dismissPeople();
        return;
      case "done":
      case "unsupported":
        this.finish(true);
    }
  }

  async #dismissPeople(): Promise<void> {
    if (
      untracked(this.incomplete) &&
      !(await this.ask({
        title: t("openclawId.remoteClearTitle"),
        message: t("openclawId.remoteClearBody"),
        confirmLabel: t("openclawId.remoteDismiss"),
      }))
    ) {
      return;
    }
    if (this.current()) {
      await this.options.client.request("openclawId.formerPeople", { dismiss: true });
      this.finish(true);
    }
  }

  // The account.

  #signedIn(): OpenClawIdSignedIn {
    if (!this.#account) {
      throw new Error("Missing sign-in");
    }
    return this.#account;
  }

  #signInEndsWithin(milliseconds: number): boolean {
    return this.#account !== null && this.#account.exp * 1000 <= Date.now() + milliseconds;
  }

  readonly #guard = (): void => {
    if (!this.current()) {
      throw new Error("Disconnected");
    }
    this.#checkAccount();
  };

  /** Asks for the account. Null when the person left the question or the step can go on without. */
  async #askSignIn(): Promise<OpenClawIdSignedIn | null> {
    const { client, basePath } = this.options;
    this.#signingIn.set(true);
    try {
      if (!this.#usesDeviceCode) {
        return await this.services.signIn({ client, basePath });
      }
      const done = await this.services.signInOnDevice({
        client,
        basePath,
        signal: this.#lifetime.signal,
      });
      return done?.signedIn ?? null;
    } catch (error) {
      if (this.current() && (untracked(this.canRecover) || untracked(this.#step) === "expired")) {
        this.#message.set(t("openclawId.error_signIn"));
        return null;
      }
      throw error;
    } finally {
      if (this.current()) {
        this.#signingIn.set(false);
      }
    }
  }

  async #signIn(): Promise<void> {
    const signedIn = await this.#askSignIn();
    if (!signedIn || !this.current() || this.#cancelling) {
      return;
    }
    const step = untracked(this.#step);
    if (untracked(this.canRecover)) {
      await this.#cancel();
      return;
    }
    if (step === "cancel") {
      if (signedIn.sub !== this.#account?.sub) {
        throw new Error("Setup account changed");
      }
      this.#account = signedIn;
      await this.#cancelAndClose();
      return;
    }
    if (step === "expired" && signedIn.sub !== this.#account?.sub) {
      this.#message.set(t("openclawId.remoteExpiredAccount"));
      return;
    }
    if (this.#signedInAs !== signedIn.sub) {
      this.#signedInAs = signedIn.sub;
      this.#ownerAccountId = undefined;
      this.#checked.set(null);
    }
    this.#account = signedIn;
    this.#checkAccount = this.services.guardAccount(signedIn);
    if (step === "expired") {
      await this.#authorize();
      return;
    }
    await this.#requestLinkCode(signedIn);
    if (untracked(this.#status).pendingSetup) {
      await this.#publish(null);
    } else if (untracked(this.upgrade)) {
      await this.#prepare();
    } else {
      this.#step.set("address");
    }
  }

  async #requestLinkCode(account: OpenClawIdSignedIn): Promise<void> {
    const code = await this.services.requestLinkCode(this.options.client, account);
    this.#guard();
    this.#linkCode = code;
  }

  /** An account without a profile here can only own the Claw when the person says so. */
  async #confirmOwner(): Promise<boolean> {
    const { sub, email, emailVerified } = this.#signedIn();
    const identity = email
      ? [
          t(emailVerified ? "openclawId.remoteOwnerEmail" : "openclawId.remoteOwnerUnverified", {
            email,
          }),
        ]
      : [];
    const confirmed = await this.ask({
      title: t("openclawId.remoteOwnerTitle"),
      message: [...identity, t("openclawId.remoteOwnerBody", { id: sub })].join(" "),
      confirmLabel: t("openclawId.remoteOwnerConfirm"),
    });
    this.#guard();
    this.#ownerAccountId = confirmed ? sub : undefined;
    return confirmed;
  }

  readonly #credential = (): { idToken?: string; ownerAccountId?: string } =>
    this.#usesDeviceCode
      ? {
          idToken: this.#signedIn().idToken,
          ...(this.#ownerAccountId ? { ownerAccountId: this.#ownerAccountId } : {}),
        }
      : {};

  // The keys.

  /** Checks a new name first. Then it creates the kit. */
  async #prepare(): Promise<void> {
    this.#guard();
    const { client } = this.options;
    const account = this.#signedIn();
    const upgrading = untracked(this.upgrade) !== null;
    if (!upgrading && !untracked(this.#checked)?.available) {
      const checked = await client.request<CheckedName>("openclawId.authority", {
        action: "check_name",
        name: untracked(this.#name).trim().toLowerCase(),
        enrollmentCode: this.#linkCode,
      });
      this.#checked.set(checked);
      return;
    }
    const hostname = untracked(this.hostname);
    if (!hostname) {
      throw new Error("Missing address");
    }
    let setup: PreparedSetup;
    try {
      setup = await this.services.prepare(
        client,
        {
          hostname,
          accountId: account.sub,
          audience: new URL(untracked(this.#status).services.discoveryUrl ?? "").origin,
        },
        this.#guard,
        () => {
          this.#setAttempt(true);
          this.options.attempt(upgrading);
        },
        this.#credential,
      );
    } catch (error) {
      if (openClawIdErrorCode(error) !== "account_unconfirmed" || this.#ownerAccountId) {
        throw error;
      }
      if (await this.#confirmOwner()) {
        await this.#prepare();
      } else {
        this.#step.set("sign");
      }
      return;
    }
    if (!this.current()) {
      return;
    }
    this.#setAttempt(true);
    this.#prepared.set(setup);
    this.#kit.set({
      kit: { text: setup.kit, rootFingerprint: setup.kitId },
      hostname: setup.hostname,
      owner: account.email,
      createdAt: new Date(),
      subject: setup.subject,
    });
    this.#step.set("kit");
  }

  #expire(): void {
    this.#approval.set(null);
    this.#matched.set(false);
    this.#step.set("expired");
  }

  /** Asks for the approval, which is limited in time, only after the kit was saved. */
  async #authorize(): Promise<void> {
    const setup = untracked(this.#prepared);
    if (!setup) {
      throw new Error("Missing setup");
    }
    if (this.#signInEndsWithin(SIGN_IN_MARGIN_MS)) {
      this.#expire();
      return;
    }
    try {
      await this.#requestLinkCode(this.#signedIn());
      this.#approval.set(await setup.approve());
    } catch (error) {
      if (
        this.current() &&
        (this.#signInEndsWithin(SIGN_IN_MARGIN_MS) || openClawIdErrorCode(error) === "signed_out")
      ) {
        this.#expire();
        return;
      }
      throw error;
    }
    this.#matched.set(false);
    this.#step.set("confirm");
  }

  /** Commits the approval, or goes on with a setup that the Gateway has already saved. */
  async #publish(approval: RemoteSetupApproval | null): Promise<void> {
    const { client } = this.options;
    const pending = untracked(this.#status).pendingSetup;
    if (!approval && !pending) {
      throw new Error("Missing setup");
    }
    if (
      approval &&
      (this.#signInEndsWithin(SIGN_IN_MARGIN_MS) ||
        Date.now() + APPROVAL_MARGIN_MS >= approval.expiresAtMs)
    ) {
      this.#expire();
      return;
    }
    const proof = approval
      ? {
          action: "setup_commit",
          ownerProof: await approval.prove(),
          bindingDigest: approval.bindingDigest,
        }
      : { action: "setup_resume", bindingDigest: pending?.bindingDigest };
    this.#guard();
    const reinvite =
      approval && untracked(this.upgrade) && untracked(this.members).length > 0
        ? {
            reinvite: {
              members: untracked(this.selected).map(({ accountId, role }) => ({ accountId, role })),
            },
          }
        : {};
    const owner = approval && this.#ownerAccountId ? { ownerAccountId: this.#ownerAccountId } : {};
    this.#switching = true;
    this.#step.set("progress");
    this.#dropKit();
    this.#approval.set(null);
    try {
      const { profileLink } = await client.request<{ profileLink?: string }>(
        "openclawId.authority",
        {
          ...proof,
          ...reinvite,
          confirmed: true,
          idToken: this.#signedIn().idToken,
          ...owner,
          enrollmentCode: this.#linkCode,
        },
      );
      this.#setAttempt(false);
      if (this.#usesDeviceCode) {
        this.#profile.set(
          profileLink === "link_approval_required"
            ? { message: t("openclawId.remoteOwnerNotLinked"), canLink: false }
            : profileNotice(profileLink ?? null),
        );
      }
    } catch (error) {
      await this.#followRefusedCommit(error);
      return;
    }
    if (this.current()) {
      await this.#refresh();
    }
  }

  /** A commit that failed may have been applied. The status tells. */
  async #followRefusedCommit(error: unknown): Promise<void> {
    if (!this.current()) {
      return;
    }
    let next = await this.#readStatus();
    if (
      this.#attempt &&
      (next.upgrade?.state === "preparing" ||
        (!next.upgrade && !next.pendingSetup && !next.link.linked))
    ) {
      this.#switching = false;
      await this.#cancel();
      if (!this.current()) {
        return;
      }
      next = await this.#readStatus();
    }
    await this.#reconcile(next, true, remoteRefusal(error));
  }
}
