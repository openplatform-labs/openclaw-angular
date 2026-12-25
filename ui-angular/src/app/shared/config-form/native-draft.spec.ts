import { Component, type ElementRef, signal, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NativeDraft, type NativeDraftControl, type NativeDraftState } from "./native-draft";

@Component({
  selector: "app-test-draft",
  template: `<input #control /><span #error role="alert" hidden></span>`,
})
class TestDraft {
  readonly state = signal<NativeDraftState>({
    sourceIdentity: "one",
    pathKey: "name",
    presentationIdentity: "text",
    renderedValue: "one",
  });
  readonly control = viewChild.required<ElementRef<NativeDraftControl>>("control");
  private readonly error = viewChild<ElementRef<HTMLElement>>("error");
  readonly draft = new NativeDraft(this.control, this.error, this.state, {
    preserveFocusedDraft: true,
  });
}

describe("the draft in a native field", () => {
  let host: TestDraft;
  let field: NativeDraftControl;
  let alert: HTMLElement;

  beforeEach(() => {
    const fixture = TestBed.createComponent(TestDraft);
    document.body.append(fixture.nativeElement);
    TestBed.tick();
    host = fixture.componentInstance;
    field = host.control().nativeElement;
    alert = fixture.nativeElement.querySelector("[role=alert]");
  });
  afterEach(() => document.body.replaceChildren());

  const change = (next: Partial<NativeDraftState>) => {
    host.state.update((state) => ({ ...state, ...next }));
    TestBed.tick();
  };

  it("shows the value and writes it again only when its source changes", () => {
    expect(field.value).toBe("one");
    field.value = "typed";
    change({ revalidate: () => undefined });
    expect(field.value).toBe("typed");
    change({ sourceIdentity: "two", renderedValue: "two" });
    expect(field.value).toBe("two");
  });

  it("leaves text alone while someone types, and checks it against the new source", () => {
    field.focus();
    field.value = "typed";
    change({
      sourceIdentity: "two",
      renderedValue: "two",
      revalidate: (target) => host.draft.setValidity(target, "Not allowed"),
    });
    expect(field.value).toBe("typed");
    expect(field.validationMessage).toBe("Not allowed");
  });

  it("connects a message with the field, and takes it away with a new value", () => {
    host.draft.setValidity(field, "Not allowed");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect([alert.hidden, alert.textContent]).toEqual([false, "Not allowed"]);
    change({ sourceIdentity: "two", renderedValue: "two" });
    expect(field.checkValidity()).toBe(true);
    expect(field.getAttribute("aria-invalid")).toBe("false");
    expect(alert.hidden).toBe(true);
  });
});
