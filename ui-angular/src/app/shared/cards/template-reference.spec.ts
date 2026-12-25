import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { TemplateReferenceIntent } from "../../chat/transcript/view/transcript-surface";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { focused, point, press, renderPage, wait } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { TemplateReference, TemplateReferenceDialog } from "./template-reference";
import { createCardsContext } from "./testing/cards-context";

prepareJsdomForPopovers();
prepareJsdomForCarbon();

const entry = {
  packageName: "@ada/captain",
  displayName: "Release captain",
  ownerHandle: "ada",
  summary: "Prepares each release.",
  channel: "community",
};

@Component({
  imports: [TemplateReference, TemplateReferenceDialog],
  template: `
    <a id="captain" href="#a" data-template-package="@ada/captain">captain</a>
    <a id="gone" href="#b" data-template-package="@ada/gone">gone</a>
    <app-template-reference
      sessionKey="main"
      [intent]="intent()"
      [presented]="presented()"
      (dismissed)="dismissed()"
    >
      <ng-template appTemplateReferenceDialog let-name let-closed="closed">
        <div id="dialog">{{ name }}<button type="button" (click)="closed()">Close</button></div>
      </ng-template>
    </app-template-reference>
  `,
})
class Host {
  readonly intent = signal<TemplateReferenceIntent | null>(null);
  readonly presented = signal(true);
  dismissals = 0;
  dismissed(): void {
    this.dismissals += 1;
    this.intent.set(null);
  }
}

async function render(answer: () => unknown = () => ({ entries: [entry] })) {
  const request = vi.fn((_method: string, _params: unknown) => answer());
  const app = createCardsContext({ request });
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: app.context }],
  });
  const page = await renderPage(Host);
  const refer = async (id: string, type: string, sessionKey = "main") => {
    const anchor = page.get(`#${id}`) as HTMLAnchorElement;
    const { client } = app.context.gateway.snapshot;
    if (type === "focusin") {
      anchor.focus();
    }
    page.host.intent.set({ anchor, client: client!, sessionKey, type });
    await page.settle();
    return anchor;
  };
  return { ...page, app, request, refer };
}

const card = () => {
  const found = document.querySelector<HTMLElement>("app-popover .card");
  return found?.closest(":popover-open, [popover]")?.matches(":popover-open") ? found : null;
};
const dialog = () => document.querySelector("#dialog");

afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
});

it("shows what the template is, first as a placeholder", async () => {
  let resolve = (_value: unknown): void => undefined;
  const { refer, request } = await render(() => new Promise((done) => (resolve = done)));
  void refer("captain", "focusin"); // Only settles once the answer is there.
  await vi.waitFor(() => expect(card()).not.toBeNull());
  expect(card()!.querySelector("[role='status'], [aria-busy='true']")).not.toBeNull();
  expect(card()!.querySelector(".skeleton")).not.toBeNull();
  resolve({ entries: [entry] });
  await vi.waitFor(() => expect(card()!.textContent).toContain("Release captain"));
  expect(card()!.textContent).toContain("by @ada");
  expect(card()!.textContent).toContain("Prepares each release.");
  expect(card()!.querySelector(".skeleton")).toBeNull();
  expect(request.mock.calls[0]![0]).toBe("templates.catalog.search");
});

it("still offers the template when it is not in the catalog", async () => {
  const { refer } = await render();
  await refer("gone", "focusin");
  await vi.waitFor(() => expect(card()?.querySelector("p[role='status']")).toBeTruthy());
  card()!.querySelector<HTMLElement>("cds-button")!.click();
  await vi.waitFor(() => expect(dialog()?.textContent).toContain("@ada/gone"));
});

it("closes shortly after the pointer has left the link and the card", async () => {
  const { host, refer } = await render();
  const anchor = await refer("captain", "focusin");
  anchor.blur();
  await wait(80);
  point(anchor, "pointerenter");
  await wait(200);
  expect(host.dismissals).toBe(0);
  point(anchor, "pointerleave");
  await vi.waitFor(() => expect(host.dismissals).toBe(1));
  await vi.waitFor(() => expect(card()).toBeNull());
});

it("closes with Escape and reports that once", async () => {
  const { host, refer, settle } = await render();
  await refer("captain", "focusin");
  press("Escape");
  await settle();
  expect(card()).toBeNull();
  expect(host.dismissals).toBe(1);
});

it("moves from one link to the next without reporting a close", async () => {
  const { host, refer } = await render();
  await refer("captain", "focusin");
  await refer("gone", "focusin");
  await wait(250);
  expect(host.dismissals).toBe(0);
  expect(card()).not.toBeNull();
});

it("opens the whole template at once for a click, and returns the focus", async () => {
  const { host, refer, get, settle, request } = await render();
  await refer("captain", "click");
  expect(dialog()!.textContent).toContain("@ada/captain");
  expect(card()).toBeNull();
  expect(request).not.toHaveBeenCalled();
  get("#dialog button").click();
  await settle();
  expect(dialog()).toBeNull();
  expect(host.dismissals).toBe(1);
  expect(focused()?.id).toBe("captain");
});

it("replaces the card with the dialog, which the pointer cannot close", async () => {
  const { host, refer, settle } = await render();
  const anchor = await refer("captain", "focusin");
  card()!.querySelector<HTMLElement>("cds-button")!.click();
  await settle();
  expect(dialog()).not.toBeNull();
  expect(card()).toBeNull();
  point(anchor, "pointerleave");
  await wait(250);
  expect(dialog()).not.toBeNull();
  expect(host.dismissals).toBe(0);
});

it("shows nothing for another session, an old connection or a hidden conversation", async () => {
  const { app, host, refer, settle } = await render();
  await refer("captain", "focusin", "another");
  expect(card()).toBeNull();
  await refer("captain", "focusin");
  expect(card()).not.toBeNull();
  host.presented.set(false);
  await settle();
  expect(card()).toBeNull();
  host.presented.set(true);
  await refer("captain", "focusin");
  expect(card()).not.toBeNull();
  app.emit({ client: null });
  await settle();
  expect(card()).toBeNull();
});
