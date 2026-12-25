import { Component, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { InlineAlert, type InlineAlertTone } from "./inline-alert";

prepareJsdomForCarbon();

@Component({
  imports: [InlineAlert],
  template: `
    <input />
    <app-inline-alert
      heading="No answer"
      [tone]="tone()"
      [role]="role()"
      [compact]="compact()"
      [dismissible]="dismissible()"
      (dismiss)="dismissed = dismissed + 1"
    >
      <p>{{ text() }}</p>
      <button data-alert-action type="button">Retry</button>
    </app-inline-alert>
  `,
})
class Host {
  readonly tone = signal<InlineAlertTone>("danger");
  readonly role = signal<"alert" | "status" | "note" | "none" | undefined>(undefined);
  readonly compact = signal(false);
  readonly dismissible = signal(false);
  readonly text = signal("The connection was closed.");
  dismissed = 0;
}

let fixture: ComponentFixture<Host>;
let host: Host;
const element = () => fixture.nativeElement as HTMLElement;
const alert = () => element().querySelector("app-inline-alert")!;

beforeEach(async () => {
  fixture = TestBed.createComponent(Host);
  host = fixture.componentInstance;
  document.body.append(element());
  await fixture.whenStable();
});

afterEach(() => fixture.destroy());

describe("inline alert", () => {
  it.each([
    ["danger", "alert"],
    ["warning", "status"],
    ["info", "status"],
    ["success", "status"],
  ] as const)("announces %s as %s, once", async (tone, role) => {
    host.tone.set(tone);
    await fixture.whenStable();
    expect(alert().getAttribute("role")).toBe(role);
    const notification = element().querySelector("cds-callout-notification")!;
    await notification.updateComplete;
    expect(notification.getAttribute("role")).toBeNull();
    expect(notification.shadowRoot?.querySelector("[role], [aria-live]")).toBeNull();
    expect(notification.shadowRoot?.textContent).toContain("No answer");
  });

  it("takes the role that its owner wants, or none", async () => {
    host.role.set("note");
    await fixture.whenStable();
    expect(alert().getAttribute("role")).toBe("note");
    host.role.set("none");
    await fixture.whenStable();
    expect(alert().hasAttribute("role")).toBe(false);
  });

  it("leaves the focus where it is and stays on Escape", async () => {
    const input = element().querySelector("input")!;
    input.focus();
    host.tone.set("warning");
    await fixture.whenStable();
    expect(document.activeElement).toBe(input);
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await fixture.whenStable();
    expect(element().querySelector("cds-callout-notification")?.open).toBe(true);
  });

  it.each([false, true])(
    "keeps its action while it becomes dismissible (compact %s)",
    async (compact) => {
      host.compact.set(compact);
      await fixture.whenStable();
      const action = element().querySelector("[data-alert-action]")!;
      expect(action.textContent).toBe("Retry");
      expect(alert().textContent).toContain("The connection was closed.");
      expect(element().querySelector(".dismiss")).toBeNull();
      host.dismissible.set(true);
      await fixture.whenStable();
      expect(element().querySelector("[data-alert-action]")).toBe(action);
      const dismiss = element().querySelector<HTMLButtonElement>(".dismiss")!;
      expect(dismiss.getAttribute("aria-label")).toBe("Dismiss");
      dismiss.click();
      expect(host.dismissed).toBe(1);
    },
  );
});
