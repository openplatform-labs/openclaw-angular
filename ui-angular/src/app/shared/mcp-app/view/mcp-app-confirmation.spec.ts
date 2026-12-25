import { TestBed } from "@angular/core/testing";
import { createMcpAppConfirm } from "@ui/components/mcp-app-confirm.ts";
import { beforeEach, expect, it } from "vitest";
import { McpAppConfirmation } from "./mcp-app-confirmation";

type Question = Parameters<ReturnType<typeof createMcpAppConfirm>["request"]>[0];

async function setup() {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const confirmation = createMcpAppConfirm();
  const fixture = TestBed.createComponent(McpAppConfirmation);
  document.body.append(fixture.nativeElement);
  fixture.componentRef.setInput("confirmation", confirmation);
  await fixture.whenStable();
  const page = fixture.nativeElement as HTMLElement;
  return {
    frame,
    confirmation,
    fixture,
    dialog: () => page.querySelector<HTMLElement>('[role="alertdialog"]'),
    button: (text: string) =>
      [...page.querySelectorAll("button")].find((item) => item.textContent?.includes(text))!,
    ask: async (question: Omit<Question, "frame" | "isCurrent">) => {
      const answer = confirmation.request({ ...question, frame, isCurrent: () => true });
      await fixture.whenStable();
      return { answer };
    },
  };
}

beforeEach(() => document.body.replaceChildren());

it("focuses each question once and gives the focus back after the answer", async () => {
  const { frame, confirmation, fixture, dialog, button, ask } = await setup();
  for (const key of ["Enter", "Escape"]) {
    frame.focus();
    const question = { title: "Parts library", text: "parts.txt", kind: "file" } as const;
    const { answer } = await ask(question);
    await expect((await ask(question)).answer).resolves.toBe(false);
    expect(document.activeElement).toBe(dialog());
    expect(dialog()!.getAttribute("aria-label")).toBe("Parts library: Open this file?");
    button("Cancel").focus();
    confirmation.update();
    await fixture.whenStable();
    expect(document.activeElement).toBe(button("Cancel"));
    dialog()!.focus();
    dialog()!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(frame);
    await expect(answer).resolves.toBe(key === "Enter");
    await fixture.whenStable();
    expect(dialog()).toBeNull();
  }
});

it("answers with the focused button when Enter is pressed on it", async () => {
  const { dialog, button, ask } = await setup();
  const { answer } = await ask({ title: "Parts", text: "parts.txt", kind: "file" });
  button("Cancel").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  expect(dialog()).not.toBeNull();
  button("Cancel").click();
  await expect(answer).resolves.toBe(false);
});

it("shows the full text without cutting it", async () => {
  const { confirmation, dialog, ask } = await setup();
  const text = `${"x".repeat(500)}TAIL_VISIBLE_AFTER_200`;
  const { answer } = await ask({ title: "Long note", text, kind: "file" });
  expect(dialog()!.textContent).toContain("TAIL_VISIBLE_AFTER_200");
  confirmation.finish(true);
  await expect(answer).resolves.toBe(true);
});

it("makes invisible characters visible", async () => {
  const { dialog, ask } = await setup();
  await ask({ title: "Trick", text: "invoice\u202Efdp.exe", kind: "file" });
  expect(dialog()!.textContent).toContain("invoice\\u202Efdp.exe");
});

it("lets the person read the last page and go back to the first before the answer", async () => {
  const { frame, fixture, dialog, button, ask } = await setup();
  const { answer } = await ask({
    title: "Huge payload",
    text: JSON.stringify([`START${"y".repeat(25_000)}END`]),
    kind: "message",
    messageSummary: { excerpt: "START…", count: 2, bytes: 1_258_291 },
  });
  const preview = () => dialog()!.querySelector(".mcp-app-confirm__preview");
  expect(preview()).toBeNull();
  const review = button("Review full content");
  expect(review.textContent).toContain("2 attachments · 1.2 MB");
  review.click();
  await fixture.whenStable();
  expect(review.getAttribute("aria-expanded")).toBe("true");
  expect(dialog()!.textContent).toContain("Page 1 of 2");
  expect(dialog()!.textContent).not.toContain("END");
  button("Next page").click();
  await fixture.whenStable();
  expect(document.activeElement).toBe(preview());
  expect(preview()!.textContent).toContain("END");
  expect(button("Next page").disabled).toBe(true);
  button("Previous page").click();
  await fixture.whenStable();
  expect(document.activeElement).toBe(preview());
  expect(preview()!.textContent).toContain("START");
  preview()!.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
  await expect(answer).resolves.toBe(false);
  expect(document.activeElement).toBe(frame);
});
