import { computed, DestroyRef, effect, inject, signal, untracked } from "@angular/core";
import type {
  PluginCredentialInspection,
  PluginsCredentialsInspectResult,
} from "@openclaw/gateway-protocol";
import {
  isSecretRef,
  isValidSecretRef,
  type SecretRef,
  type SecretRefSource,
} from "@openclaw-src/secrets/ref-contract.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { REDACTED_SENTINEL } from "@ui/lib/config-form-utils.ts";
import type { ConfigFieldFailureReporter } from "@ui/lib/config/config-gateway-operations.ts";
import { currentConfigObject } from "@ui/lib/config/config-state-model.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import type { GatewayConnectionScope } from "@ui/lib/gateway-connection-lifecycle.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import {
  credentialSources,
  resolveCredentialProviders,
} from "@ui/pages/plugins/credential-providers.ts";
import type { PluginCredentialEditorProps } from "./settings-types";

registerPluginManagementEnglish();

const FAILURE_COPY = {
  rejected: "pluginsPage.credentials.referenceSaveRejected",
  deferred: "pluginsPage.credentials.referenceSaveDeferred",
  recovery: "pluginsPage.credentials.referenceRecoveryBlocked",
  "discard-read-failed": "pluginsPage.credentials.referenceDiscardReadFailed",
} as const;
const EMPTY_REFERENCE: SecretRef = { source: "env", provider: "default", id: "" };

type DialogFailure = keyof typeof FAILURE_COPY;
type Operation = { kind: "save" | "discard" };
type Read =
  { status: "idle" | "loading" } | { status: "failed"; kind: "stale" | "inspect"; message: string };

export type CredentialReferenceDialog = {
  reference: SecretRef;
  sources: readonly { value: SecretRefSource; label: string }[];
  /** Null value: type the name of another provider. */
  providers: readonly { value: string | null; label: string; description?: string }[];
  customProvider: boolean;
  /** Help for the identifier of the chosen source. */
  help: string;
  /** Set for a credential from the environment, which is only shown. */
  environment: string | null;
  unresolved: boolean;
  /** The fields cannot be edited now. */
  blocked: boolean;
  busy: boolean;
  saving: boolean;
  canSave: boolean;
  canRetry: boolean;
  /** Config recovery is needed first, so the dialog can only be closed. */
  recoveryBlocked: boolean;
  failure: { tone: "warning" | "danger"; title: string; description: string } | null;
};

export type CredentialEditorView = {
  kind: "literal" | "reference" | "environment";
  label: string;
  /** Where the credential comes from, for a reference or the environment. */
  source: string | null;
  referenceId: string | null;
  /** What the input shows. Empty for a stored value that is not revealed. */
  literal: string;
  placeholder: string;
  /** A value is stored, and typing replaces it. */
  configured: boolean;
  /** OpenClaw cannot use the stored value. */
  invalidStored: boolean;
  revealed: boolean;
  canReveal: boolean;
  disabled: boolean;
  loading: boolean;
  canOpenReference: boolean;
  signupUrl: string | null;
  /** The stored credential could not be read. */
  readError: string | null;
};

/**
 * One credential of a plugin: a typed secret or a reference to one. Call it in the injection
 * context of the field. Typed and revealed values stay in memory here, and are dropped when the
 * plugin, field, gateway or access changes and when the field is destroyed.
 */
export function createPluginCredentialEditor(props: () => PluginCredentialEditorProps) {
  const inspection = signal<PluginCredentialInspection | null>(null);
  const read = signal<Read>({ status: "idle" });
  const literal = signal("");
  const revealed = signal(false);
  const dialogOpen = signal(false);
  const dialogFailure = signal<DialogFailure | null>(null);
  const reference = signal<SecretRef>(EMPTY_REFERENCE);
  const customProvider = signal(false);
  const operation = signal<Operation | null>(null);
  let generation = 0;
  let connection: GatewayConnectionScope | null = null;
  let destroyed = false;
  /** The dialog sent a reference that is not confirmed, so closing it has to discard that. */
  let referenceSubmitted = false;
  let submittedWithEnter = false;

  const fieldKey = () => JSON.stringify([props().context.pluginId, props().field.path]);
  const recoveryBlocked = () => props().context.configState.configRecoveryError !== null;

  const source = computed(
    () => {
      const { gateway, baseHash, canInspect } = props().context;
      return {
        field: fieldKey(),
        gateway,
        client: gateway.client,
        epoch: gateway.epoch,
        connected: gateway.connected,
        baseHash,
        canInspect,
      };
    },
    {
      equal: (left, right) =>
        left.field === right.field &&
        left.gateway === right.gateway &&
        left.client === right.client &&
        left.epoch === right.epoch &&
        left.baseHash === right.baseHash &&
        left.canInspect === right.canInspect,
    },
  );
  let previous: ReturnType<typeof source> | undefined;

  effect(() => {
    const next = source();
    untracked(() => {
      const last = previous;
      previous = next;
      adoptSource(next, last);
    });
  });
  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
    generation += 1;
    operation.set(null);
    clearDraft();
    inspection.set(null);
  });

  function clearDraft(): void {
    submittedWithEnter = false;
    referenceSubmitted = false;
    literal.set("");
    revealed.set(false);
    dialogOpen.set(false);
    reference.set(EMPTY_REFERENCE);
  }

  function adoptSource(
    next: ReturnType<typeof source>,
    last: ReturnType<typeof source> | undefined,
  ): void {
    const replaced =
      next.gateway !== last?.gateway ||
      next.client !== last?.client ||
      next.field !== last?.field ||
      (next.connected && !next.canInspect);
    const editingReference = dialogOpen() && operation()?.kind !== "save";
    revealed.set(false);
    if (replaced) {
      clearDraft();
    }
    if (replaced || next.epoch !== last?.epoch) {
      operation.set(null);
      dialogFailure.set(null);
    }
    read.set({ status: "idle" });
    inspection.update((current) => (replaced ? null : withoutValue(current)));
    generation += 1;
    if (editingReference && !replaced && next.baseHash !== last?.baseHash) {
      // The open draft was based on a config that is gone.
      inspection.set(null);
      read.set({ status: "failed", kind: "stale", message: t("pluginsPage.credentials.stale") });
      return;
    }
    void inspect();
  }

  async function inspect(reveal = false): Promise<void> {
    const { gateway, pluginId, baseHash, canInspect } = props().context;
    const scope = gateway.capture();
    const request = ++generation;
    connection = scope;
    if (!canInspect || !scope || !baseHash) {
      read.set({ status: "idle" });
      return;
    }
    read.set({ status: "loading" });
    const current = () => request === generation && gateway.isCurrent(scope);
    try {
      const result = await scope.client.request<PluginsCredentialsInspectResult>(
        "plugins.credentials.inspect",
        { pluginId, path: props().field.path, baseHash, ...(reveal ? { reveal: true } : {}) },
      );
      if (!current()) {
        return;
      }
      if (result.baseHash !== props().context.baseHash) {
        read.set({ status: "failed", kind: "stale", message: t("pluginsPage.credentials.stale") });
        return;
      }
      const { credential } = result;
      inspection.set(reveal ? credential : withoutValue(credential));
      revealed.set(reveal && credential.kind === "literal" && credential.value !== undefined);
      read.set({ status: "idle" });
    } catch (error) {
      if (current()) {
        read.set({ status: "failed", kind: "inspect", message: formatUiError(error) });
      }
    }
  }

  async function submit(value: string | SecretRef, trigger?: "enter" | "blur"): Promise<void> {
    const { field, context } = props();
    if (
      field.disabled ||
      operation() ||
      !context.canInspect ||
      !connection ||
      !context.gateway.isCurrent(connection)
    ) {
      return;
    }
    submittedWithEnter ||= trigger === "enter";
    read.set({ status: "idle" });
    await run(value);
  }

  /** Saves a value, or without one discards the reference that was sent. */
  async function run(value: string | SecretRef | undefined): Promise<void> {
    const { context, field } = props();
    const { gateway } = context;
    const lifetime = context.getPresentationLifetime();
    const scope = connection;
    const owner = fieldKey();
    const admitted: Operation = { kind: value === undefined ? "discard" : "save" };
    const current = () =>
      operation() === admitted &&
      !destroyed &&
      props().context.gateway === gateway &&
      props().context.getPresentationLifetime() === lifetime &&
      scope !== null &&
      gateway.isCurrent(scope) &&
      fieldKey() === owner;
    const reportFailure: ConfigFieldFailureReporter = (reason) =>
      untracked(() => {
        if (!current()) {
          return false;
        }
        if (reason === "unconfirmed") {
          showToast({
            severity: "error",
            message: t(
              value === undefined
                ? "configView.discardUnconfirmed"
                : "pluginsPage.credentials.saveFailed",
            ),
          });
          return true;
        }
        if (!dialogOpen()) {
          return false;
        }
        dialogFailure.set(reason);
        return true;
      });
    const work = async () => {
      let acknowledged: boolean;
      try {
        acknowledged = await (value === undefined
          ? context.onDiscard(reportFailure)
          : context.onCommit(field.path, value, reportFailure));
      } catch {
        return;
      }
      if (acknowledged && current()) {
        referenceSubmitted = false;
        dialogOpen.set(false);
        if (value !== undefined) {
          submittedWithEnter = false;
          literal.set("");
        }
        await inspect();
      }
    };

    operation.set(admitted);
    dialogFailure.set(null);
    if (value !== undefined) {
      referenceSubmitted ||= dialogOpen();
    }
    await Promise.race([work(), lifetime]);
    if (operation() === admitted) {
      operation.set(null);
    }
  }

  /** What the user entered, also when a password manager filled the input without an event. */
  function entered(inputValue: string): string {
    return literal() || inputValue !== shownLiteral() ? inputValue : "";
  }

  const shownLiteral = computed(() => {
    const credential = inspection();
    return (
      literal() || (revealed() && credential?.kind === "literal" ? (credential.value ?? "") : "")
    );
  });
  const loading = computed(() => read().status === "loading");
  const environment = computed(() => {
    const credential = inspection();
    return credential?.kind === "environment" ? credential.envVar : null;
  });
  const disabled = computed(() => {
    const { field, context } = props();
    return Boolean(
      field.disabled ||
      operation()?.kind === "save" ||
      !context.canInspect ||
      !context.gateway.connected ||
      !context.baseHash,
    );
  });

  const view = computed((): CredentialEditorView => {
    const { field, descriptor, context } = props();
    const credential = inspection();
    const variable = environment();
    const saved = credential?.kind === "reference" ? credential.ref : null;
    const configuredRef = isSecretRef(field.value) ? field.value : null;
    const invalidStored = credential?.kind === "invalid";
    const isReference = !invalidStored && (saved ?? configuredRef) !== null;
    const configured = field.value === REDACTED_SENTINEL || credential?.kind === "literal";
    const failure = read();
    const ready = !loading() && credential !== null && context.canInspect;
    return {
      kind: variable ? "environment" : isReference ? "reference" : "literal",
      label: descriptor.label,
      source: variable
        ? t("pluginsPage.credentials.environment", { name: variable })
        : isReference
          ? t("pluginsPage.credentials.fromSource", {
              source: (saved ?? configuredRef)?.source ?? "",
            })
          : null,
      referenceId: saved?.id ?? null,
      literal: shownLiteral(),
      placeholder: configured
        ? t("pluginsPage.credentials.stored")
        : (descriptor.placeholder ?? ""),
      configured,
      invalidStored,
      revealed: revealed(),
      canReveal: !disabled() && !loading() && (literal() !== "" || credential?.kind === "literal"),
      disabled: disabled(),
      loading: loading(),
      canOpenReference: variable || isReference ? ready : ready && !disabled(),
      signupUrl: descriptor.signupUrl ?? null,
      readError:
        failure.status === "failed" && !operation() && !dialogOpen() ? failure.message : null,
    };
  });

  const dialog = computed((): CredentialReferenceDialog | null => {
    if (!dialogOpen()) {
      return null;
    }
    const { field, context } = props();
    const credential = inspection();
    const current = reference();
    const busy = operation() !== null;
    const recovery = recoveryBlocked();
    const blocked = Boolean(
      field.disabled ||
      recovery ||
      !context.gateway.connected ||
      !context.canInspect ||
      loading() ||
      busy ||
      !credential,
    );
    return {
      reference: current,
      sources: credentialSources.map((value) => ({
        value,
        label: t(`pluginsPage.credentials.sources.${value}`),
      })),
      providers: providerOptions(current, context.configState),
      customProvider: customProvider(),
      help: t(`pluginsPage.credentials.help.${current.source}`),
      environment: environment(),
      unresolved: credential?.kind === "reference" && credential.unresolved,
      blocked,
      busy,
      saving: operation()?.kind === "save",
      canSave: environment() === null && !blocked && isValidSecretRef(current),
      canRetry: !recovery && credential === null && !loading(),
      recoveryBlocked: recovery,
      failure: busy ? null : dialogFailureText(recovery ? "recovery" : dialogFailure(), read()),
    };
  });

  return {
    view,
    /** Null while closed. */
    dialog,
    retry: () => inspect(),
    typeLiteral(value: string): void {
      submittedWithEnter = false;
      literal.set(value);
    },
    /**
     * Saves what the input holds, if the user entered something. A blur does not repeat a save that
     * Enter started. Returns false when there was nothing to save.
     */
    commitLiteral(inputValue: string, trigger: "enter" | "blur"): boolean {
      const value = entered(inputValue);
      if (!value || (trigger === "blur" && submittedWithEnter)) {
        return false;
      }
      void submit(value, trigger);
      return true;
    },
    /** Reads a stored value from the gateway only when it is asked for, and forgets it on hide. */
    toggleReveal(): void {
      if (revealed()) {
        revealed.set(false);
        inspection.update(withoutValue);
      } else if (literal()) {
        revealed.set(true);
      } else if (view().canReveal) {
        void inspect(true);
      }
    },
    openReference(): void {
      if (!view().canOpenReference) {
        return;
      }
      const credential = inspection();
      const draft = recoveryBlocked() ? props().field.value : undefined;
      referenceSubmitted = false;
      dialogFailure.set(null);
      customProvider.set(false);
      reference.set(
        isSecretRef(draft)
          ? { ...draft }
          : credential?.kind === "reference"
            ? { ...credential.ref }
            : {
                ...EMPTY_REFERENCE,
                provider: providersOf(props().context.configState).env.defaultAlias,
              },
      );
      dialogOpen.set(true);
    },
    chooseSource(source: SecretRefSource): void {
      if (source !== reference().source) {
        customProvider.set(false);
        reference.update((current) => ({ ...current, source }));
      }
    },
    /** Null asks for a name, which `typeProvider` then receives. */
    chooseProvider(provider: string | null): void {
      customProvider.set(provider === null);
      if (provider !== null) {
        reference.update((current) => ({ ...current, provider }));
      }
    },
    typeProvider: (provider: string) => reference.update((current) => ({ ...current, provider })),
    typeId: (id: string) => reference.update((current) => ({ ...current, id })),
    async saveReference(): Promise<void> {
      if (dialog()?.canSave) {
        await submit({ ...reference() });
      }
    },
    /** Closes the dialog. A reference that was sent but not confirmed is discarded first. */
    async dismissReference(): Promise<void> {
      if (operation()) {
        return;
      }
      if (referenceSubmitted && !recoveryBlocked()) {
        await run(undefined);
        return;
      }
      referenceSubmitted = false;
      dialogOpen.set(false);
    },
  };
}

export type PluginCredentialEditor = ReturnType<typeof createPluginCredentialEditor>;

function withoutValue(
  credential: PluginCredentialInspection | null,
): PluginCredentialInspection | null {
  return credential?.kind === "literal" ? { kind: "literal" } : credential;
}

function providersOf(configState: PluginCredentialEditorProps["context"]["configState"]) {
  return resolveCredentialProviders(currentConfigObject(configState));
}

function providerOptions(
  { source, provider }: SecretRef,
  configState: PluginCredentialEditorProps["context"]["configState"],
): CredentialReferenceDialog["providers"] {
  const { aliases, defaultAlias } = providersOf(configState)[source];
  return [
    ...aliases.map((value) => ({
      value,
      label: value,
      ...(value === defaultAlias
        ? { description: t("pluginsPage.credentials.defaultProvider") }
        : {}),
    })),
    ...(provider && !aliases.includes(provider) ? [{ value: provider, label: provider }] : []),
    { value: null, label: t("pluginsPage.credentials.enterProvider") },
  ];
}

function dialogFailureText(
  failure: DialogFailure | null,
  read: Read,
): CredentialReferenceDialog["failure"] {
  if (failure) {
    return {
      tone: failure === "deferred" ? "warning" : "danger",
      title: t(`${FAILURE_COPY[failure]}.title`),
      description: t(`${FAILURE_COPY[failure]}.description`),
    };
  }
  if (read.status !== "failed") {
    return null;
  }
  return {
    tone: "danger",
    title: t(`pluginsPage.credentials.errors.${read.kind}.title`),
    description: t(
      read.kind === "stale"
        ? "pluginsPage.credentials.stale"
        : "pluginsPage.credentials.errors.inspect.description",
    ),
  };
}
