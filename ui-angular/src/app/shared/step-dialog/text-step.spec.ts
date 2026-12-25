import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { focused, press } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { delegateCarbonFocus, typeInto } from "../model/testing/carbon-fields";
import { renderStep, type StepPage } from "./testing/step-page";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

type Field = HTMLElementTagNameMap["cds-text-input"];

const SECRET = "synthetic-key";
const SIGN_IN = "https://accounts.example.test/authorize?state=synthetic";
const CALLBACK = "http://127.0.0.1:8787/callback?code=synthetic";

let page: StepPage;
const field = () => page.find<Field>("cds-text-input")!;
const secret = () => page.find<HTMLInputElement>("app-sensitive-input input")!;
const reveal = () => page.find<HTMLButtonElement>("app-sensitive-input button")!;

async function type(target: HTMLElement, value: string): Promise<void> {
  typeInto(target, value);
  await page.settle();
}

/** Everything a script of the page could read: the document with open shadow roots and fields. */
function everything(root: ParentNode = document): string {
  return [...root.querySelectorAll<HTMLElement>("*")]
    .map((element) =>
      [
        ...element.getAttributeNames().map((name) => element.getAttribute(name)),
        (element as HTMLInputElement).value,
        element.children.length === 0 ? element.textContent : "",
        element.shadowRoot ? everything(element.shadowRoot) : "",
      ].join(" "),
    )
    .join(" ");
}

describe("a text step", () => {
  beforeAll(delegateCarbonFocus);
  afterEach(() => {
    page.fixture.destroy();
    vi.restoreAllMocks();
  });

  it("keeps the draft through an error, sends it, and starts empty in the next step", async () => {
    page = await renderStep(
      { type: "text", message: "Account name\nUse your team account" },
      { presentation: "channels", value: "" },
    );
    expect(field().label).toBe("Account name\nUse your team account");
    const input = field();
    await type(input, "typed account");
    expect(page.host.value()).toBe("typed account");
    await page.show({ error: "Unknown account" });
    expect(field()).toBe(input);
    expect([input.value, input.invalid]).toEqual(["typed account", true]);
    const error = input.querySelector('[slot="invalid-text"] [role="alert"]')!;
    expect([error.id, error.textContent.trim()]).toEqual(["answer-error", "Unknown account"]);
    page.button("Submit").click();
    expect(page.host.answered.mock.calls).toEqual([["typed account"]]);
    expect(page.host.value()).toBe("typed account");
    await page.show({ step: { id: "next", type: "text" }, value: "", error: undefined });
    expect(field()).not.toBe(input);
    expect([field().value, field().label, field().hideLabel]).toEqual(["", "Answer", true]);
  });

  it("answers with Enter, but not with one that ends a composition", async () => {
    page = await renderStep({ type: "text", message: "Name" }, { value: "한국" });
    field().focus();
    expect(press("Enter", { isComposing: true })).toBe(true);
    expect(page.host.answered).not.toHaveBeenCalled();
    field().dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
    press("Enter");
    expect(page.host.answered).not.toHaveBeenCalled();
    field().dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true }));
    press("Enter");
    expect(page.host.answered.mock.calls).toEqual([["한국"]]);
  });

  it("stays in place while the gateway works, and takes no second answer", async () => {
    page = await renderStep(
      { type: "text", message: "Name" },
      { value: "first", presentation: "model-setup" },
    );
    const input = field();
    const status = page.find("app-step-status")!;
    input.focus();
    press("Enter");
    await page.show({ busy: true });
    expect(field()).toBe(input);
    expect([input.value, input.readonly, page.button("Submit").disabled]).toEqual([
      "first",
      true,
      true,
    ]);
    expect(page.find("form")!.getAttribute("aria-busy")).toBe("true");
    expect(status.querySelector('[role="status"]')!.textContent).toContain("Working");
    press("Enter");
    expect(page.host.answered).toHaveBeenCalledOnce();
    await page.show({ busy: false });
    expect(page.find("app-step-status")).toBe(status);
    expect(status.textContent.trim()).toBe("");
    expect(focused()).toBe(input);
  });

  it("hides a secret, and shows it only on demand", async () => {
    page = await renderStep(
      { type: "text", message: "Key", sensitive: true, placeholder: "Token" },
      { errorId: "secret-error", cancelable: true },
    );
    const input = secret();
    expect(page.find("label")!.textContent).toBe("Key");
    expect((page.find("label") as HTMLLabelElement).control).toBe(input);
    expect([input.type, input.placeholder, input.autocomplete]).toEqual([
      "password",
      "Token",
      "off",
    ]);
    expect(input.getAttribute("aria-describedby")).toBe("secret-error");
    await type(input, SECRET);
    expect(everything()).toContain(SECRET);
    expect(page.controls.textContent).toContain("*".repeat(SECRET.length));
    reveal().click();
    await page.settle();
    expect(secret()).toBe(input);
    expect([input.type, input.value]).toEqual(["text", SECRET]);
    page.get("#cancel").click();
    expect(page.host.cancelled).toHaveBeenCalledOnce();
  });

  it("forgets a secret as soon as it is sent", async () => {
    const output = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
      vi.spyOn(console, level),
    );
    page = await renderStep({ type: "text", message: "Key", sensitive: true }, { value: "" });
    const input = secret();
    await type(input, SECRET);
    reveal().click();
    await page.settle();
    const drafts: unknown[] = [];
    page.host.answered.mockImplementation(() => drafts.push(page.host.value()));
    input.focus();
    press("Enter");
    // The draft of the owner is empty before the answer reaches it.
    expect(drafts).toEqual([""]);
    expect(page.host.answered.mock.calls).toEqual([[SECRET]]);
    await page.show({ busy: true });
    expect(input.isConnected).toBe(false);
    expect(secret()).not.toBe(input);
    expect([secret().type, secret().value]).toEqual(["password", ""]);
    expect(everything()).not.toContain(SECRET);

    await page.show({ busy: false, error: "The provider refused this key." });
    expect([secret().value, secret().getAttribute("aria-invalid")]).toEqual(["", "true"]);
    expect(everything()).not.toContain(SECRET);
    expect(output.flatMap((spy) => spy.mock.calls).join(" ")).not.toContain(SECRET);
    // An empty answer is up to the gateway, as for every other text.
    page.button("Submit").click();
    expect(page.host.answered).toHaveBeenLastCalledWith("");
  });

  it("asks for the address at the end of a sign-in, and forgets it as well", async () => {
    page = await renderStep(
      { type: "text", message: "Paste the redirect", externalUrl: SIGN_IN },
      {
        pastes: true,
        presentation: "model-setup",
        brandId: "gemini",
        provider: "Example",
        cancelable: true,
        value: "",
      },
    );
    expect(page.find("h2")!.textContent).toBe("Example");
    expect(page.find("[data-provider-icon]")!.dataset["providerIcon"]).toBe("gemini");
    const link = page.find<HTMLAnchorElement>("a")!;
    expect([link.textContent.trim(), link.href, link.target]).toEqual([
      "Open sign-in page",
      SIGN_IN,
      "_blank",
    ]);
    expect(page.find("app-copy-text button")!.getAttribute("aria-label")).toBe("Copy link");
    expect(field().label).toBe("Address of the page your browser opened");
    const actions = page.find("openclaw-modal-actions")!;
    expect([...actions.querySelectorAll("button, cds-button")]).toEqual([
      page.get("#cancel"),
      page.button("Finish sign-in"),
    ]);
    expect(page.button("Finish sign-in").disabled).toBe(true);
    field().focus();
    press("Enter");
    expect(page.host.answered).not.toHaveBeenCalled();
    await type(field(), CALLBACK);
    expect(page.button("Finish sign-in").disabled).toBe(false);
    page.button("Finish sign-in").click();
    await page.settle();
    expect(page.host.answered.mock.calls).toEqual([[CALLBACK]]);
    expect(page.host.value()).toBe("");
    expect(everything()).not.toContain(CALLBACK);
  });
});
