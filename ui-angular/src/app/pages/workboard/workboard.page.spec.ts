import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import { CONTROL_UI_BASE_PATH } from "../../core/routing/base-path";
import { WorkboardPage } from "./workboard.page";

beforeEach(() => i18n.setLocale("en"));

it("says that this version has no workboard, with a way back", () => {
  TestBed.configureTestingModule({
    providers: [{ provide: CONTROL_UI_BASE_PATH, useValue: "" }],
  });
  const fixture = TestBed.createComponent(WorkboardPage);
  fixture.componentRef.setInput("routeId", "workboard");
  TestBed.tick();
  const host: HTMLElement = fixture.nativeElement;
  expect(host.querySelector("h1")?.textContent).toBe("Workboard");
  expect(host.querySelector('[role="status"]')?.textContent).toContain(
    "does not include Workboard",
  );
  expect(host.querySelector("a")?.getAttribute("href")).toBe("/chat");
});
