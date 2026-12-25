import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
} from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import {
  hovercardBootstrapIntentActive,
  type HovercardBootstrapTrigger,
} from "@ui/components/lazy-hovercard-registration.ts";
import { sessionProgressHoverTargetFromEvent } from "@ui/components/session-progress-hovercard-target.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { SessionLinkTitles } from "../../session-actions/links/session-link-titles";
import type { SessionHovercardSidebar } from "./session-progress-hovercard";

/** What neutral code of ui/src finds with `closest()`. */
export type SessionProgressHovercardElement = HTMLElement & {
  context: ApplicationContext;
  readSessionLinkTitle(sessionKey: string, href: string): string | undefined;
};

/**
 * Gives the session rows and session links in it a card with what the session does. It surrounds
 * the whole shell, once:
 *
 *     <openclaw-session-progress-hovercard-provider [sidebar]="sidebarSessions.owner()">…
 *
 * The code of the card loads when the user points at the first session or focuses one.
 */
@Component({
  selector: "openclaw-session-progress-hovercard-provider",
  template: "<ng-content />",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionProgressHovercardProvider {
  readonly sidebar = input<SessionHovercardSidebar | null>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly titles = inject(SessionLinkTitles);
  private readonly stops: (() => void)[] = [];
  private starting: Promise<void> | undefined;
  private destroyed = false;

  constructor() {
    const { titles } = this;
    Object.assign(this.element, {
      context: this.context,
      readSessionLinkTitle: (sessionKey, href) => titles.readTitle(sessionKey, href),
    } satisfies Partial<SessionProgressHovercardElement>);
    this.listenForIntent();
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.stop();
    });
  }

  private listenForIntent(): void {
    this.stops.push(
      listen(this.element, "pointerover", (event) => void this.activate(event, "pointer"), true),
      listen(this.element, "focusin", (event) => void this.activate(event, "focus"), true),
    );
  }

  private stop(): void {
    this.stops.splice(0).forEach((stop) => stop());
  }

  private async activate(event: Event, trigger: HovercardBootstrapTrigger): Promise<void> {
    if (trigger === "pointer" && !globalThis.matchMedia?.("(hover: hover)").matches) {
      return;
    }
    const target = sessionProgressHoverTargetFromEvent(event);
    const { target: source } = event;
    if (!target || !source) {
      return;
    }
    try {
      await (this.starting ??= this.start());
    } catch {
      // The next intent tries again.
      this.starting = undefined;
      return;
    }
    if (
      !this.destroyed &&
      target.isConnected &&
      hovercardBootstrapIntentActive(target, trigger, true)
    ) {
      source.dispatchEvent(
        new Event(trigger === "pointer" ? "pointerover" : "focusin", {
          bubbles: true,
          composed: true,
        }),
      );
    }
  }

  private async start(): Promise<void> {
    const { startSessionProgressHovercard } = await import("./session-progress-hovercard");
    if (this.destroyed) {
      return;
    }
    this.stop();
    this.stops.push(
      startSessionProgressHovercard(this.element, {
        context: this.context,
        sidebar: this.sidebar,
        titles: this.titles,
        injector: this.injector,
      }),
    );
  }
}
