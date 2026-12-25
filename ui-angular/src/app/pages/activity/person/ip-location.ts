import { ChangeDetectionStrategy, Component, computed, effect, input, signal } from "@angular/core";
import { sleepWithAbort } from "@openclaw/retry";
import { lookupClientGeolocation, type ClientGeolocation } from "@ui/lib/geolocation-lookup.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

const RETRY_DELAYS_MS = [5_000, 15_000, 45_000];

async function locate(address: string, signal: AbortSignal): Promise<ClientGeolocation | null> {
  for (const delay of [0, ...RETRY_DELAYS_MS]) {
    if (delay) {
      await sleepWithAbort(delay, signal).catch(() => undefined);
    }
    if (signal.aborted) {
      return null;
    }
    const result = await lookupClientGeolocation(address);
    if (result.status !== "unavailable" || signal.aborted) {
      return result.status === "located" ? result.location : null;
    }
  }
  return null;
}

/** The town of an address, as far as the Gateway knows it. Nothing otherwise. */
@Component({
  selector: "openclaw-ip-location",
  imports: [IconDirective],
  template: `
    @if (label(); as label) {
      <span>{{ label }}</span>
      @if (location()?.attribution; as source) {
        <a
          target="_blank"
          rel="noreferrer noopener"
          [href]="source.url"
          [attr.aria-label]="source.text"
          [attr.title]="source.text"
          ><svg [appIcon]="info"></svg
        ></a>
      }
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      gap: 4px;
      align-items: center;
    }

    :host:not(:has(span)) {
      display: none;
    }

    a {
      display: inline-flex;
      flex: none;
      color: var(--muted);

      &:is(:hover, :focus-visible) {
        color: var(--text);
      }

      &:focus-visible {
        border-radius: var(--radius-sm);
        outline: 2px solid var(--ring);
      }
    }

    svg {
      display: block;
      width: 16px;
      height: 16px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IpLocation {
  readonly ip = input<string | null>();

  protected readonly info = iconFor("info");
  protected readonly location = signal<ClientGeolocation | null>(null);
  protected readonly label = computed(() => {
    const location = this.location();
    return [location?.city, location?.region ?? location?.country].filter(Boolean).join(", ");
  });
  private readonly address = computed(() => this.ip()?.trim());

  constructor() {
    effect((onCleanup) => {
      const address = this.address();
      this.location.set(null);
      if (!address) {
        return;
      }
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void locate(address, controller.signal).then((location) => {
        if (!controller.signal.aborted) {
          this.location.set(location);
        }
      });
    });
  }
}
