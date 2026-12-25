import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import type { ActivityUsageResult } from "@openclaw-src/shared/usage-types.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { loadSettings, patchSettings } from "@ui/app/settings.ts";
import { registerActivityEnglish } from "@ui/i18n/locales/en-activity.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import type { PresenceViewer } from "@ui/lib/presence-users.ts";
import { projectGateway } from "@ui/lib/reactive/application.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { buildSessionUsageDateParams, requestSessionUsage } from "@ui/lib/sessions/usage.ts";
import {
  findPersonUsage,
  PERSON_USAGE_REPORT_DAYS,
  periodDates,
  projectPersonUsage,
} from "@ui/pages/activity/person-usage.ts";
import {
  ACTIVITY_PHONE_QUERY,
  timeFilterDays,
  type ActivityTimeFilter,
} from "@ui/pages/activity/session-activity.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { createMediaQuery } from "../../../shared/content/platform";
import { iconFor } from "../../../shared/ui/icons";
import { injectPersonProfile } from "./profile-viewer";
import { usageSummary } from "./usage-labels";
import { ActivityUsagePlot } from "./usage-plot";

registerEnglishCatalog(registerActivityEnglish);

type Usage = NonNullable<ReturnType<typeof findPersonUsage>>;
type Report = { readonly personId: string; readonly usage: Usage | null };

async function readUsage(
  client: GatewayBrowserClient,
  personId: string,
  dates: readonly string[],
  current: () => boolean,
): Promise<Usage | null> {
  const creatorKey = JSON.stringify(["profile", personId]);
  const startDate = dates[0] ?? "";
  const endDate = dates.at(-1) ?? "";
  const result = await client.request<ActivityUsageResult>("sessions.usage", {
    projection: "activity",
    creatorKey,
    agentScope: "all",
    groupBy: "instance",
    startDate,
    endDate,
    ...buildSessionUsageDateParams("local"),
  });
  const usage = findPersonUsage(result, personId, dates);
  if (usage || !current()) {
    return usage;
  }
  const overview = await requestSessionUsage(
    client,
    { startDate, endDate, scope: "instance", timeZone: "local", creatorKey },
    { projection: "overview", limit: 1 },
  );
  return findPersonUsage(overview, personId, dates);
}

/** How much somebody used, in one sentence and a curve that can be folded away. */
@Component({
  selector: "app-activity-usage-block",
  imports: [ActivityUsagePlot, IconDirective, TranslatePipe],
  templateUrl: "./usage-block.html",
  styleUrls: ["../styles/usage.css", "../styles/recap.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityUsageBlock {
  readonly person = input.required<PresenceViewer | null>();
  readonly time = input.required<ActivityTimeFilter>();

  private readonly gateway = inject(APPLICATION_CONTEXT).gateway;
  private readonly personId = computed(() => this.person()?.id);
  private readonly profile = injectPersonProfile(this.personId);
  protected readonly phone = createMediaQuery(ACTIVITY_PHONE_QUERY);
  protected readonly chevron = iconFor("chevronDown");
  protected readonly collapsed = signal(loadSettings().activityProfileUsageCollapsed === true);

  /** One report covers every period, so that another one shows without waiting. */
  private readonly dates = periodDates(PERSON_USAGE_REPORT_DAYS, Date.now());
  private readonly snapshot = computed(() => projectGateway(this.gateway).read().snapshot);
  private readonly client = computed(() => {
    const snapshot = this.snapshot();
    return snapshot.phase === "connected" &&
      // The Gateway serves this method, but does not list it among those it has.
      canCallGatewayMethod(snapshot, "sessions.usage", "operator.read", {
        requireAdvertisement: false,
      })
      ? snapshot.client
      : null;
  });
  private readonly attempt = signal(0);
  private readonly report = signal<Report | undefined>(undefined);

  protected readonly shown = computed(
    () => this.client() !== null || this.snapshot().phase === "connecting",
  );
  /** Kept while the same person is read again, dropped for another one. */
  private readonly current = computed(() => {
    const report = this.report();
    return report?.personId === this.personId() ? report?.usage : undefined;
  });
  protected readonly failed = computed(() => this.current() === null);
  protected readonly days = computed(() => timeFilterDays(this.time()));
  protected readonly usage = computed(() => {
    const report = this.current();
    return report
      ? projectPersonUsage(
          report.creator,
          this.dates.slice(-this.days()),
          this.profile()?.createdAt,
        )
      : undefined;
  });
  protected readonly summary = computed(() => {
    const usage = this.usage();
    return usage && usageSummary(usage, this.days(), this.collapsed());
  });

  constructor() {
    effect((onCleanup) => {
      const client = this.client();
      const personId = this.personId();
      this.attempt();
      if (!client || !personId) {
        this.report.set(undefined);
        return;
      }
      let active = true;
      onCleanup(() => (active = false));
      const publish = (usage: Usage | null) => {
        if (active) {
          this.report.set({ personId, usage });
        }
      };
      readUsage(client, personId, this.dates, () => active).then(publish, () => publish(null));
    });
  }

  protected retry(): void {
    this.attempt.update((attempt) => attempt + 1);
  }

  protected toggle(): void {
    const collapsed = !this.collapsed();
    this.collapsed.set(collapsed);
    patchSettings({ activityProfileUsageCollapsed: collapsed });
  }
}
