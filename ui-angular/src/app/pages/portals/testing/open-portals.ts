import { signal, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { PortalSummary } from "@openclaw/gateway-protocol";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { onTestFinished, vi } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../../core/adapters/testing/gateway-fixture";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { NavigationService } from "../../../core/routing/navigation.service";
import { SettingsService } from "../../../core/settings/settings.service";
import { ToastService } from "../../../core/toasts/toast.service";
import { mount } from "../../../features/github-connections/testing/view-queries";
import { overlaySettled } from "../../../shared/floating/testing/popover-dom";
import { ShellFrame } from "../../../shell/frame/shell-frame";
import { ROUTE_PAGE, type RoutePageSource } from "../../../shell/outlet/route-page";
import { PortalsView } from "../views/portals-view";

/** Test support only. */
export const seeded = {
  id: "p3000",
  title: "Seeded app",
  port: 3000,
  listenPort: 43_123,
  tokenQuery: "openclaw_portal=secret-token",
  url: "https://preview.example.test:8443/context/app?view=one%2Ftwo&openclaw_portal=secret-token#section",
  publicUrl: "https://preview.example.test:8443/context/app?view=one%2Ftwo#section",
  description: "Use the seeded test account.",
  createdAtMs: 1_000,
} satisfies PortalSummary;
export const other = {
  ...seeded,
  id: "p4000",
  title: "Other app",
  port: 4000,
  createdAtMs: 2_000,
} satisfies PortalSummary;

const METHODS = [
  "portal.list",
  "portal.close",
  "portal.open",
  "environments.status",
  "ui.command.result",
];
export const access = (scopes: string[], methods = METHODS) => ({
  hello: gatewayHello(methods, scopes),
});

type Inputs = Partial<
  Record<"routePortalId" | "requestedPortalId" | "requestedEnvironmentId", string>
> &
  Partial<Record<"embedded" | "mobile" | "presented" | "expanded", boolean>>;

export type OpenPortalsOptions = {
  inputs?: Inputs;
  snapshot?: Partial<ApplicationGatewaySnapshot>;
  sidebarEntries?: string[];
  /** The sidebar has the list. */
  listed?: boolean;
  /** Opens this component at the address in place of the view. */
  component?: Type<unknown>;
  search?: string;
};

/** The view against a gateway that answers with `handler`, with an answer to every probe. */
export function openPortals(
  handler: RequestHandler,
  {
    inputs = {},
    snapshot,
    sidebarEntries = [],
    listed,
    component,
    search = "",
  }: OpenPortalsOptions = {},
) {
  const request = vi.fn(handler);
  const source = createGatewayFixture({ client: gatewayClient(request), hello: null });
  source.mutate({ ...access(["operator.write"]), ...snapshot });
  const events = new Set<(event: { event: string }) => void>();
  Object.assign(source.gateway, {
    connection: { gatewayUrl: "wss://gateway.example.test:18789/control" },
    subscribeEvents: (listener: (event: { event: string }) => void) => {
      events.add(listener);
      return () => events.delete(listener);
    },
  });
  const probe = vi.fn<() => Promise<Response>>(async () => new Response());
  vi.stubGlobal("fetch", probe);
  onTestFinished(() => void vi.unstubAllGlobals());

  const settings = signal({ sidebarEntries });
  const confirm = vi.fn<(options: { title: string; message: string }) => Promise<boolean>>(
    async () => true,
  );
  const navigate = vi.fn(async () => true);
  const replace = vi.fn(async () => true);
  const toast = vi.fn();
  const location = signal({ pathname: "/portals", search, hash: "" });
  let route: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: source.gateway },
      { provide: DialogService, useValue: { confirm } },
      { provide: ToastService, useValue: { show: toast } },
      { provide: NavigationService, useValue: { navigate, replace } },
      {
        provide: SettingsService,
        useValue: {
          settings,
          patch: (patch: { sidebarEntries: string[] }) => settings.set(patch),
        },
      },
      {
        provide: ROUTE_PAGE,
        useValue: {
          routeId: signal("portals"),
          location,
          presented: signal(true),
          connect: (next: RoutePageSource) => (route = next),
        },
      },
      ...(listed === undefined
        ? []
        : [
            {
              provide: ShellFrame,
              useValue: { view: () => ({ sidebarProperties: { sidebarAlongsidePage: listed } }) },
            },
          ]),
    ],
  });
  const view = mount<unknown>(component ?? PortalsView, {
    ...(component ? { routeId: "portals" } : inputs),
  });

  const settled = (check: () => void) =>
    vi.waitFor(() => {
      TestBed.tick();
      check();
    });
  const frame = () => view.query<HTMLIFrameElement>("iframe");
  const item = (name: string) =>
    view
      .all('[role="menuitem"]')
      .find((entry) => (entry.getAttribute("aria-label") ?? entry.textContent)?.trim() === name) ??
    null;
  const expectFrame = (title: string) =>
    settled(() => {
      if (frame()?.title !== `${title} portal preview`) {
        throw new Error(`No frame of ${title}: ${frame()?.title ?? view.text()}`);
      }
    });
  return {
    ...view,
    source,
    request,
    confirm,
    navigate,
    replace,
    toast,
    settings,
    probe,
    frame,
    expectFrame,
    settled,
    location,
    route: () => route,
    calls: (method: string): unknown[] =>
      request.mock.calls.filter(([name]) => name === method).map(([, params]) => params),
    publish(patch: Partial<ApplicationGatewaySnapshot>) {
      source.publish(patch);
      TestBed.tick();
    },
    press(name: string) {
      view.button(name).click();
      TestBed.tick();
    },
    item,
    async openMenu() {
      view.button("Portal options").click();
      TestBed.tick();
      await overlaySettled();
      TestBed.tick();
    },
    async choose(name: string) {
      const entry = item(name);
      if (!entry) {
        throw new Error(`No menu item "${name}" among: ${view.texts('[role="menuitem"]')}`);
      }
      entry.click();
      await overlaySettled();
      TestBed.tick();
    },
    toggle(detail: Record<string, unknown>) {
      const instance: unknown = view.fixture.componentInstance;
      if (!(instance instanceof PortalsView)) {
        throw new Error("Only the view takes a toggle");
      }
      instance.handleToggleRequest(
        new CustomEvent("openclaw:portal-toggle", { detail: { open: true, ...detail } }),
      );
      TestBed.tick();
    },
  };
}
