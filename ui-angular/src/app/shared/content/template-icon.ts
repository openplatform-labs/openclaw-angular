import { signal, type Signal } from "@angular/core";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { readTemplateReferenceEntry } from "@ui/pages/agents-home/templates-catalog-client.ts";
import { observeIntersection } from "../../core/adapters/observers";

const VIEWPORT_MARGIN = "240px 0px";

export type TemplateIcon = {
  /** Undefined until the catalog entry is known, and while the gateway is disconnected. */
  readonly url: Signal<string | undefined>;
  stop: () => void;
};

/** Looks a template's icon up in the catalog once `host` comes near the viewport. */
export function watchTemplateIcon(
  host: HTMLElement,
  packageName: string,
  gateway: Pick<ApplicationGateway, "snapshot" | "subscribe">,
): TemplateIcon {
  const url = signal<string | undefined>(undefined);
  let nearby = false;
  let stopped = false;
  let current: unknown;
  const refresh = () => {
    const snapshot = gateway.snapshot;
    const hello = nearby && snapshot.phase === "connected" ? snapshot.hello : null;
    if (hello === current) {
      return;
    }
    current = hello;
    if (!hello) {
      url.set(undefined);
      return;
    }
    const publish = (iconUrl: string | undefined) => {
      if (!stopped && current === hello) {
        url.set(iconUrl);
      }
    };
    readTemplateReferenceEntry(snapshot, packageName).then(
      (entry) => publish(entry?.iconUrl),
      () => publish(undefined),
    );
  };
  const stopGateway = gateway.subscribe(refresh);
  const stopViewport = observeIntersection(
    [host],
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        stopViewport();
        nearby = true;
        refresh();
      }
    },
    { rootMargin: VIEWPORT_MARGIN },
  );
  return {
    url: url.asReadonly(),
    stop: () => {
      stopped = true;
      stopGateway();
      stopViewport();
    },
  };
}
