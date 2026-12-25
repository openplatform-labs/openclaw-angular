import { PortalPinLink } from "./portal-pin-link";
import { startView } from "./testing/view-fixture";

const notes = {
  id: "p8080",
  title: "Notes app",
  port: 8080,
  listenPort: 41_000,
  publicUrl: "http://127.0.0.1:41000/",
  permanent: { name: "notes" },
  createdAtMs: 1,
};

it("shows the picture of a pinned portal, or its initial without one", async () => {
  const { emit, find, onNavigate, until } = await startView(
    PortalPinLink,
    { handlers: { "portal.list": () => ({ portals: [] }) } },
    { portalKey: "notes" },
  );
  const icon = "data:image/svg+xml;base64,PHN2Zy8+";
  const glyph = () => find(".sidebar-portal-glyph");
  await emit("portal.changed", { portals: [{ ...notes, permanent: { name: "notes", icon } }] });
  await until(() => expect(glyph().getAttribute("src")).toBe(icon));
  await emit("portal.changed", { portals: [notes] });
  await until(() => expect(glyph().tagName).toBe("SPAN"));
  expect(glyph().textContent).toBe("N");
  const link = find<HTMLAnchorElement>("a");
  expect(link.getAttribute("href")).toBe("/portals?portal=notes&view=expanded");
  link.click();
  expect(onNavigate).toHaveBeenCalledWith("portals", { search: "?portal=notes&view=expanded" });
});

it("keeps a portal ID separate from a permanent name that looks like it", async () => {
  const { emit, find, fixture, settle } = await startView(
    PortalPinLink,
    { handlers: { "portal.list": () => ({ portals: [] }) } },
    { portalKey: "p8080" },
  );
  const label = async (key: string) => {
    fixture.componentRef.setInput("portalKey", key);
    await settle();
    return find(".nav-item__text").textContent?.trim();
  };
  const scratch = { ...notes, title: "Scratch", permanent: undefined };
  const named = { ...notes, id: "p9090", port: 9090, permanent: { name: "p8080" } };
  await emit("portal.changed", { portals: [scratch, named] });
  expect(await label("p8080")).toBe("Scratch");
  expect(await label(".p8080")).toBe("Notes app");
  expect(await label("p9090")).toBe("Notes app");
  await emit("portal.changed", { portals: [scratch] });
  expect(await label(".p8080")).toBe(".p8080");
  expect(await label("p9090")).toBe("p9090");
  expect(await label("p8080")).toBe("Scratch");
});
