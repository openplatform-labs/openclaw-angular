import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  linkedSignal,
  signal,
  untracked,
} from "@angular/core";
import type { SkillsWorkshopReadResult } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { readSessionMethodAccess } from "@ui/lib/session-method-access.ts";
import { sessionNavigationTarget } from "@ui/lib/sessions/route-navigation.ts";
import {
  normalizeAgentId,
  parseAgentSessionKey,
  resolveUiSelectedGlobalAgentId,
} from "@ui/lib/sessions/session-key.ts";
import { showToast } from "@ui/lib/toast.ts";
import { generateUUID } from "@ui/lib/uuid.ts";
import { buildInitialChatSubmission } from "@ui/pages/chat/user-message-content.ts";
import { retainRejectedInitialTurn } from "@ui/pages/new-session/rejected-initial-turn.ts";
import { type PluginsHubTab, pluginsHubTabsShown } from "@ui/pages/plugins/plugins-hub.ts";
import {
  canRunWorkshopMutation,
  isSkillWorkshopInstalled,
  resolveWorkshopAccess,
} from "@ui/pages/skill-workshop/access.ts";
import {
  loadWorkshopSnapshot,
  type WorkshopMutation,
  type WorkshopSnapshot,
} from "@ui/pages/skill-workshop/api.ts";
import { SKILL_WORKSHOP_LEARNING_PROMPT } from "@ui/pages/skill-workshop/learning-prompt.ts";
import {
  arePluginsDisabled,
  resolveWorkshopMode,
  setWorkshopMode,
  type SkillWorkshopMode,
} from "@ui/pages/skill-workshop/mode.ts";
import { readWorkshopPage, workshopPageSearch } from "@ui/pages/skill-workshop/page-location.ts";
import { WorkshopPluginAvailabilityOwner } from "@ui/pages/skill-workshop/plugin-availability.ts";
import { isTemplatesAvailable } from "@ui/pages/templates/availability.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import {
  defaultStartView,
  type WorkshopFilter,
  type WorkshopMove,
  type WorkshopSort,
  type WorkshopStartView,
  type WorkshopTab,
  type WorkshopTarget,
  type WorkshopViewer,
} from "./workshop-library";

registerEnglishCatalog(registerSkillWorkshopEnglish);

type WorkshopScope = {
  readonly client: GatewayBrowserClient;
  readonly agentId: string;
  /** Ends when the page shows another agent or connection, or is left. */
  readonly abort: AbortController;
};

/** The last failure stays until the list was read. */
export type WorkshopListRead = { readonly pending: boolean; readonly error?: unknown };

function workshopAgentId({ agentSelection, gateway }: ApplicationContext): string {
  return normalizeAgentId(
    agentSelection.state.selectedId ||
      parseAgentSessionKey(gateway.snapshot.sessionKey)?.agentId ||
      resolveUiSelectedGlobalAgentId(gateway.snapshot),
  );
}

/** Both are files of the same version or draft. */
function sameFiles(a: WorkshopTarget, b: WorkshopTarget): boolean {
  return a.name === b.name && a.versionId === b.versionId && a.draftId === b.draftId;
}

/**
 * The skills that an agent learned, their drafts and versions, and what is open of them. Provide it
 * on the page: it follows the selected agent and the address.
 */
@Injectable()
export class SkillWorkshopStore {
  readonly context = inject(APPLICATION_CONTEXT);
  readonly #gateway = storeSignal(this.context.gateway, () => this.context.gateway.snapshot);
  readonly #config = storeSignal(this.context.runtimeConfig, () => this.context.runtimeConfig);
  readonly #roster = storeSignal(this.context.agents, () => this.context.agents.state);
  readonly #selection = storeSignal(
    this.context.agentSelection,
    () => this.context.agentSelection.state,
  );
  readonly #route = storeSignal(this.context.router, () => this.context.router.getState().location);

  #scope: WorkshopScope | null = null;
  readonly #agentId = signal<string | null>(null);
  readonly #snapshot = signal<WorkshopSnapshot | null>(null);
  readonly #listRead = signal<WorkshopListRead>({ pending: false });
  #listRequest = {};
  readonly #viewer = signal<WorkshopViewer | null>(null);
  readonly #pendingAction = signal<string | null>(null);
  readonly #move = signal<WorkshopMove | null>(null);
  /** The filter to go back to when the move fails, unless the person moved on. */
  #rollbackFilter: WorkshopFilter | null = null;
  /** A list that was asked for before a move is not shown after it. */
  #moves = 0;
  readonly #expectedMode = signal<SkillWorkshopMode | null>(null);
  readonly #learningBusy = signal(false);
  readonly #startView = signal<WorkshopStartView | null>(null);
  readonly #filter = signal<WorkshopFilter>("active");
  readonly #tab = signal<WorkshopTab>("instructions");
  readonly #search = signal<{ agentId: string | null; query: string } | null>(null);
  readonly #pluginRevision = signal(0);
  readonly #pluginOwner = new WorkshopPluginAvailabilityOwner(() => this.#pluginChanged());

  readonly sort = signal<WorkshopSort>("uses");
  readonly agentId = this.#agentId.asReadonly();
  readonly snapshot = this.#snapshot.asReadonly();
  readonly listRead = this.#listRead.asReadonly();
  readonly viewer = this.#viewer.asReadonly();
  readonly #openFiles = linkedSignal<WorkshopViewer | null, readonly string[]>({
    source: this.#viewer,
    computation: (viewer, previous) =>
      viewer?.result?.files ??
      (viewer && previous?.source && sameFiles(viewer.target, previous.source.target)
        ? previous.value
        : []),
  });
  /** The files of what is open. They stay while another one of them is read. */
  readonly openFiles = this.#openFiles.asReadonly();
  /** The key of the action that is on its way. Only one runs at a time. */
  readonly pendingAction = this.#pendingAction.asReadonly();
  readonly move = this.#move.asReadonly();
  readonly learningBusy = this.#learningBusy.asReadonly();
  readonly filter = this.#filter.asReadonly();
  readonly tab = this.#tab.asReadonly();

  readonly agents = computed(() => this.#roster().agentsList?.agents ?? []);
  readonly allAgentsScope = computed(() => this.#selection().scopeId === null);
  readonly access = computed(() => resolveWorkshopAccess(this.#gateway()));
  readonly plugin = computed(() => {
    this.#pluginRevision();
    return this.#pluginOwner.state;
  });
  readonly pluginsDisabled = computed(() => arePluginsDisabled(this.#config()));
  readonly configError = computed(() => {
    const { configSnapshot, lastError } = this.#config().state;
    return configSnapshot ? null : lastError;
  });
  /** The skill or draft that the address names. */
  readonly pageTarget = computed(() => {
    this.#route();
    return readWorkshopPage(this.context);
  });
  readonly startView = computed((): WorkshopStartView => {
    const snapshot = this.#snapshot();
    return this.#startView() ?? (snapshot ? defaultStartView(snapshot) : "skills");
  });
  readonly #savedMode = computed(() => resolveWorkshopMode(this.#config()));
  readonly modeBusy = computed(() => this.#expectedMode() !== null);
  /** Shows the new mode before it is saved. */
  readonly mode = computed(() => this.#expectedMode() ?? this.#savedMode());
  readonly draftsShown = computed(
    () =>
      this.#savedMode() === "propose" ||
      (this.#snapshot()?.list.drafts?.length ?? 0) > 0 ||
      this.#startView() === "drafts",
  );
  readonly learningAccess = computed(() =>
    readSessionMethodAccess(this.#gateway(), { method: "sessions.create" }),
  );
  /** What was typed into the search. Each agent starts without. */
  readonly query = computed(() => {
    const search = this.#search();
    return search?.agentId === this.#agentId() ? search.query : "";
  });
  /** The native apps show Plugins, Skills, Workshop and Templates as tabs. */
  readonly hubTabs = computed<readonly PluginsHubTab[]>(() =>
    pluginsHubTabsShown()
      ? [
          "plugins",
          "skills",
          "skill-workshop",
          ...(isTemplatesAvailable(this.#config().state) === true ? (["templates"] as const) : []),
        ]
      : [],
  );

  constructor() {
    const { agentSelection, gateway, router } = this.context;
    const sync = () => untracked(() => this.#syncScope());
    const stops = [
      gateway.subscribe(sync),
      agentSelection.subscribe(sync),
      router.subscribe(() => untracked(() => this.#followLocation())),
    ];
    sync();
    inject(DestroyRef).onDestroy(() => {
      stops.forEach((stop) => stop());
      this.#pluginOwner.dispose();
      this.#scope?.abort.abort();
      this.#scope = null;
    });
  }

  readonly enablePlugin = (): void => void this.#pluginOwner.enable();
  readonly retryPlugin = (): void => this.#pluginOwner.retry();
  /** Reads the skills and the configuration again. */
  readonly retry = (): void => void this.#load(true);

  setQuery(query: string): void {
    this.#search.set({ agentId: this.#agentId(), query });
  }

  /** Puts what is open into the address, so that Back leads to the list. */
  openPage(): void {
    const search = workshopPageSearch(this.#viewer()?.target);
    if (search) {
      this.context.navigate("skill-workshop", { search });
    }
  }

  closePage(): void {
    this.context.navigate("skill-workshop", { search: "" });
  }

  selectDraft(draftId: string): void {
    const draft = this.#snapshot()?.list.drafts?.find((entry) => entry.id === draftId);
    if (draft) {
      void this.open({ name: draft.skillName, filePath: "SKILL.md", draftId });
    }
  }

  selectSkill(name: string): void {
    const versionId = this.#restingVersion(name);
    if (versionId !== null) {
      this.#tab.update((tab) => (tab === "history" ? tab : "instructions"));
      void this.open({ name, filePath: "SKILL.md", versionId });
    }
  }

  setFilter(filter: WorkshopFilter): void {
    this.#rollbackFilter = null;
    this.#filter.set(filter);
  }

  setStartView(view: WorkshopStartView): void {
    if (view === this.#startView()) {
      return;
    }
    this.#startView.set(view);
    if (view === "drafts" && !this.#viewer()?.target.draftId) {
      this.#selectFirst();
    }
  }

  setTab(tab: WorkshopTab): void {
    this.#tab.set(tab);
    const viewer = this.#viewer();
    if (!viewer) {
      return;
    }
    const { name, filePath, versionId } = viewer.target;
    const support = viewer.result?.files.find((file) => file !== "SKILL.md");
    if (tab === "files" && filePath === "SKILL.md" && support) {
      void this.open({ name, filePath: support, versionId });
    } else if (tab === "instructions" && filePath !== "SKILL.md") {
      void this.open({ name, filePath: "SKILL.md", versionId });
    }
  }

  async open(target: WorkshopTarget): Promise<void> {
    const scope = this.#scope;
    if (!scope) {
      return;
    }
    const move = this.#move();
    if (move && (target.name !== move.name || target.draftId)) {
      this.#rollbackFilter = null;
    }
    // Read once more, for example after an undo, the text stays until the new one is there.
    const last = this.#viewer();
    this.#viewer.set({
      ...(last && last.target.filePath === target.filePath && sameFiles(last.target, target)
        ? { result: last.result, current: last.current }
        : {}),
      target,
    });
    this.#syncLocation();
    const read = ({ filePath, versionId, draftId }: Partial<WorkshopTarget>) =>
      scope.client.request<SkillsWorkshopReadResult>("skills.workshop.read", {
        agentId: scope.agentId,
        name: target.name,
        filePath,
        ...(versionId ? { versionId } : {}),
        ...(draftId ? { draftId } : {}),
      });
    const compare =
      (target.versionId !== undefined || target.draftId !== undefined) &&
      target.filePath === "SKILL.md" &&
      this.#snapshot()?.list.skills.some((skill) => skill.name === target.name) === true;
    const isCurrent = () => this.#scope === scope && this.#viewer()?.target === target;
    try {
      const [result, current] = await Promise.all([
        read(target),
        compare ? read({ filePath: "SKILL.md" }) : undefined,
      ]);
      if (isCurrent()) {
        this.#viewer.set({ target, result, ...(current ? { current: current.content } : {}) });
      }
    } catch (error) {
      if (isCurrent()) {
        this.#viewer.set({ target, error });
      }
    }
  }

  /** `destination` shows the skill in the other list before the gateway answers. */
  async mutate(
    mutation: WorkshopMutation,
    key: string,
    destination?: WorkshopFilter,
  ): Promise<void> {
    const scope = this.#scope;
    const access = resolveWorkshopAccess(this.context.gateway.snapshot);
    if (!scope || !canRunWorkshopMutation(access, mutation.method) || this.#pendingAction()) {
      return;
    }
    if (destination) {
      this.#move.set({ name: mutation.name, destination });
      this.#rollbackFilter = this.#filter();
      this.#filter.set(destination);
    }
    this.#pendingAction.set(key);
    try {
      const { method, ...params } = mutation;
      await scope.client.request(method, { agentId: scope.agentId, ...params });
      if (this.#scope !== scope) {
        return;
      }
      if (destination) {
        this.#moves += 1;
        this.#rollbackFilter = null;
      }
      await this.#showChanged(scope, mutation, destination !== undefined);
    } catch (error) {
      if (this.#scope === scope) {
        if (this.#rollbackFilter) {
          this.#filter.set(this.#rollbackFilter);
        }
        this.#showError(error);
      }
    } finally {
      if (this.#scope === scope) {
        this.#move.set(null);
        this.#rollbackFilter = null;
        this.#pendingAction.set(null);
      }
    }
  }

  async setMode(mode: SkillWorkshopMode): Promise<void> {
    const { gateway, runtimeConfig } = this.context;
    const scope = this.#scope;
    if (this.modeBusy() || !resolveWorkshopAccess(gateway.snapshot).canSetMode) {
      return;
    }
    this.#expectedMode.set(mode);
    try {
      const error = await setWorkshopMode(runtimeConfig, mode);
      if (this.#scope === scope && error) {
        this.#showError(error);
      }
    } catch (error) {
      if (this.#scope === scope) {
        this.#showError(error);
      }
    } finally {
      if (this.#scope === scope) {
        this.#expectedMode.set(null);
      }
    }
  }

  /** Opens a session in which the agent looks for lessons in its past conversations. */
  async learn(): Promise<void> {
    const { context } = this;
    const scope = this.#scope;
    if (!scope || this.#learningBusy()) {
      return;
    }
    const { client, agentId } = scope;
    const isCurrent = () => this.#scope === scope;
    const message = SKILL_WORKSHOP_LEARNING_PROMPT;
    const params = {
      agentId,
      displayName: t("skillWorkshop.learning.title"),
      message,
      idempotencyKey: generateUUID(),
    };
    const access = readSessionMethodAccess(context.gateway.snapshot, {
      method: "sessions.create",
      params,
    });
    if (!access.allowed) {
      return;
    }
    this.#learningBusy.set(true);
    const createdAt = Date.now();
    try {
      const result = await context.sessions.createResult(params, {
        reconciliation: "background",
        signal: scope.abort.signal,
      });
      if (context.gateway.snapshot.client !== client) {
        return;
      }
      if (!result) {
        if (isCurrent()) {
          this.#showError(context.sessions.state.error ?? t("skillWorkshop.learning.startFailed"));
        }
        return;
      }
      const { key, initialRun } = result;
      if (initialRun.status === "started") {
        context.chatSubmissions.retain(
          buildInitialChatSubmission(key, { text: message, createdAt }, client, initialRun.runId),
        );
      } else if (initialRun.status === "rejected") {
        retainRejectedInitialTurn({
          context,
          agentId,
          sessionKey: key,
          message,
          attachments: [],
          error: initialRun.error,
        });
      }
      if (isCurrent()) {
        const { options } = sessionNavigationTarget({
          context,
          face: "chat",
          sessionKey: key,
          agentId,
          navigationKey: key,
        });
        context.navigate("chat", options);
      }
    } catch (error) {
      if (isCurrent()) {
        this.#showError(error);
      }
    } finally {
      if (isCurrent()) {
        this.#learningBusy.set(false);
      }
    }
  }

  #pluginChanged(): void {
    this.#pluginRevision.update((revision) => revision + 1);
  }

  #showError(error: unknown): void {
    const message = formatUiError(error);
    if (message) {
      showToast({ severity: "error", message });
    }
  }

  #syncScope(): void {
    const { gateway, runtimeConfig } = this.context;
    const { snapshot } = gateway;
    const connected = snapshot.phase === "connected" ? snapshot.client : null;
    const installed = isSkillWorkshopInstalled(snapshot);
    this.#pluginOwner.sync(installed ? null : connected);
    this.#pluginChanged();
    if (!installed && connected) {
      void runtimeConfig.ensureLoaded();
    }
    const client = installed ? connected : null;
    const agentId = client ? workshopAgentId(this.context) : null;
    if (client === (this.#scope?.client ?? null) && agentId === (this.#scope?.agentId ?? null)) {
      return;
    }
    this.#scope?.abort.abort();
    this.#scope = client && agentId ? { client, agentId, abort: new AbortController() } : null;
    this.#agentId.set(agentId);
    this.#snapshot.set(null);
    this.#listRequest = {};
    this.#listRead.set({ pending: false });
    this.#viewer.set(null);
    this.#pendingAction.set(null);
    this.#move.set(null);
    this.#rollbackFilter = null;
    this.#learningBusy.set(false);
    this.#expectedMode.set(null);
    this.#startView.set(null);
    this.#filter.set("active");
    void this.#load();
  }

  /** False when the list could not be read. `completedDraft` was just applied or discarded. */
  async #load(
    retry = false,
    completedDraft?: Extract<WorkshopMutation, { draftId: string }>,
  ): Promise<boolean> {
    const scope = this.#scope;
    if (!scope) {
      return false;
    }
    const { runtimeConfig } = this.context;
    void (retry ? runtimeConfig.refresh() : runtimeConfig.ensureLoaded());
    const targetAtStart = this.#viewer()?.target;
    const moves = this.#moves;
    const request = (this.#listRequest = {});
    this.#listRead.update((read) => ({ ...read, pending: true }));
    let read: WorkshopListRead = { pending: false };
    try {
      const snapshot = await loadWorkshopSnapshot(scope.client, scope.agentId);
      if (this.#scope === scope && this.#moves === moves) {
        this.#accept(snapshot, retry && this.#viewer()?.target !== targetAtStart, completedDraft);
      }
      return true;
    } catch (error) {
      read = { pending: false, error };
      return false;
    } finally {
      if (this.#listRequest === request) {
        this.#listRead.set(read);
      }
    }
  }

  /** `keepOpen`: the person opened something while the list was on its way. */
  #accept(
    snapshot: WorkshopSnapshot,
    keepOpen: boolean,
    completedDraft: Extract<WorkshopMutation, { draftId: string }> | undefined,
  ): void {
    const first = this.#snapshot() === null;
    this.#snapshot.set(snapshot);
    if (keepOpen) {
      return;
    }
    const { archived, drafts, skills } = snapshot.list;
    const page = readWorkshopPage(this.context);
    if (first && this.#startView() === null) {
      this.#startView.set(defaultStartView(snapshot));
    }
    const target = this.#viewer()?.target;
    if (
      target &&
      !(target.draftId
        ? drafts?.some((draft) => draft.id === target.draftId)
        : [...skills, ...archived].some((skill) => skill.name === target.name))
    ) {
      this.#viewer.set(null);
    }
    if (
      !completedDraft ||
      page.draft !== completedDraft.draftId ||
      drafts?.some((draft) => draft.id === page.draft)
    ) {
      this.#followLocation();
    } else if (
      completedDraft.method === "skills.workshop.applyDraft" &&
      skills.some((skill) => skill.name === completedDraft.name)
    ) {
      this.#filter.set("active");
      this.selectSkill(completedDraft.name);
    } else {
      this.#selectFirst();
      this.#syncLocation();
    }
  }

  /** Reads the list after a change, and what is open of the changed skill. */
  async #showChanged(
    scope: WorkshopScope,
    mutation: WorkshopMutation,
    moved: boolean,
  ): Promise<void> {
    const completedDraft = "draftId" in mutation ? mutation : undefined;
    const reload = this.#load(false, completedDraft);
    const request = this.#listRequest;
    const loaded = await reload;
    if (this.#scope !== scope || completedDraft) {
      return;
    }
    const { name } = mutation;
    const target = this.#viewer()?.target;
    if (moved) {
      if (!loaded && this.#listRequest === request) {
        // The old list would offer the same action once more.
        this.#snapshot.set(null);
        this.#viewer.set(null);
        return;
      }
      const versionId = this.#restingVersion(name);
      if (
        versionId !== null &&
        readWorkshopPage(this.context).skill === name &&
        target?.name === name &&
        !target.draftId
      ) {
        await this.open({ ...target, versionId });
      }
    } else if (!target || target.name === name) {
      const live = this.#snapshot()?.list.skills.some((skill) => skill.name === name);
      this.#filter.set(live ? "active" : "archived");
      this.selectSkill(name);
    }
  }

  /** What to open of a skill: undefined for the live one, the last version of an archived one. */
  #restingVersion(name: string): string | undefined | null {
    const list = this.#snapshot()?.list;
    return list?.skills.some((skill) => skill.name === name)
      ? undefined
      : (list?.archived.find((skill) => skill.name === name)?.versions[0]?.id ?? null);
  }

  #selectFirst(): void {
    const draft =
      this.#startView() === "drafts" ? this.#snapshot()?.list.drafts?.at(-1) : undefined;
    if (draft) {
      this.selectDraft(draft.id);
    } else if (this.#snapshot()) {
      this.#viewer.set(null);
    }
  }

  /** The address goes on to what is open, while it names something at all. */
  #syncLocation(): void {
    const page = readWorkshopPage(this.context);
    if (!this.#snapshot() || (!page.skill && !page.draft)) {
      return;
    }
    const search = workshopPageSearch(this.#viewer()?.target);
    if (search !== this.context.router.getState().location.search) {
      this.context.replace("skill-workshop", { search });
    }
  }

  #followLocation(): void {
    const list = this.#snapshot()?.list;
    if (!list || !this.#scope) {
      return;
    }
    const page = readWorkshopPage(this.context);
    const target = this.#viewer()?.target;
    if (page.draft) {
      if (list.drafts?.some((draft) => draft.id === page.draft)) {
        if (target?.draftId !== page.draft) {
          this.#startView.set("drafts");
          this.selectDraft(page.draft);
        }
        return;
      }
    } else if (page.skill) {
      const versionId = this.#restingVersion(page.skill);
      if (versionId !== null) {
        if (target?.name !== page.skill || target.draftId) {
          this.#filter.set(versionId === undefined ? "active" : "archived");
          this.selectSkill(page.skill);
        }
        return;
      }
    } else {
      if (!target) {
        this.#selectFirst();
      }
      return;
    }
    this.#viewer.set(null);
  }
}
