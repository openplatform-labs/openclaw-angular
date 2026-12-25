import { formatByteSize } from "@openclaw/normalization-core";
import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { collectGatewayStatusSamples } from "@ui/components/gateway-vitals.ts";
import { registerDebugEnglish } from "@ui/i18n/locales/en-debug.ts";
import { formatDurationHuman } from "@ui/lib/format-duration.ts";
import { i18nRevision, registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Sparkline } from "../../../shared/ui/sparkline";
import {
  GatewayCpuVital,
  GatewayDelayVital,
  GatewayMemoryVital,
} from "../../connection/vitals/gateway-vitals";
import type { DebugOverlaySample, DebugOverlayStatus } from "./debug-overlay.store";

registerEnglishCatalog(registerDebugEnglish);

const SLOW_PING_MS = 250;

const formatStorage = (bytes: number) =>
  formatByteSize(bytes, {
    style: "legacy-binary",
    maxUnit: "tera",
    separator: " ",
    fractionDigits: (value, unit) => (unit === "byte" ? null : value < 10 ? 1 : 0),
  });
const formatFree = (value: number) => t("debug.overlay.freeShort", { value: formatStorage(value) });
const formatPing = (value: number) =>
  t("debug.overlay.pingMs", { value: String(Math.round(value)) });

/** The processor, memory and delay of the gateway, with the disks and the uptime of its host. */
@Component({
  selector: "app-debug-overlay-status",
  imports: [GatewayCpuVital, GatewayDelayVital, GatewayMemoryVital, Sparkline, TranslatePipe],
  template: `
    <div class="gateway-vitals">
      <app-gateway-cpu-vital
        class="gateway-vital gateway-vital--cpu"
        [status]="status()"
        [history]="history()"
      />
      <app-gateway-memory-vital
        class="gateway-vital gateway-vital--memory"
        [status]="status()"
        [history]="history()"
      />
      <app-gateway-delay-vital
        class="gateway-vital gateway-vital--delay"
        [status]="status()"
        [history]="history()"
      />
    </div>
    @if (disks().length) {
      <div class="gateway-vitals debug-overlay__disks">
        @for (disk of disks(); track disk.path) {
          <app-sparkline
            autorange
            plainLabel
            class="gateway-vital gateway-vital--disk"
            [attr.title]="disk.path"
            [label]="disk.label"
            [sub]="disk.total"
            [samples]="disk.samples"
            [format]="formatFree"
          />
        }
      </div>
    }
    @if (uptime(); as uptime) {
      <div class="debug-overlay__vitals-footer">{{ "debug.overlay.uptime" | t }} {{ uptime }}</div>
    }
  `,
  styles: `
    :host {
      display: block;
    }

    .gateway-vitals {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
      gap: 8px;
    }

    .gateway-vital--cpu {
      --sparkline-height: 28px;
    }

    .debug-overlay__disks {
      margin-top: 8px;
    }

    .debug-overlay__vitals-footer {
      margin-top: 8px;
      color: var(--muted);
      font-family: var(--mono);
      font-size: 10px;
      text-align: end;
    }

    @media (max-width: 560px) {
      .gateway-vitals {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DebugOverlayStatusView {
  readonly status = input.required<DebugOverlayStatus>();
  readonly history = input.required<readonly DebugOverlaySample[]>();

  protected readonly formatFree = formatFree;
  protected readonly disks = computed(() => {
    i18nRevision();
    const history = this.history();
    return (this.status().disks ?? []).map(({ path, totalBytes }) => ({
      path,
      label: `${t("debug.overlay.disk")} ${path}`,
      total: t("debug.overlay.totalShort", { value: formatStorage(totalBytes) }),
      samples: collectGatewayStatusSamples(
        history,
        ({ disks }) => disks?.find((disk) => disk.path === path)?.availableBytes,
      ),
    }));
  });
  protected readonly uptime = computed(() => {
    const { uptimeMs } = this.status();
    return uptimeMs === undefined ? null : formatDurationHuman(uptimeMs);
  });
}

/** The small overlay: processor, memory, and how long the gateway takes to answer. */
@Component({
  selector: "app-debug-overlay-widget",
  imports: [GatewayCpuVital, GatewayMemoryVital, Sparkline, TranslatePipe],
  template: `
    <app-gateway-cpu-vital
      class="gateway-vital gateway-vital--cpu"
      layout="mini"
      [status]="status()"
      [history]="history()"
    />
    <app-gateway-memory-vital
      class="gateway-vital gateway-vital--memory"
      layout="mini"
      [status]="status()"
      [history]="history()"
    />
    <app-sparkline
      class="gateway-vital gateway-vital--ping"
      layout="mini"
      [attr.title]="'debug.overlay.pingDescription' | t"
      [label]="'debug.overlay.ping' | t"
      [samples]="pings()"
      [format]="formatPing"
      [floorMax]="20"
      [degraded]="slow()"
    />
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1.4fr) repeat(2, minmax(0, 1fr));
      gap: 4px;
    }

    /* A second line of text has to fit in the same height. */
    .gateway-vital--cpu {
      --sparkline-height: 11px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DebugOverlayWidget {
  readonly status = input.required<DebugOverlayStatus>();
  readonly history = input.required<readonly DebugOverlaySample[]>();

  protected readonly formatPing = formatPing;
  protected readonly slow = computed(() => this.status().pingMs > SLOW_PING_MS);
  protected readonly pings = computed(() =>
    collectGatewayStatusSamples(this.history(), (status) => status.pingMs),
  );
}
