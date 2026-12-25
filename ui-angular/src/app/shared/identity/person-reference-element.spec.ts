import { TestBed } from "@angular/core/testing";
import { afterEach, expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { providePersonReferences } from "./person-reference-element";

prepareJsdomForPopovers();
afterEach(() => document.body.replaceChildren());

it("turns a mention in rendered markdown into a reference, and back into its name", async () => {
  TestBed.configureTestingModule({
    providers: [providePersonReferences(), { provide: APPLICATION_CONTEXT, useValue: undefined }],
  });
  TestBed.inject(APPLICATION_CONTEXT, undefined, { optional: true });
  document.body.innerHTML = `<p>Ask <openclaw-person-reference profile-id="profile-ada" label="@Ada">@Ada</openclaw-person-reference>.</p>`;
  const element = document.querySelector("openclaw-person-reference")!;
  expect(element.textContent).toBe("@Ada");
  await vi.waitFor(() => expect(element.querySelector("button")).not.toBeNull());
  const button = element.querySelector("button")!;
  await vi.waitFor(() => expect(button.getAttribute("aria-label")).toBe("Activity for @Ada"));
  // What the reader copies is the same as before.
  expect(document.querySelector("p")!.textContent).toBe("Ask @Ada.");
  element.setAttribute("label", "@Ada Lovelace");
  await vi.waitFor(() => expect(button.textContent).toBe("@Ada Lovelace"));
  const paragraph = document.querySelector("p")!;
  element.remove();
  await vi.waitFor(() => expect(element.querySelector("button")).toBeNull());
  expect(element.textContent).toBe("@Ada Lovelace");
  paragraph.append(element);
  await vi.waitFor(() => expect(element.querySelectorAll("button")).toHaveLength(1));
});
