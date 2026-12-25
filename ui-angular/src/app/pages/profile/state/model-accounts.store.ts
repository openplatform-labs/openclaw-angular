import { computed, DestroyRef, inject, Injectable, InjectionToken, signal } from "@angular/core";
import type {
  UserModelAccount,
  UsersAuthConnectCatalogResult,
  WizardStep,
} from "@openclaw/gateway-protocol";
import type { ApplicationContext } from "@ui/app/context-types.ts";
import { hasOperatorWriteAccess } from "@ui/app/operator-access.ts";
import { registerModelAccountsEnglish } from "@ui/i18n/locales/en-model-accounts.ts";
import { modelAuthEventInvalidates } from "@ui/lib/model-auth-request-state.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  ModelAccountsState,
  type ModelAccountsTargetSource,
} from "@ui/pages/profile/model-accounts-state.ts";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { NavigationService } from "../../../core/routing/navigation.service";

registerEnglishCatalog(registerModelAccountsEnglish);

export type ModelAccountsTarget = ModelAccountsTargetSource & {
  /** Display name of the profile, when the owner of the target knows a better one. */
  personLabel?: () => string | null | undefined;
};

/** Whose accounts are managed. Provided by the owner of the profile state. */
export const MODEL_ACCOUNTS_TARGET = new InjectionToken<ModelAccountsTarget>("ModelAccountsTarget");

/** Option value that removes the personal account from a provider. */
export const GATEWAY_DEFAULT_ACCOUNT = "gateway-default";

export type ModelAccountOption = { value: string; label: string; description?: string };
export type ModelAccountRow = {
  provider: string;
  /** Selected option, GATEWAY_DEFAULT_ACCOUNT when no account is linked. */
  value: string;
  options: readonly ModelAccountOption[];
};
export type ModelAccountsInventoryPhase = "loading" | "failed" | "empty" | "ready";
export type ModelAccountsUnavailableReason = "disconnected" | "identity" | "write" | "profile";

type ExpectedLink =
  | { kind: "select"; provider: string; authProfileId: string }
  | { kind: "unlink"; provider: string };
/** A submitted change, shown until it settles or its connection is replaced. */
type Submission = {
  target: ModelAccountsState["target"];
  connected: boolean;
  hello: ModelAccountsState["hello"];
  generation: number;
  retired: Promise<void>;
  expected?: ExpectedLink;
};

/** Saved model accounts of one person. Provide it with MODEL_ACCOUNTS_TARGET in the section. */
@Injectable()
export class ModelAccountsStore {
  readonly #gateway = inject(GatewayService);
  readonly #navigation = inject(NavigationService);
  readonly #target = inject(MODEL_ACCOUNTS_TARGET);
  readonly #revision = signal(0);
  readonly #submission = signal<Submission | null>(null);
  readonly #statusCheck = signal<object | null>(null);
  readonly #state = new ModelAccountsState(this.#context(), { target: this.#target }, () =>
    this.#revision.update((value) => value + 1),
  );

  readonly #submitting = computed(() => {
    this.#revision();
    const submission = this.#submission();
    return submission && this.#isCurrent(submission) ? submission : null;
  });
  readonly #accounts = this.#read((state) => state.accounts);
  readonly #ownerLinks = this.#read((state) => state.links);
  readonly #links = computed(() => {
    const links = new Map(this.#ownerLinks().map((link) => [link.provider, link.authProfileId]));
    const expected = this.#submitting()?.expected;
    if (expected?.kind === "select") {
      links.set(expected.provider, expected.authProfileId);
    } else if (expected) {
      links.delete(expected.provider);
    }
    return links;
  });
  readonly #inventoryLoaded = this.#read((state) => state.inventoryLoaded);

  /** False when there is nothing to manage and nothing to explain. */
  readonly visible = this.#read(
    (state) => Boolean(state.target) || this.#target.read().gateway.phase === "connected",
  );
  readonly available = this.#read((state) => state.target !== null);
  readonly canAdmin = this.#read((state) => state.target?.canAdmin === true);
  readonly unavailableReason = this.#read((state): ModelAccountsUnavailableReason | null => {
    if (state.target) {
      return null;
    }
    const { gateway } = this.#target.read();
    if (gateway.phase !== "connected") {
      return "disconnected";
    }
    if (!this.#person()) {
      return "identity";
    }
    return hasOperatorWriteAccess(gateway.hello?.auth ?? null) ? "profile" : "write";
  });
  /** A submitted change has not settled. */
  readonly saving = computed(() => this.#submitting() !== null);
  readonly busy = this.#read((state) => state.busy);
  readonly cancelBusy = this.#read((state) => state.cancelBusy);
  readonly notice = this.#read((state) => state.notice);
  readonly error = this.#read((state) => state.error);

  readonly inventoryError = this.#read((state) => state.inventoryError);
  readonly hasMore = this.#read((state) => Boolean(state.nextCursor));
  readonly rows = computed<readonly ModelAccountRow[]>(() => {
    const accounts = Map.groupBy(this.#accounts(), (account) => account.provider);
    const links = this.#links();
    return [...new Set([...accounts.keys(), ...links.keys()])].map((provider) =>
      accountRow(provider, accounts.get(provider) ?? [], links.get(provider)),
    );
  });
  readonly inventoryPhase = computed<ModelAccountsInventoryPhase>(() => {
    if (this.rows().length > 0) {
      return "ready";
    }
    return this.inventoryError() ? "failed" : this.#inventoryLoaded() ? "empty" : "loading";
  });

  readonly signIn = this.#read((state) => state.signIn);
  readonly signInProvider = computed<UsersAuthConnectCatalogResult["providers"][number] | null>(
    () => {
      const choice = this.signIn();
      return choice?.providers.find((entry) => entry.id === choice.provider) ?? null;
    },
  );
  /** The catalog was read and offers nothing. */
  readonly noSignInMethods = computed(
    () => !this.busy() && !this.error() && this.signIn()?.providers.length === 0,
  );
  readonly canStartConnect = computed(
    () => !this.busy() && !this.saving() && Boolean(this.signIn()?.method),
  );
  readonly connecting = this.#read((state) => state.connectFlow !== null);
  readonly step = this.#read((state): WizardStep | null => state.connectFlow?.step ?? null);
  /** Unsent answer. A sensitive one is dropped as soon as it is submitted. */
  readonly stepValue = this.#read((state) => state.stepValue);
  readonly checkingStatus = computed(() => this.#statusCheck() !== null);
  readonly canCheckStatus = computed(() => this.#statusUnavailable() || this.checkingStatus());
  readonly #statusUnavailable = this.#read((state) => state.statusUnavailable);
  readonly linkDraft = this.#read((state) => state.linkDraft);

  /** Gateway address without credentials, query or fragment. */
  readonly gatewayEndpoint = this.#read((state) => {
    const client = state.target?.client ?? this.#target.read().gateway.client;
    const url = client ? URL.parse(client.gatewayUrl) : null;
    return url ? `${url.origin}${url.pathname}` : t("profilePage.modelAccounts.gatewayUnavailable");
  });
  readonly personLabel = this.#read((state) => {
    const person = this.#person();
    return person || state.target
      ? this.#target.personLabel?.() ||
          person?.name ||
          person?.email ||
          t("profilePage.modelAccounts.currentPerson")
      : t("profilePage.modelAccounts.noPerson");
  });

  constructor() {
    const state = this.#state;
    const sync = () => {
      const snapshot = this.#target.read();
      state.applySnapshot(snapshot);
      state.syncReconnect(snapshot.reconnect);
      state.publish();
    };
    const stopTarget = this.#target.subscribe(sync);
    const stopRefresh = this.#target.subscribeRefresh?.(() => void state.loadAccounts());
    this.#gateway.onEvent("*", (event) => {
      if (modelAuthEventInvalidates(event)) {
        void state.loadAccounts();
      }
    });
    sync();
    inject(DestroyRef).onDestroy(() => {
      stopRefresh?.();
      stopTarget();
      state.dispose();
    });
  }

  refresh(): void {
    void this.#state.loadAccounts();
  }

  loadMore(): void {
    if (this.#state.nextCursor && !this.#state.busy) {
      void this.#state.loadAccounts(this.#state.nextCursor);
    }
  }

  /** Applies a row option; GATEWAY_DEFAULT_ACCOUNT goes back to the shared account. */
  chooseAccount(provider: string, value: string): Promise<void> {
    if (value === GATEWAY_DEFAULT_ACCOUNT) {
      return this.#submit((state) => state.updateAccount("unlink", provider), {
        kind: "unlink",
        provider,
      });
    }
    const account = this.#state.accounts.find((entry) => entry.authProfileId === value);
    return this.#submit(
      (state) => state.updateAccount("select", value),
      account && { kind: "select", provider: account.provider, authProfileId: value },
    );
  }

  setLinkDraft(value: string): void {
    this.#state.setLinkDraft(value);
  }

  /** Links the drafted account id. Administrators only. */
  submitLink(): Promise<void> {
    const draft = this.#state.linkDraft.trim();
    return this.#submit((state) => state.updateAccount("link", draft));
  }

  openSignIn(provider?: string): void {
    if (this.#state.target && !this.#state.busy) {
      this.#state.openSignIn(provider);
    }
  }

  selectProvider(provider: string): void {
    this.#state.selectProvider(provider);
  }

  selectMethod(method: string): void {
    this.#state.selectMethod(method);
  }

  startConnect(): Promise<void> {
    return this.#submit((state) => state.startConnect());
  }

  setStepValue(stepId: string, value: unknown): void {
    this.#state.setStepValue(stepId, value);
  }

  answerStep(stepId: string, value: unknown): Promise<void> {
    return this.#submit((state) => state.answerStep(stepId, value));
  }

  /** Resolves to true once the sign-in is closed, so the view can restore focus. */
  async cancelSignIn(): Promise<boolean> {
    if (this.#state.connectFlow) {
      await this.#submit((state) => state.connectStatus("cancel"));
      return this.#state.notice === "cancelled";
    }
    this.#state.closeSignIn();
    return this.#state.signIn === null;
  }

  async checkStatus(): Promise<void> {
    if (this.#state.cancelBusy || !this.#state.connectStatus("status")) {
      return;
    }
    const receipt = this.#state.statusReceipt;
    this.#statusCheck.set(receipt);
    await receipt.result;
    this.#statusCheck.update((current) => (current === receipt ? null : current));
  }

  #context(): ApplicationContext {
    const navigation = this.#navigation;
    const context: Pick<ApplicationContext, "gateway" | "replace"> = {
      gateway: this.#gateway.store,
      replace: (routeId, options) => void navigation.replace(routeId, options),
    };
    // SAFETY: ModelAccountsState only calls replace() on its context.
    return context as ApplicationContext;
  }

  #read<T>(select: (state: ModelAccountsState) => T) {
    return computed(() => {
      this.#revision();
      return select(this.#state);
    });
  }

  #person() {
    const { gateway, identityId } = this.#target.read();
    return gateway.selfUser?.id === identityId ? gateway.selfUser : null;
  }

  #isCurrent(submission: Submission): boolean {
    const state = this.#state;
    return (
      state.target === submission.target &&
      state.connected === submission.connected &&
      state.hello === submission.hello &&
      state.generation === submission.generation &&
      state.actionRetired === submission.retired
    );
  }

  async #submit(
    command: (state: ModelAccountsState) => Promise<void> | undefined,
    expected?: ExpectedLink,
  ): Promise<void> {
    const state = this.#state;
    const previous = state.generation;
    const pending = command(state);
    if (!pending || state.generation === previous) {
      return pending;
    }
    const submission: Submission = {
      target: state.target,
      connected: state.connected,
      hello: state.hello,
      generation: state.generation,
      retired: state.actionRetired,
      expected,
    };
    this.#submission.set(submission);
    try {
      await Promise.race([pending, submission.retired]);
    } finally {
      this.#submission.update((current) => (current === submission ? null : current));
    }
  }
}

function accountRow(
  provider: string,
  accounts: readonly UserModelAccount[],
  linkedId: string | undefined,
): ModelAccountRow {
  const labels = new Map<string, number>();
  for (const { label } of accounts) {
    labels.set(label, (labels.get(label) ?? 0) + 1);
  }
  const options: ModelAccountOption[] = accounts.map((account) => {
    const kind = t(`profilePage.modelAccounts.authTypes.${account.authType}`);
    return {
      value: account.authProfileId,
      label: account.label,
      description: labels.get(account.label) === 1 ? kind : `${kind} · ${account.authProfileId}`,
    };
  });
  if (linkedId && !accounts.some((account) => account.authProfileId === linkedId)) {
    options.push({ value: linkedId, label: t("profilePage.modelAccounts.gatewayAccount") });
  }
  options.push({
    value: GATEWAY_DEFAULT_ACCOUNT,
    label: t("profilePage.modelAccounts.unlinkAction"),
  });
  return { provider, value: linkedId ?? GATEWAY_DEFAULT_ACCOUNT, options };
}
