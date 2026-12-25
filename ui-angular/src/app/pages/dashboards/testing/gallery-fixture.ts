import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow, SessionsListResult } from "@ui/api/types.ts";
import type { DashboardsRouteData } from "@ui/pages/dashboards/gallery-filters.ts";
import { onTestFinished, vi } from "vitest";

/** Test support only. */
export function galleryRow(
  key: string,
  displayName: string,
  extras: Partial<GatewaySessionRow> = {},
): GatewaySessionRow {
  return { key, kind: "direct", boardFace: "dashboard", displayName, updatedAt: 1, ...extras };
}

export function listResult(sessions: GatewaySessionRow[]): SessionsListResult {
  return {
    ts: 1,
    path: "(multiple)",
    count: sessions.length,
    defaults: { modelProvider: null, model: null, contextTokens: null },
    sessions,
  };
}

export function galleryData(
  sessions: GatewaySessionRow[],
  patch: Partial<DashboardsRouteData> = {},
): DashboardsRouteData {
  return {
    result: listResult(sessions),
    error: null,
    basePath: "",
    fallbackAgentId: "main",
    agents: [{ id: "main", name: "Molty" }],
    mainKey: "main",
    globalScope: false,
    ...patch,
  };
}

/** Previews enter and leave the visible part of the page only when a test says so. */
export function stubIntersections() {
  const observers = new Set<{ targets: Set<Element>; report: (near: boolean) => void }>();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      readonly targets = new Set<Element>();
      constructor(callback: IntersectionObserverCallback) {
        observers.add({
          targets: this.targets,
          report: (isIntersecting) => {
            const entries = [...this.targets].map((target) => ({ target, isIntersecting }));
            if (entries.length > 0) {
              // SAFETY: the pools of ui/src read the target and isIntersecting only.
              callback(
                entries as unknown as IntersectionObserverEntry[],
                this as unknown as IntersectionObserver,
              );
            }
          },
        });
      }
      observe(target: Element) {
        this.targets.add(target);
      }
      unobserve(target: Element) {
        this.targets.delete(target);
      }
      disconnect() {
        this.targets.clear();
      }
      takeRecords() {
        return [];
      }
    },
  );
  onTestFinished(() => void vi.unstubAllGlobals());
  return {
    report(near: boolean) {
      observers.forEach((observer) => observer.report(near));
      TestBed.tick();
    },
    watched: () => [...observers].reduce((count, { targets }) => count + targets.size, 0),
  };
}

export async function settled(check: () => void): Promise<void> {
  await vi.waitFor(() => {
    TestBed.tick();
    check();
  });
}

export function cardTitles(element: Element): (string | undefined)[] {
  return Array.from(element.querySelectorAll("[data-dashboard-session] h2"), (heading) =>
    heading.textContent?.trim(),
  );
}

export function type(field: HTMLInputElement, value: string): void {
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  TestBed.tick();
}
