import { Component, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { cancelStaleChunkRecovery } from "@ui/app/stale-chunk-reload.ts";
import { DocumentPage } from "./document-page.component";
import { DocumentPageService } from "./document-page.service";
import { FocusDocumentService } from "./focus-document.service";
import { setupRoot, type RootFixtureOptions } from "./testing/root-fixture";

@Component({ selector: "test-approval", template: "The approval" })
class TestApproval {}

const APPROVAL: RootFixtureOptions["documentMode"] = { kind: "approval", approvalId: "abc" };

afterEach(() => {
  cancelStaleChunkRecovery();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function setup(load: () => Promise<Type<unknown>>, documentMode = APPROVAL) {
  setupRoot({ documentMode });
  TestBed.configureTestingModule({
    providers: [provideRouter([{ path: "approve/:id", loadComponent: load }])],
  });
  const { part } = TestBed.inject(DocumentPageService);
  const open = () => TestBed.inject(Router).navigateByUrl("/approve/abc");
  const show = () => {
    const fixture = TestBed.createComponent(DocumentPage);
    const element: HTMLElement = fixture.nativeElement;
    document.body.append(element);
    fixture.autoDetectChanges();
    return element;
  };
  return { open, part, show };
}

const alert = (element: HTMLElement) => element.querySelector("[role=alert]");
const buttonNamed = (element: HTMLElement, name: string) =>
  [...element.querySelectorAll("button")].find((button) => button.textContent?.trim() === name);

it("keeps the place of the page until its code is there", async () => {
  const page = Promise.withResolvers<Type<unknown>>();
  const { open, show } = setup(() => page.promise);
  const element = show();
  const opened = open();
  expect(element.querySelector("app-loading-state")).not.toBeNull();
  page.resolve(TestApproval);
  await opened;
  await vi.waitFor(() => expect(element.querySelector("app-loading-state")).toBeNull());
  expect(element.querySelector("test-approval")?.textContent).toBe("The approval");
  expect(alert(element)).toBeNull();
});

it("shows a page that failed before the document was on screen, and opens it on request", async () => {
  const load = vi.fn(() => Promise.resolve<Type<unknown>>(TestApproval));
  load.mockRejectedValueOnce(new Error("broken")).mockRejectedValueOnce(new Error("again"));
  const { open, part, show } = setup(load);
  await expect(open()).rejects.toThrow("broken");
  await vi.waitFor(() => expect(part.state().status).toBe("error"));

  const element = show();
  await vi.waitFor(() => expect(alert(element)).not.toBeNull());
  buttonNamed(element, "Retry")!.click();
  await vi.waitFor(() => expect(part.state()).toMatchObject({ error: new Error("again") }));
  await vi.waitFor(() => expect(buttonNamed(element, "Retry")).toBeDefined());
  buttonNamed(element, "Retry")!.click();
  await vi.waitFor(() => expect(element.querySelector("test-approval")).not.toBeNull());
  expect(alert(element)).toBeNull();
  expect(load).toHaveBeenCalledTimes(3);
});

it("offers a way out, and waits for the gateway when the build is gone", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise(() => undefined)),
  );
  const stale = new TypeError("Failed to fetch dynamically imported module: /a.js");
  const { open, part, show } = setup(() => Promise.reject(stale));
  await expect(open()).rejects.toBe(stale);
  const close = vi.spyOn(TestBed.inject(FocusDocumentService), "close").mockReturnValue();
  const element = show();
  await vi.waitFor(() => expect(part.state()).toMatchObject({ status: "error", stale: true }));
  await vi.waitFor(() => expect(buttonNamed(element, "Close")).toBeDefined());
  buttonNamed(element, "Close")!.click();
  expect(close).toHaveBeenCalledOnce();
  buttonNamed(element, "Retry")!.click();
  expect(part.state()).toMatchObject({ status: "error", retrying: true });
});

it("does nothing in the document of the application", async () => {
  const { open, part } = setup(() => Promise.resolve(TestApproval), null);
  await open();
  expect(part.state()).toEqual({ status: "idle" });
});
