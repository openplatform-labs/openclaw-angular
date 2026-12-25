import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForComposer } from "../../chat/composer/shell/testing/composer-page";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { waitForSettled } from "../agents/state/testing/page-root";
import { CustodianPage } from "./custodian.page";
import { createPageContext, pageProviders } from "./page/testing/custodian-page";
import { chatReply } from "./surface/testing/custodian-fixture";

prepareJsdomForCarbon();
prepareJsdomForComposer();

async function open(search: string) {
  await i18n.setLocale("en");
  const request = vi.fn(async () => chatReply("Welcome."));
  const { context } = createPageContext(request);
  TestBed.configureTestingModule({
    providers: [
      ...pageProviders(context),
      {
        provide: ROUTE_PAGE,
        useValue: {
          routeId: signal("custodian"),
          location: signal({ pathname: "/custodian", search, hash: "" }),
          presented: signal(true),
          connect: vi.fn(),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(CustodianPage);
  fixture.componentRef.setInput("routeId", "custodian");
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  onTestFinished(() => fixture.destroy());
  await waitForSettled(() => expect(root.textContent).toContain("Welcome."));
  return { root, request };
}

it.each([
  ["", undefined],
  ["?onboarding=1", "onboarding"],
  ["?intent=new-agent", "new-agent"],
])("asks for the welcome that the address %j names", async (search, welcomeVariant) => {
  const { root, request } = await open(search);
  expect(root.querySelector(".custodian__header--minimal") !== null).toBe(
    welcomeVariant === "onboarding",
  );
  expect(request).toHaveBeenCalledWith(
    "openclaw.chat",
    welcomeVariant
      ? expect.objectContaining({ welcomeVariant })
      : expect.not.objectContaining({ welcomeVariant: expect.anything() }),
    expect.anything(),
  );
});

it("lets the shell size the conversation, also after the outlet hid the page", async () => {
  const { root } = await open("");
  root.style.display = "none";
  root.style.display = "";
  expect(getComputedStyle(root).display).toBe("contents");
});
