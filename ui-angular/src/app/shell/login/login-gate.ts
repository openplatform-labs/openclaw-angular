import { NgComponentOutlet } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  InjectionToken,
  input,
  linkedSignal,
  output,
  type Type,
} from "@angular/core";
import { normalizeBasePath } from "@ui/app-route-paths.ts";
import { beginNativeWindowDrag } from "@ui/app/native-window-drag.ts";
import { controlUiPublicAssetPath } from "@ui/app/public-assets.ts";
import { resolveLoginFailureFeedback } from "@ui/components/login-gate-feedback.ts";
import { registerLoginEnglish } from "@ui/i18n/locales/en-login.ts";
import { registerUpdateActionsEnglish } from "@ui/i18n/locales/en-update-actions.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { ThemeBrandIcon } from "../../shared/brand/theme-brand-icon";
import { themeBranding } from "../../shared/brand/theme-branding";
import { CdsButton } from "../../shared/carbon/elements/button";
import { ToastHost } from "../../shared/dialogs/toast-host";
import { LazyViewError } from "../../shared/ui/lazy-view-error";
import { LazyPart } from "../outlet/lazy-part";
import type { LoginConnection } from "../root/login-connection";
import { canPairBrowserWithGateway } from "./can-pair-browser";
import { createLoginRefresh } from "./login-refresh";
import { LoginStart } from "./login-start";
import { LoginStatus } from "./login-status";
import { catchLostFocus } from "./lost-focus";

registerEnglishCatalog(registerLoginEnglish);
// The texts for a gateway that serves a newer build.
registerEnglishCatalog(registerUpdateActionsEnglish);

/** Loaded when somebody chooses to pair with a code. */
export const BROWSER_PAIR_CARD = new InjectionToken<() => Promise<Type<unknown>>>(
  "BROWSER_PAIR_CARD",
  { factory: () => async () => (await import("./browser-pair-card")).BrowserPairCard },
);

/** The page for signing in to a gateway. It draws `connection` and keeps no secret of its own. */
@Component({
  selector: "openclaw-login-gate",
  imports: [
    CdsButton,
    LazyViewError,
    LoginStart,
    LoginStatus,
    NgComponentOutlet,
    ThemeBrandIcon,
    ToastHost,
    TranslatePipe,
  ],
  templateUrl: "./login-gate.html",
  styleUrl: "./login-gate.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginGate {
  readonly connection = input.required<LoginConnection>();
  /** Where the gateway serves the files of this page. */
  readonly resourceBasePath = input("");
  /** A saved sign-in can be repaired in the settings. */
  readonly offersSettings = input(false);
  readonly openSettings = output();

  protected readonly branding = themeBranding();
  protected readonly basePath = computed(() => normalizeBasePath(this.resourceBasePath()));
  protected readonly logo = computed(() => ({
    moving: controlUiPublicAssetPath("favicon.svg", this.basePath()),
    still: controlUiPublicAssetPath("favicon-still.svg", this.basePath()),
  }));
  protected readonly feedback = computed(() =>
    resolveLoginFailureFeedback(this.connection().state()),
  );
  protected readonly canPair = computed(() =>
    canPairBrowserWithGateway(this.connection().state().gatewayUrl, this.basePath()),
  );
  protected readonly refresh = createLoginRefresh({
    state: () => this.connection().state(),
    resourceBasePath: this.resourceBasePath,
    offered: () => Boolean(this.feedback()?.refreshAction),
  });
  /** What the fields and buttons use: whoever edits or connects no longer wants the refresh. */
  protected readonly edits = computed((): LoginConnection => {
    const connection = this.connection();
    return {
      ...connection,
      setGatewayUrl: (value) => {
        this.refresh.cancel();
        connection.setGatewayUrl(value);
      },
      setSecret: (value) => {
        this.refresh.cancel();
        connection.setSecret(value);
      },
      connect: () => {
        this.refresh.cancel();
        connection.connect();
      },
    };
  });

  /** Ends for good with another gateway: the card must not come back while somebody types. */
  private readonly pairing = linkedSignal({ source: this.canPair, computation: () => false });
  protected readonly pairCard = new LazyPart({
    load: inject(BROWSER_PAIR_CARD),
    onClose: () => this.pairing.set(false),
  });
  /** Null while the card is closed or loads: then the page before it stays. */
  protected readonly shownPairCard = computed(() => {
    const card = this.pairCard.state();
    return this.pairing() && (card.status === "ready" || card.status === "error") ? card : null;
  });
  protected readonly leavePairCard = () => this.pairing.set(false);

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let shown = false;
    afterRenderEffect(() => {
      const closed = shown && this.shownPairCard() === null;
      shown = this.shownPairCard() !== null;
      if (closed) {
        void catchLostFocus(element.querySelector<HTMLElement>(".login-gate__browser-pair-start"));
      }
    });
  }

  protected openPairCard(): void {
    this.pairing.set(true);
    this.pairCard.open();
  }

  protected dragWindow(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      beginNativeWindowDrag(event);
    }
  }
}
