import { computed, DestroyRef, inject, Injectable, signal } from "@angular/core";
import type { RouteLocation } from "@openclaw/uirouter";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { ROUTE_PAGE, type RoutePageStatus } from "../../../shell/outlet/route-page";
import { createAgentsPageState } from "./agents-page-state";
import { injectPageContext, watchPageRoute } from "./page-context";
import { loadAgentsRouteData } from "./route";

registerEnglishCatalog(registerSettingsEnglish);

const addressOf = ({ pathname, search, hash }: RouteLocation) => `${pathname}${search}${hash}`;

/** State of the agents page. Provide it on the page component, so it lives as long as the page. */
@Injectable()
export class AgentsPageService {
  readonly #context = injectPageContext();
  readonly #page = createAgentsPageState(this.#context);
  readonly #routeError = signal<unknown>(null);
  readonly #routePending = signal(false);
  readonly #settledAddress = signal<string | null>(null);
  readonly #copiedAgentId = signal<string | null>(null);
  #routeRead = 0;
  #copyAttempt = 0;

  /** Everything the page shows, with its actions. Updates on every publication. */
  readonly view = computed(() => this.#page.read(), { equal: () => false });
  readonly routeError = this.#routeError.asReadonly();
  readonly routePending = this.#routePending.asReadonly();
  readonly idCopied = computed(() => {
    const copied = this.#copiedAgentId();
    return copied !== null && copied === this.view().selectedAgentId;
  });

  constructor() {
    const routePage = inject(ROUTE_PAGE, { optional: true });
    routePage?.connect({
      status: computed((): RoutePageStatus => {
        if (this.#routePending() || this.#settledAddress() !== addressOf(routePage.location())) {
          return { kind: "pending" };
        }
        const error = this.#routeError();
        return error === null ? { kind: "ready" } : { kind: "error", error };
      }),
      reload: () => this.reloadRoute(),
    });
    watchPageRoute(this.#context, "agents", () => void this.reloadRoute());
    inject(DestroyRef).onDestroy(() => {
      this.#routeRead += 1;
      this.#copyAttempt += 1;
    });
  }

  /** Resolves the current address again, for example after the agent list failed to load. */
  async reloadRoute(): Promise<void> {
    const read = ++this.#routeRead;
    const { location } = this.#context.router.getState();
    this.#routePending.set(true);
    try {
      const data = await loadAgentsRouteData(this.#context, location);
      if (read === this.#routeRead) {
        this.#routeError.set(null);
        this.#page.setRouteData(data);
      }
    } catch (error) {
      if (read === this.#routeRead) {
        this.#routeError.set(error);
      }
    } finally {
      if (read === this.#routeRead) {
        this.#settledAddress.set(addressOf(location));
        this.#routePending.set(false);
      }
    }
  }

  /** The next look at the menu offers to copy again. An answer that is still open says nothing. */
  forgetCopy(): void {
    this.#copyAttempt += 1;
    this.#copiedAgentId.set(null);
  }

  /** `anchor` places the failure toast next to the control that was used. */
  async copyAgentId(anchor?: HTMLElement): Promise<void> {
    const agentId = this.view().selectedAgentId;
    if (!agentId) {
      return;
    }
    const attempt = ++this.#copyAttempt;
    const failureMessage = t("common.copyFailed");
    const isCurrent = () =>
      attempt === this.#copyAttempt && this.view().selectedAgentId === agentId;
    this.#copiedAgentId.set(null);
    let failed = false;
    const copied = await copyToClipboard(agentId, undefined, () => {
      failed = true;
    });
    if (!isCurrent()) {
      return;
    }
    if (copied) {
      this.#copiedAgentId.set(agentId);
    } else if (failed) {
      showToast({ severity: "error", message: failureMessage, ...(anchor ? { anchor } : {}) });
    }
  }
}
