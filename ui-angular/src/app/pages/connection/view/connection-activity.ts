import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import type { GatewayStatusSnapshot } from "@ui/components/gateway-vitals.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { Sparkline } from "../../../shared/ui/sparkline";
import { ConnectionPageStore } from "../state/connection-page.store";
import { GatewayCpuVital, GatewayDelayVital, GatewayMemoryVital } from "../vitals/gateway-vitals";

/** How fast the gateway answers and what it uses, measured while the page is visible. */
@Component({
  selector: "app-connection-activity",
  imports: [
    GatewayCpuVital,
    GatewayDelayVital,
    GatewayMemoryVital,
    SettingsSection,
    Sparkline,
    TranslatePipe,
  ],
  templateUrl: "./connection-activity.html",
  styleUrl: "../connection.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectionActivity {
  protected readonly store = inject(ConnectionPageStore);
  protected readonly view = this.store.view;

  protected readonly status = computed(
    (): GatewayStatusSnapshot => this.view().statusHistory.at(-1)?.status ?? {},
  );
  protected readonly showsCpu = this.reported((status) => status.eventLoop?.cpuCoreRatio);
  protected readonly showsMemory = this.reported((status) => status.processMemory?.rssBytes);
  protected readonly showsDelay = this.reported((status) => status.eventLoop?.delayP99Ms);

  protected readonly pingMetrics = computed(() => {
    const ping = this.view().ping;
    return [
      { name: "average", value: ping?.averageMs },
      { name: "p50", value: ping?.p50Ms },
      { name: "p95", value: ping?.p95Ms },
      { name: "p99", value: ping?.p99Ms },
    ];
  });
  protected readonly pingNotice = computed(() => {
    const { pingUnavailable, pingFailed } = this.view();
    if (pingUnavailable) return t("connection.ping.unavailable");
    return pingFailed ? t("connection.ping.failed") : "";
  });

  protected readonly formatPing = (value: number) =>
    `${value.toFixed(1)} ${t("connection.ping.unit")}`;

  /** A line keeps its place from the start; it goes when the gateway turns out not to report it. */
  private reported(read: (status: GatewayStatusSnapshot) => number | undefined) {
    return computed(() => {
      const { systemInfoUnavailable, statusHistory, statusFailed } = this.view();
      return (
        (!systemInfoUnavailable && statusHistory.length === 0 && !statusFailed) ||
        statusHistory.some((sample) => read(sample.status) !== undefined)
      );
    });
  }
}
