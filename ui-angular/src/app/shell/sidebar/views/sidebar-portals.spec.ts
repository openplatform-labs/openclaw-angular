import { Component, input, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ClosedPermanentPortal } from "@openclaw/gateway-protocol";
import type { PortalsModel } from "../../../pages/portals/state/portals-model";
import { PortalsSidebarSource } from "../../../pages/portals/state/portals-sidebar-source.service";
import { PortalPagesGroup } from "./portal-pages-group";
import { SidebarPortals } from "./sidebar-portals";
import { startView } from "./testing/view-fixture";

const portal = (id: string, title: string, port: number, name?: string) => ({
  id,
  title,
  port,
  listenPort: 41_000 + port,
  publicUrl: `http://127.0.0.1:${41_000 + port}/`,
  createdAtMs: 1,
  ...(name ? { permanent: { name } } : {}),
});
const closed = (name: string, title: string, port: number) =>
  // SAFETY: the list reads no other field of a closed portal.
  ({ name, title, port }) as ClosedPermanentPortal;

async function startPortals() {
  const portals = signal([
    portal("p3000", "Preview", 3000),
    portal("p8080", "Notes", 8080, "notes"),
  ]);
  const closedPermanent = signal([closed("wiki", "Wiki", 9090), closed("p1", "Board", 9091)]);
  const selectedPortalId = signal<string | null>("p8080");
  const presentation = signal<{ routePortalId: string | null }>({ routePortalId: null });
  const view = await startView(SidebarPortals, { inputs: { basePath: "/ui" } });
  // SAFETY: these are the members that the list reads.
  const model = {
    portals,
    closedPermanent,
    selectedPortalId,
    presentation,
  } as unknown as PortalsModel;
  const source = TestBed.inject(PortalsSidebarSource);
  const current = () => view.texts('[aria-current="page"] .sidebar-portals__name');
  return {
    ...view,
    closedPermanent,
    current,
    portals,
    presentation,
    register: () => source.register(model),
    selectedPortalId,
  };
}

it("lists the open portals, then the permanent ones that are closed", async () => {
  const { all, current, onNavigate, register, settle, texts } = await startPortals();
  expect(all(".sidebar-portals__row")).toHaveLength(0);
  const unregister = register();
  await settle();
  expect(texts(".sidebar-portals__name")).toEqual(["Preview", "Notes", "Wiki", "Board"]);
  expect(texts(".sidebar-portals__byline")).toEqual([
    "Port 3000",
    "Port 8080 · Permanent",
    "Port 9090 · Closed",
    "Port 9091 · Closed",
  ]);
  expect(current()).toEqual(["Notes"]);
  const links = all<HTMLAnchorElement>("a");
  expect(links.map((link) => link.getAttribute("href"))).toEqual([
    "/ui/portals?portal=p3000",
    "/ui/portals?portal=notes",
    "/ui/portals?portal=wiki",
    "/ui/portals?portal=.p1",
  ]);
  links[2]?.click();
  expect(onNavigate).toHaveBeenCalledWith("portals", { search: "?portal=wiki" });
  unregister();
  await settle();
  expect(all(".sidebar-portals__row")).toHaveLength(0);
});

it("marks the closed portal that the page shows", async () => {
  const { current, presentation, register, selectedPortalId, settle } = await startPortals();
  register();
  selectedPortalId.set(null);
  await settle();
  // Without one in the address, the page shows the first.
  expect(current()).toEqual(["Wiki"]);
  presentation.set({ routePortalId: ".p1" });
  await settle();
  expect(current()).toEqual(["Board"]);
  presentation.set({ routePortalId: "gone" });
  await settle();
  expect(current()).toEqual([]);
});

@Component({
  imports: [PortalPagesGroup],
  template: `
    <app-portal-pages-group [renderEntry]="entry" />
    <ng-template #entry let-entry
      ><i>{{ entry }}</i></ng-template
    >
  `,
})
class PagesMenu {
  readonly host = input<unknown>();
}

it("offers the open portals in the menu of all pages, by title", async () => {
  const { all, emit, texts, until } = await startView(PagesMenu, {
    handlers: { "portal.list": () => ({ portals: [] }) },
  });
  expect(all(".sidebar-pages-menu__separator")).toHaveLength(0);
  await emit("portal.changed", {
    portals: [portal("p3000", "Preview", 3000), portal("p8080", "Notes", 8080, "notes")],
  });
  await until(() => expect(texts("i")).toEqual(["portal:notes", "portal:p3000"]));
  expect(all(".sidebar-pages-menu__separator")).toHaveLength(1);
});
