import { signal } from "@angular/core";
import type { SkillsSearchParams } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { createPageRequest, createPageRequestDelay } from "@ui/lib/page-request.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { searchClawHub } from "@ui/lib/skills/clawhub-search.ts";
import type { SkillsState } from "@ui/lib/skills/index.ts";

const SEARCH_DELAY_MS = 300;
const OVERVIEW_REUSE_MS = 30_000;

type SearchArgs = { client: GatewayBrowserClient; params: SkillsSearchParams; debounce: boolean };
type Overview = {
  client: GatewayBrowserClient;
  agentRevision: number;
  receivedAt: number;
  results: NonNullable<SkillsState["clawhubSearchResults"]>;
};

const isOverview = ({ category, query }: SkillsSearchParams) => !category && !query?.trim();

/** Searches ClawHub into `data.clawhubSearchResults`: a delay while typing, and pages by cursor. */
export function createSkillsDiscoveryRequest(data: SkillsState) {
  const nextPage = signal<{ cursor: string; initial: boolean } | null>(null);
  const read = signal<{ pending: boolean; error: unknown }>({ pending: false, error: null });
  let overview: Overview | undefined;
  /** The overview of a moment ago is shown again while a new one loads. */
  let returning = false;
  let submit: (() => void) | undefined;
  const request = createPageRequest(() => {}, {
    task: async ({ client, params, debounce }: SearchArgs, { signal: abort }) => {
      if (debounce) {
        const delay = createPageRequestDelay(SEARCH_DELAY_MS);
        submit = delay.cancel;
        const stopAbort = listen(abort, "abort", delay.cancel, { once: true });
        await delay.ready;
        stopAbort();
        abort.throwIfAborted();
        submit = undefined;
      }
      const agentRevision = data.skillsAgentRevision;
      return { page: await searchClawHub(client, params, abort), params, client, agentRevision };
    },
    onComplete: ({ page, params, client, agentRevision }) => {
      returning = false;
      const { cursor } = params;
      if (!cursor && isOverview(params)) {
        overview = { client, agentRevision, receivedAt: performance.now(), results: page.results };
      }
      data.clawhubSearchResults = cursor
        ? [...(data.clawhubSearchResults ?? []), ...page.results]
        : page.results;
      nextPage.set(
        page.nextCursor && page.nextCursor !== cursor
          ? { cursor: page.nextCursor, initial: !cursor }
          : null,
      );
      read.set({ pending: false, error: null });
    },
    onError: (error) => {
      if (returning) {
        data.clawhubSearchResults = null;
        returning = false;
      }
      read.set({ pending: false, error });
    },
  });

  function canReuse(candidate: Overview, client: GatewayBrowserClient): boolean {
    return (
      candidate.client === client &&
      candidate.agentRevision === data.skillsAgentRevision &&
      performance.now() - candidate.receivedAt < OVERVIEW_REUSE_MS &&
      candidate.results.length > 0
    );
  }

  return {
    nextPage: nextPage.asReadonly(),
    /** Not pending while an earlier overview is shown again. */
    read: read.asReadonly(),
    reset(this: void): void {
      overview = undefined;
      if (returning) {
        data.clawhubSearchResults = null;
        returning = false;
      }
      submit = undefined;
      request.reset();
      read.set({ pending: false, error: null });
      nextPage.set(null);
    },
    /** Starts a search that waits for more typing. */
    submit: (): void => submit?.(),
    run(
      this: void,
      client: GatewayBrowserClient,
      params: SkillsSearchParams,
      debounce: boolean,
    ): void {
      if (params.cursor && request.pending) {
        return;
      }
      if (!params.cursor) {
        const previous = isOverview(params) ? overview : undefined;
        returning = previous !== undefined && canReuse(previous, client);
        data.clawhubSearchResults = returning && previous ? previous.results : null;
        if (isOverview(params)) {
          overview = undefined;
        }
        nextPage.set(null);
      }
      submit = undefined;
      read.set({ pending: !returning, error: null });
      void request.run({ client, params, debounce });
    },
  };
}
