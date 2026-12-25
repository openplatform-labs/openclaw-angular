import { signal } from "@angular/core";
import type { RouteLocation } from "@openclaw/uirouter";
import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, expect, it } from "vitest";
import { ROUTE_PAGE, type RoutePageSource } from "../../../shell/outlet/route-page";
import { eventually, openAgentsPage, prepareDom, settle } from "../testing/open-page";
import type { Handlers } from "./testing/page-fixture";

prepareDom();
beforeEach(() => i18n.setLocale("en"));

const location = (pathname: string): RouteLocation => ({ pathname, search: "", hash: "" });

/** The page with an outlet around it that names its address. */
async function openRouted(handlers: Handlers = {}) {
  const address = signal(location("/settings/agents/main"));
  let source: RoutePageSource | undefined;
  const page = await openAgentsPage({
    handlers,
    providers: [
      {
        provide: ROUTE_PAGE,
        useValue: {
          routeId: signal("agents"),
          location: address,
          presented: signal(true),
          connect: (next: RoutePageSource) => (source = next),
        },
      },
    ],
  });
  const status = () => source!.status().kind;
  return { ...page, address, status, reload: () => source!.reload!() };
}

it("is ready for its address, and never for the one before", async () => {
  const page = await openRouted();
  await eventually(() => expect(page.status()).toBe("ready"));
  page.address.set(location("/settings/agents/writer"));
  expect(page.status()).toBe("pending");
  await page.router.navigateByUrl("/settings/agents/writer");
  await eventually(() => expect(page.status()).toBe("ready"));
  expect(page.service().view().selectedAgentId).toBe("writer");
});

it("reads its address again when the outlet asks for it", async () => {
  const page = await openRouted();
  await eventually(() => expect(page.status()).toBe("ready"));
  const reloaded = page.reload();
  expect(page.status()).toBe("pending");
  await reloaded;
  expect(page.status()).toBe("ready");
});

it("does not confirm a copy that the reader no longer waits for", async () => {
  const page = await openAgentsPage();
  const service = page.service();
  const copy = service.copyAgentId();
  service.forgetCopy();
  await copy;
  await settle();
  expect(service.idCopied()).toBe(false);
});
