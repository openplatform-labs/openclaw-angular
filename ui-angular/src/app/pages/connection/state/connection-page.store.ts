import { computed, DestroyRef, inject, Injectable, signal } from "@angular/core";
import { ConnectionDraft } from "@ui/pages/connection/connection-draft.ts";
import { SYSTEM_INFO_POLL_INTERVAL_MS } from "@ui/lib/system-info.ts";
import { createGatewayPage } from "../../../core/adapters/gateway-page";
import { createVisiblePoll } from "../../../core/adapters/visible-poll";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";

export type ConnectionView = ReturnType<ConnectionDraft["viewProps"]>;

/** The edited connection, and what the page measures of the gateway while it is visible. */
@Injectable()
export class ConnectionPageStore {
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly revision = signal(0);
  private readonly changed = () => this.revision.update((value) => value + 1);
  private readonly draft = new ConnectionDraft(this.context, this.changed);

  readonly view = computed((): ConnectionView => {
    this.revision();
    return this.draft.viewProps();
  });
  /** The host is being read. What was read before stays on the page. */
  readonly readingHost = computed(() => {
    this.revision();
    return this.draft.systemInfoRequest !== null;
  });
  readonly connected = computed(() => this.view().phase === "connected");
  readonly busy = computed(() =>
    ["connecting", "starting", "reconnecting"].includes(this.view().phase),
  );

  constructor() {
    const { draft } = this;
    draft.polling = createVisiblePoll(SYSTEM_INFO_POLL_INTERVAL_MS, () =>
      draft.refreshDiagnostics(),
    );
    const page = createGatewayPage({
      gateway: () => this.context.gateway,
      invalidateRequests: () => draft.dispose(),
      onSnapshot: (change) => {
        draft.handleGatewaySnapshot(change);
        this.changed();
      },
      onPageActivation: () => draft.syncDiagnosticsPolling(),
    });
    draft.gateway = {
      get gateway() {
        return page.gateway();
      },
      get snapshot() {
        return page.snapshot();
      },
      get client() {
        return page.client();
      },
      get connected() {
        return page.connected();
      },
      get epoch() {
        return page.epoch();
      },
      readEpoch: () => page.epoch(),
      capture: page.capture,
      isCurrent: page.isCurrent,
      invalidate: page.invalidate,
      isRouteDataCurrent: page.isRouteDataCurrent,
    };
    inject(DestroyRef).onDestroy(() => {
      draft.dispose();
      draft.password = "";
      draft.settings = { ...draft.settings, token: "" };
    });
  }

  refresh(): void {
    this.draft.refreshDiagnostics();
  }
}
