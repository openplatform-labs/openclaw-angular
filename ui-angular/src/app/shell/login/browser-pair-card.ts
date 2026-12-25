import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import chevronLeft from "@carbon/icons/es/chevron--left/16.js";
import { createBrowserPairSession, type BrowserPairState } from "@ui/lib/browser-pair.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { CdsButton } from "../../shared/carbon/elements/button";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { Spinner } from "../../shared/ui/spinner";
import type { LoginConnection } from "../root/login-connection";
import { ConnectCommand } from "./connect-command";
import { catchLostFocus } from "./lost-focus";

/**
 * Pairs this browser with a code that somebody enters on the gateway host. The login page loads it
 * on request, and stops the attempt by destroying it.
 */
@Component({
  selector: "app-browser-pair-card",
  imports: [CdsButton, ConnectCommand, IconDirective, Spinner, TranslatePipe],
  templateUrl: "./browser-pair-card.html",
  styleUrl: "./login-body.css",
  styles: `
    /* Its text lines up with the heading. */
    .login-gate__browser-pair-back {
      margin-inline-start: -16px;
    }

    .back {
      display: inline-flex;
      gap: 6px;
      align-items: center;
    }

    h1 {
      outline: none;
    }

    .note {
      margin: 0;
      color: var(--text);
      font-size: 14px;
      line-height: 1.5;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowserPairCard {
  readonly connection = input.required<LoginConnection>();
  readonly basePath = input.required<string>();
  /** Closes the card. */
  readonly leave = input.required<() => void>();

  protected readonly state = signal<BrowserPairState>({ kind: "idle" });
  protected readonly chevronLeft = chevronLeft;
  /** The code to enter, while the gateway knows about this attempt. */
  protected readonly request = computed(() => {
    const state = this.state();
    return "command" in state ? state : null;
  });
  protected readonly failure = computed(() => {
    const state = this.state();
    return state.kind === "failed" ? state.reason : null;
  });
  /** The button says that it works on it, so that nothing moves. */
  protected readonly startLabel = computed(() => {
    switch (this.state().kind) {
      case "starting":
        return "login.browserPair.starting";
      case "failed":
        return "common.retry";
      default:
        return "login.browserPair.getCode";
    }
  });
  protected readonly session: ReturnType<typeof createBrowserPairSession>;
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>("heading");
  private readonly gatewayUrl = computed(() => this.connection().state().gatewayUrl);

  constructor() {
    const basePath = this.basePath;
    this.session = createBrowserPairSession({
      get basePath() {
        return untracked(basePath);
      },
      onState: (state) => this.state.set(state),
      onApproved: (url) => untracked(() => this.connect(url)),
    });
    effect(() => {
      const url = this.gatewayUrl();
      untracked(() => this.session.retireUnlessTarget(url));
    });
    afterRenderEffect(() => {
      this.state();
      void catchLostFocus(this.heading().nativeElement);
    });
    inject(DestroyRef).onDestroy(() => this.session.dispose());
  }

  protected start(): void {
    void this.session.start(this.gatewayUrl());
  }

  protected back(): void {
    this.session.dispose();
    this.leave()();
  }

  private connect(url: string): void {
    // The address can have changed since the last rendering.
    if (url === this.gatewayUrl()) {
      this.leave()();
      this.connection().connectPaired(url);
    }
  }
}
