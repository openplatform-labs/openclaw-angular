import { computed, effect, inject, signal, untracked, type Signal } from "@angular/core";
import { GatewayProtocolRequestError } from "@openclaw/gateway-client/browser";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { BROWSER_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { registerBrowserEnglish } from "@ui/i18n/locales/en-browser.ts";
import { latestBrowserTabCards } from "@ui/lib/chat/browser-tab-preview.ts";
import { resolveGatewayReadRetryDelayMs } from "@ui/lib/gateway-availability.ts";
import { createPageRequestDelay } from "@ui/lib/page-request.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { areUiSessionKeysEquivalent } from "@ui/lib/sessions/session-key.ts";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";

registerEnglishCatalog(registerBrowserEnglish);

type SignIn = { readonly id: string; readonly site?: string; readonly canSubmit: boolean };
type Credentials = { username: string; password: string };

/** One object, because the tabs of a history are remembered by its identity. */
const NO_MESSAGES: readonly unknown[] = [];

export interface BrowserSignInProps {
  /** `browserSignIn` of `ChatFooter` has it. Undefined: hide the card. */
  readonly sessionKey: string | undefined;
  readonly messages?: readonly unknown[];
  readonly toolMessages?: readonly unknown[];
}

export interface BrowserSignInView {
  /** For `track`: the fields of another request are other elements. */
  readonly id: string;
  readonly title: string;
  readonly error: string | undefined;
  readonly busy: boolean;
  /** Undefined when only the page itself can take the password. The card is one line then. */
  readonly fields: { readonly username: string; readonly password: string } | undefined;
  readonly submitLabel: string;
  readonly skipLabel: string;
  /** Opens the page instead of filling in the fields. */
  readonly openLabel: string | undefined;
}

export interface BrowserSignIn {
  readonly view: Signal<BrowserSignInView | null>;
  /**
   * Sends what the form holds, or opens the page when the view has no fields. The form has to
   * hold two native inputs: the user name and the password. It is read once and emptied at once;
   * the password is kept nowhere.
   */
  submit(form: HTMLFormElement): Promise<void>;
  /** Shows the page beside the chat. */
  open(): Promise<void>;
  skip(): Promise<void>;
}

type Connection = {
  readonly client: GatewayBrowserClient;
  readonly hello: ApplicationGateway["snapshot"]["hello"];
  readonly sessionKey: string;
};

/** Takes the text out of the fields, so that nothing keeps it. */
function takeCredentials(form: HTMLFormElement): Credentials | undefined {
  const [username, password] = [...form.elements].filter(
    (element): element is HTMLInputElement => element instanceof HTMLInputElement,
  );
  const credentials = { username: username?.value ?? "", password: password?.value ?? "" };
  form.reset();
  return credentials.username && credentials.password ? credentials : undefined;
}

/**
 * The card for a sign-in that the shared browser of the agent waits for. Create it in the
 * injection context of the view. Port of
 * ui/src/pages/chat/components/chat-browser-sign-in.tsx.
 */
export function createBrowserSignIn(options: {
  props: Signal<BrowserSignInProps>;
  gateway?: ApplicationGateway;
}): BrowserSignIn {
  const { props } = options;
  const gateway = options.gateway ?? inject(APPLICATION_GATEWAY);
  const snapshot = subscribableSignal(
    () => gateway,
    (owner) => owner.snapshot,
  );
  const pending = signal<SignIn | null>(null);
  const busy = signal(false);
  const error = signal<string | undefined>(undefined);
  let revision = 0;
  /** Requests that ended while the list of them was read. */
  let ended: Set<string> | undefined;

  const connection = computed(
    (): Connection | null => {
      const { client, hello = null } = snapshot() ?? {};
      const { sessionKey } = props();
      return client && sessionKey ? { client, hello, sessionKey } : null;
    },
    {
      equal: (left, right) =>
        left?.client === right?.client &&
        left?.hello === right?.hello &&
        left?.sessionKey === right?.sessionKey,
    },
  );
  /** The agent used the browser, so there can be a request from before this page. */
  const usedBrowser = computed(() => {
    const { messages = NO_MESSAGES, toolMessages = NO_MESSAGES } = props();
    return latestBrowserTabCards(messages, toolMessages).size > 0;
  });

  const isCurrent = (owner: Connection, version: number) =>
    version === revision &&
    untracked(connection) === owner &&
    gateway.snapshot.client === owner.client &&
    gateway.snapshot.phase === "connected";
  const display = (next: SignIn | null) => {
    revision += 1;
    busy.set(false);
    error.set(undefined);
    pending.set(next);
  };
  const request = (
    owner: Connection,
    method: "GET" | "POST" | "DELETE",
    id?: string,
    credentials?: Credentials,
  ) =>
    owner.client.request<{
      login?: { id: string } | null;
      site?: string;
      canSubmit?: boolean;
      pendingLoginId?: string;
    }>("browser.request", {
      method,
      path: credentials ? "/login/form" : method === "POST" ? "/login/view" : "/login",
      tabScope: { sessionKey: owner.sessionKey },
      ...(method === "GET" && { query: { card: true } }),
      ...(id && { body: { id, ...credentials } }),
    });

  const read = async (owner: Connection) => {
    const version = ++revision;
    const ignored = new Set<string>();
    ended = ignored;
    try {
      const response = await request(owner, "GET").catch(async (failure: unknown) => {
        if (
          !isCurrent(owner, version) ||
          (failure instanceof GatewayProtocolRequestError && !failure.retryable)
        ) {
          return undefined;
        }
        await createPageRequestDelay(resolveGatewayReadRetryDelayMs(failure)).ready;
        return isCurrent(owner, version) ? request(owner, "GET") : undefined;
      });
      if (!response || !isCurrent(owner, version)) {
        return;
      }
      const id = response.pendingLoginId ?? response.login?.id;
      display(
        id && !ignored.has(id)
          ? { id, site: response.site, canSubmit: response.canSubmit === true }
          : null,
      );
    } catch {
      if (version === revision) {
        display(null);
      }
    } finally {
      if (ended === ignored) {
        ended = undefined;
      }
    }
  };

  effect((onCleanup) => {
    const owner = connection();
    if (!owner) {
      return;
    }
    const mine = (payload: string) => areUiSessionKeysEquivalent(payload, owner.sessionKey);
    const stop = untracked(() =>
      gateway.subscribeEvents(({ event, payload }) => {
        if (typeof payload !== "string") {
          return;
        }
        if (event === "plugin.browser.login_requested" && mine(payload)) {
          void read(owner);
        } else if (event === "plugin.browser.login_view_changed" && mine(payload)) {
          // Another page is open now. What was typed for the last one must not go there.
          pending.update((login) => login && { ...login, canSubmit: false });
        } else if (event === "plugin.browser.login_ended") {
          ended?.add(payload);
          if (untracked(pending)?.id === payload) {
            display(null);
          }
        }
      }),
    );
    onCleanup(() => {
      stop();
      ended = undefined;
      display(null);
    });
  });
  effect(() => {
    const owner = connection();
    if (owner && usedBrowser() && !untracked(pending) && !ended) {
      untracked(() => void read(owner));
    }
  });

  const act = async (kind: "open" | "skip" | "submit", form?: HTMLFormElement) => {
    const owner = untracked(connection);
    const login = untracked(pending);
    const version = revision;
    if (
      !owner ||
      !login ||
      untracked(busy) ||
      !isCurrent(owner, version) ||
      (form && !login.canSubmit)
    ) {
      return;
    }
    const credentials = form && takeCredentials(form);
    if (form && !credentials) {
      return;
    }
    busy.set(true);
    error.set(undefined);
    try {
      await request(owner, kind === "skip" ? "DELETE" : "POST", login.id, credentials);
      if (!isCurrent(owner, version)) {
        return;
      }
      if (kind === "open") {
        window.dispatchEvent(
          new CustomEvent(BROWSER_PANEL_TOGGLE_EVENT, {
            detail: { open: true, sessionKey: owner.sessionKey },
          }),
        );
      } else {
        display(null);
      }
    } catch {
      if (isCurrent(owner, version)) {
        if (kind === "submit") {
          pending.set({ ...login, canSubmit: false });
        } else {
          error.set(t(kind === "skip" ? "browser.signInNotifyFailed" : "browser.signInViewFailed"));
        }
      }
    } finally {
      form?.reset();
      if (isCurrent(owner, version)) {
        busy.set(false);
      }
    }
  };

  return {
    view: computed(() => {
      const login = pending();
      if (!login) {
        return null;
      }
      const { id, site, canSubmit } = login;
      return {
        id,
        title: site ? t("browser.signInTo", { site }) : t("browser.signIn"),
        error: error(),
        busy: busy(),
        fields: canSubmit
          ? { username: t("browser.signInUsername"), password: t("browser.signInPassword") }
          : undefined,
        submitLabel: t(canSubmit ? "browser.signIn" : "browser.signInOpen"),
        skipLabel: t("browser.signInSkip"),
        openLabel: canSubmit ? t("browser.signInInstead") : undefined,
      };
    }),
    submit: (form) => (untracked(pending)?.canSubmit ? act("submit", form) : act("open")),
    open: () => act("open"),
    skip: () => act("skip"),
  };
}
