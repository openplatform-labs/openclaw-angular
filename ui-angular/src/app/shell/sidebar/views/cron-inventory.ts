import { effect, inject, signal, untracked } from "@angular/core";
import type { CronCompactJob } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { isCronInventoryInvalidation } from "@ui/lib/cron/inventory-connection.ts";
import { readCronInventory } from "@ui/lib/cron/inventory.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { createDocumentVisibility } from "../../../pages/chat/thread-model/document-visibility";

const PAGE_SIZE = 200;
const EMPTY: CronInventory = { jobs: [], error: null };

export type CronInventory = {
  readonly jobs: readonly CronCompactJob[];
  readonly error: string | null;
};

/**
 * All automations, also the paused ones, kept current while the document is visible. Undefined
 * until the first answer. `agentId` limits them to one agent. Call it in an injection context.
 */
export function createCronInventory(agentId: () => string | null = () => null) {
  const app = inject(APPLICATION_CONTEXT);
  const revision = signal(0);
  const retry = () => revision.update((value) => value + 1);
  const connection = storeSignal(app.gateway, () => app.gateway.snapshot);
  const visible = createDocumentVisibility();
  const inventory = signal<CronInventory | undefined>(undefined);

  effect((onCleanup) => {
    onCleanup(
      app.gateway.subscribeEvents((event) => {
        if (event.event === "cron" || isCronInventoryInvalidation(event)) {
          retry();
        }
      }),
    );
  });
  effect((onCleanup) => {
    revision();
    const snapshot = connection();
    const { client } = snapshot;
    const scope = agentId();
    if (!client || !canCallGatewayMethod(snapshot, "cron.list", "operator.read")) {
      inventory.set(EMPTY);
      return;
    }
    if (!visible()) {
      inventory.update((shown) => shown ?? EMPTY);
      return;
    }
    let current = true;
    onCleanup(() => (current = false));
    const publish = (next: CronInventory) => {
      if (current) {
        inventory.set(next);
      }
    };
    untracked(() => readAll(client, scope)).then(
      (jobs) => publish({ jobs, error: null }),
      (error: unknown) =>
        publish(
          error instanceof DOMException && error.name === "AbortError"
            ? (untracked(inventory) ?? EMPTY)
            : { jobs: [], error: formatUiError(error) },
        ),
    );
  });

  return { app, inventory: inventory.asReadonly(), retry };
}

type GatewayClient = NonNullable<ApplicationContext["gateway"]["snapshot"]["client"]>;

async function readAll(client: GatewayClient, agentId: string | null): Promise<CronCompactJob[]> {
  const jobs: CronCompactJob[] = [];
  let offset = 0;
  while (true) {
    const page = await readCronInventory(client, {
      includeDisabled: true,
      compact: true,
      limit: PAGE_SIZE,
      offset,
      sortBy: "name",
      sortDir: "asc",
      ...(agentId ? { agentId } : {}),
    });
    jobs.push(...page.jobs);
    if (!page.hasMore || !page.nextOffset || page.nextOffset <= offset) {
      return jobs;
    }
    offset = page.nextOffset;
  }
}
