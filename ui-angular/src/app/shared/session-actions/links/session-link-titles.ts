import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from "@angular/core";
import { SessionLinkTitler } from "@ui/components/session-link-titling.ts";
import {
  installSessionTitleRegistrar,
  type SessionTitleDisplay,
} from "@ui/components/session-progress-hovercard-target.ts";
import { storeSignal } from "../../../core/state/store-signal";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";

type Link = {
  readonly target: HTMLElement;
  readonly label: HTMLElement;
  readonly display?: SessionTitleDisplay;
  release?: () => void;
};

/**
 * `registerSessionTitleTarget` accepts one registrar for the life of the page, so it is this
 * module, which hands the links to the titler that runs and keeps those that came before one did.
 */
const links = new Set<Link>();
let running: SessionLinkTitler | undefined;

const attach = (link: Link) => {
  link.release = running?.register(link.target, link.label, link.display);
};

function register(
  target: HTMLElement,
  label: HTMLElement,
  display?: SessionTitleDisplay,
): () => void {
  const link: Link = { target, label, display };
  links.add(link);
  attach(link);
  return () => {
    links.delete(link);
    link.release?.();
  };
}

/**
 * Shows the title of a session in every link to it. The links register themselves through
 * `registerSessionTitleTarget`; the shell starts this by injecting it.
 */
@Injectable({ providedIn: "root" })
export class SessionLinkTitles {
  readonly #titler = new SessionLinkTitler();
  readonly #revision = signal(0);

  constructor() {
    const context = inject(APPLICATION_CONTEXT);
    const client = storeSignal(context.gateway, () => context.gateway.snapshot.client, {
      equal: Object.is,
    });
    const sessions = storeSignal(context.sessions, () => ({}));
    const connected = computed(() => ({ client: client() }));
    effect(() => {
      this.#titler.client = connected().client;
      this.#titler.context = context;
      sessions();
      untracked(() => this.#titler.refresh());
      this.#revision.update((value) => value + 1);
    });

    installSessionTitleRegistrar(register);
    running = this.#titler;
    links.forEach(attach);
    inject(DestroyRef).onDestroy(() => {
      if (running === this.#titler) {
        running = undefined;
      }
      for (const link of links) {
        link.release?.();
        link.release = undefined;
      }
      this.#titler.disconnect();
    });
  }

  /** Asks again for the title of a link that could not be read. */
  decorate(link: HTMLElement): Promise<void> {
    return this.#titler.decorate(link);
  }

  /** The title that a link shows, when it is known. Follows the session list. */
  readTitle(sessionKey: string, href: string): string | undefined {
    this.#revision();
    return this.#titler.readTitle(sessionKey, href);
  }
}
