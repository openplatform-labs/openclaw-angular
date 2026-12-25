import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import { ConfigSectionOutlet } from "./config-section-outlet";
import { CONFIG_SECTIONS } from "./config-sections";

@Component({ template: `<p class="security">Security</p>` })
class Security {}

@Component({ template: `<p class="appearance">Appearance</p>` })
class Appearance {}

function render() {
  prepareJsdomForCarbon();
  vi.spyOn(CONFIG_SECTIONS, "appearance").mockResolvedValue(Appearance as never);
  const security = vi
    .spyOn(CONFIG_SECTIONS, "security")
    .mockRejectedValue(new Error("Synthetic Security module read failed"));
  onTestFinished(() => void vi.restoreAllMocks());
  const fixture = TestBed.createComponent(ConfigSectionOutlet);
  fixture.componentRef.setInput("name", "security");
  const element: HTMLElement = fixture.nativeElement;
  document.body.append(element);
  onTestFinished(() => {
    fixture.destroy();
    element.remove();
  });
  flush();
  return {
    element,
    security,
    failed: () =>
      waitForSettled(() =>
        expect(element.textContent).toContain("Synthetic Security module read failed"),
      ),
    show(name: string) {
      fixture.componentRef.setInput("name", name);
      flush();
    },
  };
}

it("shows a placeholder, and retries code that did not arrive", async () => {
  const { element, security, failed } = render();
  expect(element.querySelector("app-settings-skeleton")).not.toBeNull();
  await failed();
  security.mockResolvedValue(Security as never);
  const retry = element.querySelector<HTMLElement>("app-lazy-view-error button");
  expect(retry?.textContent?.trim()).toBe("Retry");
  retry?.click();
  await waitForSettled(() => expect(element.querySelector(".security")).not.toBeNull());
  expect(element.querySelector("app-lazy-view-error")).toBeNull();
  expect(security).toHaveBeenCalledTimes(2);
});

it("leaves a failed section when another one is opened", async () => {
  const { element, failed, show } = render();
  await failed();
  show("appearance");
  await waitForSettled(() => expect(element.querySelector(".appearance")).not.toBeNull());
  expect(element.querySelector("app-lazy-view-error")).toBeNull();
});
