import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { finishBootFrame } from "@ui/app/boot-composer.ts";
import { controlUiPublicAssetPath } from "@ui/app/public-assets.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { OpenclawMascot } from "../../shared/brand/openclaw-mascot";
import { Button } from "../../shared/ui/button";
import { Spinner } from "../../shared/ui/spinner";
import { GatewayWordmarkText } from "../../shell/sidebar/frame/gateway-wordmark";
import { ApprovalContent } from "./approval-content";
import { createApprovalPage } from "./approval-page-state";
import { approvalSeverity, approvalTitle } from "./approval-texts";
import { connectDocumentTitle } from "./document-title";

/** The scope that lets a person read every request. */
const REQUIRED_SCOPE = "operator.approvals";

/**
 * The document of one request for approval, without the shell: it loads the request, follows it and
 * records the decision. Whoever shows it has the main landmark.
 */
@Component({
  selector: "openclaw-approval-page",
  imports: [ApprovalContent, Button, GatewayWordmarkText, OpenclawMascot, Spinner, TranslatePipe],
  templateUrl: "./approval-page-content.html",
  styleUrls: ["./styles/approval-page.css", "./styles/approval-unavailable.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApprovalPageContent {
  readonly approvalId = input("");

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  protected readonly requiredScope = REQUIRED_SCOPE;
  protected readonly logo = controlUiPublicAssetPath(
    "apple-touch-icon.png",
    this.context.resourceBasePath,
  );
  protected readonly controlUi = `${this.context.basePath}/chat`;

  protected readonly page = createApprovalPage({
    context: this.context,
    approvalId: this.approvalId,
    onOutcome: () => this.focusOutcome(),
  });

  protected readonly view = computed(
    (): "missing-scope" | "loading" | "connection" | "unavailable" | "content" => {
      const { approval, requestError } = this.page.state();
      const loading = this.page.loading();
      if (requestError === "access" && !loading) {
        return "missing-scope";
      }
      if (approval && requestError !== "unavailable") {
        return "content";
      }
      if (requestError === "connection") {
        return "connection";
      }
      return loading ? "loading" : "unavailable";
    },
  );
  protected readonly approvals = computed(() => {
    const { approval } = this.page.state();
    return approval ? [approval] : [];
  });
  protected readonly documentState = computed(() => {
    const view = this.view();
    if (view === "content") {
      return this.page.state().approval?.status ?? "loading";
    }
    return view === "connection" ? "connection-error" : view;
  });
  protected readonly severity = computed(() =>
    approvalSeverity(this.page.state().approval?.presentation),
  );
  protected readonly busy = computed(
    () => this.page.loading() || this.page.state().resolvingDecision !== null,
  );

  constructor() {
    connectDocumentTitle(() => `${this.title()} — ${t("approvalPage.brandName")}`);
    afterNextRender(() => finishBootFrame());
  }

  private title(): string {
    const { approval, requestError, resolutionOrigin } = this.page.state();
    if (requestError === "access") {
      return t("approvalPage.accessRequiredTitle");
    }
    if (requestError === "unavailable") {
      return t("approvalPage.unavailableTitle");
    }
    if (approval) {
      return approvalTitle(approval, resolutionOrigin);
    }
    return t(
      requestError === "connection"
        ? "approvalPage.connectionErrorTitle"
        : "approvalPage.loadingTitle",
    );
  }

  /** The buttons are gone, so the heading says what became of the request. */
  private focusOutcome(): void {
    afterNextRender(
      () => {
        if (this.page.state().approval?.status === "pending") {
          return;
        }
        const heading = this.host.querySelector<HTMLElement>("#approval-page-title");
        heading?.focus({ preventScroll: true });
        heading?.scrollIntoView?.({ behavior: "auto", block: "center", inline: "nearest" });
      },
      { injector: this.injector },
    );
  }
}
