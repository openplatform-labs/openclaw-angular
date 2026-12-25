import { computed, DestroyRef, inject, Injectable, signal } from "@angular/core";
import type {
  UsersPersonalFileGetResult,
  UsersPersonalFileSetResult,
} from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { hasOperatorSelfReadAccess } from "@ui/app/operator-access.ts";
import { registerPersonalInstructionsEnglish } from "@ui/i18n/locales/en-personal-instructions.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { storeSignal } from "../../../core/state/store-signal";

registerEnglishCatalog(registerPersonalInstructionsEnglish);

export const PERSONAL_INSTRUCTIONS_MAX_LENGTH = 4000;

/** What the section shows, in the order the person has to resolve it. */
export type PersonalInstructionsPhase =
  /** The gateway has a single profile, so there is no section. */
  "hidden" | "unavailable" | "roster-failed" | "roster-loading" | "no-agents" | "editor";

type FileRequest = { operation: "load" | "save" };
type FileDraft = { file: UsersPersonalFileGetResult; content: string };

/** USER.md of the signed-in person for the agent selected in Settings. */
@Injectable()
export class PersonalInstructionsStore {
  readonly #gateway = inject(GatewayService).store;
  readonly #runtime = inject(APPLICATION_RUNTIME);
  readonly #dialogs = inject(DialogService);
  readonly #destroyRef = inject(DestroyRef);

  readonly #agentId = signal("");
  readonly #file = signal<UsersPersonalFileGetResult | null>(null);
  readonly #draft = signal("");
  readonly #request = signal<FileRequest | null>(null);
  readonly #error = signal<string | null>(null);
  readonly #saved = signal(false);
  readonly #available = signal(false);
  readonly #multipleProfiles = signal(false);
  /** Saves still running for agents that are no longer shown. */
  readonly #detachedSaves = new Map<string, FileRequest>();
  readonly #drafts = new Map<string, FileDraft>();
  #client: GatewayBrowserClient | null = null;
  #profileId: string | null = null;
  #connectionId: string | null = null;
  #gatewayUrl: string | null = null;

  readonly #roster = storeSignal(this.#runtime.agents, () => ({ ...this.#runtime.agents.state }));
  readonly #snapshot = storeSignal(this.#gateway, () => this.#gateway.snapshot);

  readonly agentId = this.#agentId.asReadonly();
  readonly draft = this.#draft.asReadonly();
  readonly error = this.#error.asReadonly();
  readonly saved = this.#saved.asReadonly();
  readonly pending = computed(() => this.#request()?.operation ?? null);
  readonly hasFile = computed(() => this.#file() !== null);
  /** The file does not exist yet; saving creates it. */
  readonly missing = computed(() => this.#file()?.missing === true);
  readonly dirty = computed(() => {
    const file = this.#file();
    return file !== null && this.#draft() !== file.content;
  });
  readonly tooLong = computed(() => this.#draft().length > PERSONAL_INSTRUCTIONS_MAX_LENGTH);
  readonly canSave = computed(
    () =>
      this.#available() &&
      !this.pending() &&
      this.dirty() &&
      this.#file()?.agentId === this.#agentId() &&
      !this.tooLong() &&
      this.#hasAgent(this.#agentId()),
  );
  readonly phase = computed<PersonalInstructionsPhase>(() => {
    if (!this.#multipleProfiles()) {
      return "hidden";
    }
    if (!this.#available()) {
      return "unavailable";
    }
    const { agentsList, agentsError, agentsLoading } = this.#roster();
    if (agentsList?.agents.length) {
      return "editor";
    }
    if (agentsError) {
      return "roster-failed";
    }
    return agentsList && !agentsLoading ? "no-agents" : "roster-loading";
  });
  /** Can accompany the editor when a refresh of a known roster failed. */
  readonly rosterError = computed(() => {
    const error = this.#roster().agentsError;
    return error ? formatUiError(error) : null;
  });
  readonly unavailableMessage = computed(() => {
    const snapshot = this.#snapshot();
    return snapshot.phase !== "connected"
      ? t("profilePage.personalInstructions.offline")
      : !this.#multipleProfiles() || !snapshot.selfUser?.id
        ? t("profilePage.personalInstructions.signIn")
        : t("profilePage.personalInstructions.accessRequired");
  });

  constructor() {
    const sync = () => this.#sync();
    const stops = [
      this.#gateway.subscribe(sync),
      this.#runtime.agents.subscribe(sync),
      this.#runtime.settingsAgentSelection.subscribe(sync),
    ];
    sync();
    void this.#runtime.agents.ensureList();
    this.#destroyRef.onDestroy(() => {
      stops.forEach((stop) => stop());
      this.#client = null;
      this.#available.set(false);
      this.#request.set(null);
      this.#detachedSaves.clear();
      this.#drafts.clear();
    });
  }

  retryRoster(): void {
    void this.#runtime.agents.ensureList();
  }

  setDraft(content: string): void {
    if (this.#file() && !this.#request()) {
      this.#draft.set(content);
      this.#saved.set(false);
    }
  }

  save(): void {
    const client = this.#client;
    const file = this.#file();
    if (!client || !file || !this.canSave()) {
      return;
    }
    const content = this.#draft();
    void this.#run("save", file, () =>
      client.request<UsersPersonalFileSetResult>("users.personalFile.set", {
        agentId: file.agentId,
        content,
        expectedHash: file.hash,
      }),
    );
  }

  /** Reads the file again, after confirmation when edits would be lost. */
  async reload(): Promise<void> {
    if (
      this.dirty() &&
      !(await this.#dialogs.confirm({
        title: t("profilePage.personalInstructions.discard"),
        message: t("profilePage.personalInstructions.discardBody"),
        confirmLabel: t("profilePage.personalInstructions.discardAction"),
        danger: true,
        destroyRef: this.#destroyRef,
      }))
    ) {
      return;
    }
    this.#load();
  }

  #hasAgent(agentId: string | null | undefined): boolean {
    return Boolean(this.#runtime.agents.state.agentsList?.agents.some(({ id }) => id === agentId));
  }

  #sync(): void {
    const snapshot = this.#gateway.snapshot;
    const profileId = snapshot.selfUser?.id ?? this.#profileId;
    const gatewayUrl = this.#gateway.connection.gatewayUrl;
    const connectionId = snapshot.hello?.server?.connId ?? null;
    const multipleProfiles = snapshot.hello?.policy?.hasMultipleSessionSharingIdentities === true;
    this.#multipleProfiles.set(multipleProfiles);
    const available =
      snapshot.phase === "connected" &&
      multipleProfiles &&
      Boolean(snapshot.selfUser?.id) &&
      hasOperatorSelfReadAccess(snapshot.hello?.auth ?? null);
    const identityChanged = profileId !== this.#profileId || gatewayUrl !== this.#gatewayUrl;
    const sourceChanged =
      identityChanged ||
      snapshot.client !== this.#client ||
      connectionId !== this.#connectionId ||
      available !== this.#available();
    this.#client = snapshot.client;
    this.#connectionId = connectionId;
    this.#gatewayUrl = gatewayUrl;
    this.#profileId = profileId;
    this.#available.set(available);
    if (identityChanged) {
      this.#show("", undefined);
      this.#drafts.clear();
    }

    const selectedId = this.#runtime.settingsAgentSelection.state.selectedId;
    const agentId = selectedId && this.#hasAgent(selectedId) ? selectedId : "";
    const previousAgentId = this.#agentId();
    const agentChanged = agentId !== previousAgentId;
    if (agentChanged) {
      const file = this.#file();
      if (file && (this.dirty() || this.#detachedSaves.has(previousAgentId))) {
        this.#drafts.set(previousAgentId, { file, content: this.#draft() });
      } else {
        this.#drafts.delete(previousAgentId);
      }
      this.#show(agentId, this.#drafts.get(agentId));
      this.#drafts.delete(agentId);
    }
    if (!sourceChanged && !agentChanged) {
      return;
    }
    const request = this.#request();
    if (sourceChanged) {
      this.#detachedSaves.clear();
    } else if (request?.operation === "save") {
      this.#detachedSaves.set(previousAgentId, request);
    }
    this.#request.set(null);
    this.#error.set(null);
    this.#saved.set(false);
    if (available && agentId && !this.dirty()) {
      this.#load();
    }
  }

  #show(agentId: string, draft: FileDraft | undefined): void {
    this.#agentId.set(agentId);
    this.#file.set(draft?.file ?? null);
    this.#draft.set(draft?.content ?? "");
  }

  #load(): void {
    const client = this.#client;
    const agentId = this.#agentId();
    if (
      client &&
      this.#available() &&
      agentId &&
      !this.#request() &&
      !this.#detachedSaves.has(agentId)
    ) {
      void this.#run("load", { agentId, profileId: this.#profileId }, () =>
        client.request<UsersPersonalFileGetResult>("users.personalFile.get", { agentId }),
      );
    }
  }

  async #run(
    operation: FileRequest["operation"],
    target: { agentId: string; profileId: string | null },
    send: () => Promise<UsersPersonalFileGetResult>,
  ): Promise<void> {
    const { agentId } = target;
    const request: FileRequest = { operation };
    const submitted = this.#draft();
    const isDetached = () => this.#detachedSaves.get(agentId) === request;
    const isCurrent = () =>
      this.#agentId() === agentId && (this.#request() === request || isDetached());
    this.#detachedSaves.delete(agentId);
    this.#request.set(request);
    this.#error.set(null);
    this.#saved.set(false);
    try {
      const result = await send();
      if (result.agentId !== agentId || result.profileId !== target.profileId) {
        throw new Error(t("profilePage.personalInstructions.contextChanged"));
      }
      if (isCurrent()) {
        this.#file.set(result);
        if (this.#draft() === submitted) {
          this.#draft.set(result.content);
        }
        this.#drafts.delete(agentId);
        this.#saved.set(operation === "save" && this.#draft() === result.content);
      } else if (isDetached()) {
        const parked = this.#drafts.get(agentId);
        if (parked) {
          this.#drafts.set(agentId, {
            file: result,
            content: parked.content === submitted ? result.content : parked.content,
          });
        }
      }
    } catch (error) {
      if (isCurrent()) {
        this.#error.set(formatUiError(error));
      }
    } finally {
      this.#request.update((current) => (current === request ? null : current));
      if (isDetached()) {
        this.#detachedSaves.delete(agentId);
      }
    }
  }
}
