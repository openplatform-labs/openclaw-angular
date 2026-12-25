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
import { registerApprovalsEnglish } from "@ui/i18n/locales/en-approvals.ts";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import { createCompactMsFormatter, createMsFormatter } from "@ui/lib/format.ts";
import { getLocale, registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { LearnMoreLink, RetryAction } from "../../shared/settings-kit/links";
import {
  SettingsPage,
  SettingsPageHeader,
  SettingsWorkspace,
} from "../../shared/settings-kit/settings-page";
import { SettingsSection } from "../../shared/settings-kit/settings-section";
import { SettingsEmpty, SettingsSkeleton } from "../../shared/settings-kit/settings-status";
import { Button } from "../../shared/ui/button";
import { InlineAlert } from "../../shared/ui/inline-alert";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { ApprovalsPageStore, type HistoryLoad } from "./state/approvals-page.store";
import { ApprovalHistoryRow } from "./view/approval-history-row";
import { StandingGrantRow } from "./view/standing-grant-row";

registerEnglishCatalog(registerApprovalsEnglish);
registerEnglishCatalog(registerRouteSubtitlesEnglish);

/** Commands that automations may run without asking, and the approvals that were decided. */
@Component({
  selector: "openclaw-approvals-page",
  imports: [
    ApprovalHistoryRow,
    Button,
    InlineAlert,
    LearnMoreLink,
    RetryAction,
    SettingsEmpty,
    SettingsPage,
    SettingsPageHeader,
    SettingsSection,
    SettingsSkeleton,
    SettingsWorkspace,
    StandingGrantRow,
    TranslatePipe,
  ],
  providers: [ApprovalsPageStore],
  templateUrl: "./approvals.page.html",
  styleUrl: "./approvals.css",
  encapsulation: ViewEncapsulation.None,
  styles: "openclaw-approvals-page { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApprovalsPage {
  readonly routeId = input.required<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  protected readonly store = inject(ApprovalsPageStore);
  protected readonly docsUrl = "https://docs.openclaw.ai/tools/exec-approvals";
  protected readonly requiredScope = "operator.approvals";

  protected readonly historyFailure = computed(() => this.failure("reset"));
  protected readonly moreFailure = computed(() => this.failure("more"));
  protected readonly loadingMore = computed(() => this.store.loading() === "more");
  /** The times are written anew with each page that arrives, and in another language. */
  protected readonly rows = computed(() => {
    getLocale();
    const short = createCompactMsFormatter({
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
    const full = createMsFormatter({ dateStyle: "medium", timeStyle: "short" });
    return this.store.items()?.map((item) => ({
      item,
      time: short(item.resolvedAtMs),
      fullTime: full(item.resolvedAtMs),
    }));
  });

  constructor() {
    const route = inject(ROUTE_PAGE);
    route.connect({
      // The sections show by themselves what is loading and what failed.
      status: computed(() => {
        route.location();
        return { kind: "ready" };
      }),
      reload: () => this.store.reload(),
    });
  }

  /** The message goes with its button, so the focus moves to the heading of the page. */
  protected retry(header: SettingsPageHeader): void {
    header.focusHeading();
    void this.store.reload();
  }

  protected async loadMore({ currentTarget: button }: MouseEvent): Promise<void> {
    const known = this.store.items()?.length ?? 0;
    await this.store.loadMore();
    // The button goes with the last page. The focus moves on to the first new row.
    if (this.store.nextCursor() === null && document.activeElement === button) {
      afterNextRender(
        () =>
          this.host
            .querySelectorAll<HTMLElement>(".approval-log__summary")
            [known]?.focus({ preventScroll: true }),
        { injector: this.injector },
      );
    }
  }

  private failure(kind: HistoryLoad): string | null {
    const failure = this.store.failure();
    return failure?.kind === kind ? failure.message : null;
  }
}
