import { computed, signal, untracked, type WritableSignal } from "@angular/core";
import { gatewayCredentialScope } from "@openclaw/gateway-client/browser";
import type { ApplicationContext } from "@ui/app/context-types.ts";
import type {
  SidebarAttentionItem,
  SidebarInboxEntry,
} from "@ui/components/sidebar-attention-entries.ts";
import { openClawIdFeatureSignal } from "@ui/lib/openclaw-id/feature-lifetime.ts";
import { getSafeLocalStorage } from "@ui/local-storage.ts";
import { showOpenClawIdDialog, type OpenClawIdDialogState } from "../dialogs/open-dialog";

export type JoinRequest = SidebarAttentionItem & { kind: "openClawIdRequest" };
type PromptOutcome =
  "closed" | { readonly requests: readonly JoinRequest[]; readonly review?: JoinRequest["action"] };

/** People who ask to join the Claw. The newest is on screen, the others are counted. */
export class JoinRequestPrompt implements OpenClawIdDialogState {
  readonly newest = computed(() => this.requests()[0]);
  readonly others = computed(() => Math.max(0, this.requests().length - 1));

  constructor(
    private readonly requests: WritableSignal<readonly JoinRequest[]>,
    private readonly finish: (outcome: PromptOutcome) => void,
  ) {}

  /** Remembers the requests, so that they do not ask again. They stay in the inbox. */
  later(): void {
    this.finish({ requests: untracked(this.requests) });
  }

  review(): void {
    this.finish({
      requests: untracked(this.requests),
      review: untracked(this.newest)?.action,
    });
  }

  /** Also when the requests were answered elsewhere or belong to another Gateway. */
  close(): void {
    this.finish("closed");
  }
}

function joinRequests(entries: readonly SidebarInboxEntry[]): JoinRequest[] {
  return entries.filter(
    (entry): entry is JoinRequest =>
      entry.type === "attention" && entry.kind === "openClawIdRequest",
  );
}

/** Where this browser keeps the requests that asked before, for one person on one Gateway. */
function promptedKey(gateway: ApplicationContext["gateway"]): string | null {
  const { phase, selfUser } = gateway.snapshot;
  const url = gateway.connection.gatewayUrl;
  return phase === "connected" && url && selfUser !== undefined
    ? `openclaw.control.openclawIdJoinPrompts.v1:${JSON.stringify([gatewayCredentialScope(url), selfUser?.id ?? null])}`
    : null;
}

function loadPrompted(key: string | null): string[] {
  try {
    const value: unknown = key ? JSON.parse(getSafeLocalStorage()?.getItem(key) ?? "[]") : [];
    return Array.isArray(value) ? value.filter((entry) => typeof entry === "string") : [];
  } catch {
    return [];
  }
}

function savePrompted(key: string | null, signatures: readonly string[]): void {
  try {
    if (key && signatures.length) {
      getSafeLocalStorage()?.setItem(key, JSON.stringify(signatures));
    } else if (key) {
      getSafeLocalStorage()?.removeItem(key);
    }
  } catch {
    // Then the same request asks once more after a reload.
  }
}

type OpenPrompt = {
  readonly key: string;
  readonly requests: WritableSignal<readonly JoinRequest[]>;
  readonly outcome: Promise<PromptOutcome>;
  close(): void;
};

function openPrompt(key: string, initial: readonly JoinRequest[]): OpenPrompt {
  const requests = signal(initial);
  const [first] = initial;
  let prompt: JoinRequestPrompt | undefined;
  const outcome = showOpenClawIdDialog<PromptOutcome>({
    label: () => requests()[0]?.label ?? "",
    description: first?.meta?.status ?? "",
    signal: openClawIdFeatureSignal(),
    cancelValue: "closed",
    content: {
      load: async () => (await import("./join-request-dialog")).JoinRequestDialog,
    },
    canCancel: () => {
      prompt?.later();
      return true;
    },
    createState: (finish) => (prompt = new JoinRequestPrompt(requests, finish)),
  });
  return { key, requests, outcome, close: () => prompt?.close() };
}

/**
 * Asks once about each person who wants to join, and leads to the page that decides. Port of
 * ui/src/components/openclaw-id/join-request-prompt.tsx. Returns the way to stop.
 */
export function bindJoinRequestPrompt(
  context: Pick<ApplicationContext, "gateway" | "sidebarAttention" | "navigate">,
): () => void {
  const shown = new Set<string>();
  let disposed = false;
  let prompt: OpenPrompt | null = null;
  const settle = (opened: OpenPrompt, outcome: PromptOutcome) => {
    if (prompt === opened) {
      prompt = null;
    }
    if (disposed) {
      return;
    }
    if (outcome === "closed") {
      if (!openClawIdFeatureSignal().aborted) {
        sync();
      }
      return;
    }
    const signatures = outcome.requests.map((request) => request.signature);
    signatures.forEach((signature) => shown.add(`${opened.key}\n${signature}`));
    savePrompted(opened.key, [...new Set([...loadPrompted(opened.key), ...signatures])]);
    const action = outcome.review;
    if (action?.kind === "navigate") {
      context.navigate(action.routeId, action.search ? { search: action.search } : undefined);
    }
  };
  const sync = () => {
    const key = promptedKey(context.gateway);
    if (prompt && prompt.key !== key) {
      prompt.close();
      return;
    }
    const requests = key ? joinRequests(context.sidebarAttention.entries) : [];
    const current = requests.map((request) => request.signature);
    const stored = loadPrompted(key);
    const kept = stored.filter((signature) => current.includes(signature));
    if (current.length > 0 && kept.length !== stored.length) {
      savePrompted(key, kept);
    }
    const fresh = requests.filter(
      (request) => !kept.includes(request.signature) && !shown.has(`${key}\n${request.signature}`),
    );
    if (prompt) {
      if (fresh.length === 0) {
        prompt.close();
      } else {
        prompt.requests.set(fresh);
      }
      return;
    }
    if (!key || fresh.length === 0) {
      return;
    }
    const opened = openPrompt(key, fresh);
    prompt = opened;
    opened.outcome.then(
      (outcome) => settle(opened, outcome),
      // Its code did not load. The requests are in the inbox, and a later change asks again.
      () => {
        if (prompt === opened) {
          prompt = null;
        }
      },
    );
  };
  const stops = [context.sidebarAttention.subscribe(sync), context.gateway.subscribe(sync)];
  sync();
  return () => {
    disposed = true;
    stops.forEach((stop) => stop());
    prompt?.close();
  };
}
