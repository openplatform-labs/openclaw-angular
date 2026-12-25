import { TestBed } from "@angular/core/testing";
import type { BoardWidget } from "@ui/lib/board/types.ts";
import { createBoardWidget } from "@ui/lib/board/widget.test-support.ts";
import { prepareJsdomForPopovers } from "../../floating/testing/popover-dom";
import { BoardGrantedBadge, BoardPendingCapabilities } from "./widget-capabilities";

prepareJsdomForPopovers();

const declared = { netOrigins: ["https://api.example.com"], tools: ["health"] };

async function mountQuestion(widget: Partial<BoardWidget>, disabled = false) {
  const fixture = TestBed.createComponent(BoardPendingCapabilities);
  fixture.componentRef.setInput(
    "widget",
    createBoardWidget({ grantState: "pending", ...widget }),
  );
  fixture.componentRef.setInput("disabled", disabled);
  const answers: string[] = [];
  fixture.componentInstance.grant.subscribe((answer) => answers.push(answer));
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement;
  const [allow, reject] = host.querySelectorAll("button");
  return { allow: allow!, answers, host, reject: reject! };
}

it("names what a widget asks for before it can be allowed", async () => {
  const { allow, answers, host, reject } = await mountQuestion({ declared });
  expect(host.textContent).toContain("https://api.example.com");
  expect(host.textContent).toContain("health");
  allow.click();
  reject.click();
  expect(answers).toEqual(["granted", "rejected"]);
});

it("shows the text of the widget as text", async () => {
  const { host } = await mountQuestion({ declaredSummary: ["<img src=x onerror=alert(1)>"] });
  expect(host.querySelector("img")).toBeNull();
  expect(host.textContent).toContain("<img src=x onerror=alert(1)>");
});

it("takes no answer from somebody who may not give it", async () => {
  const { allow, answers, reject } = await mountQuestion({ declared }, true);
  expect([allow.disabled, reject.disabled]).toEqual([true, true]);
  allow.click();
  reject.click();
  expect(answers).toEqual([]);
});

it("lists what a widget was allowed to do in the tooltip of its button", async () => {
  const fixture = TestBed.createComponent(BoardGrantedBadge);
  const show = async (grantState: BoardWidget["grantState"]) => {
    fixture.componentRef.setInput("widget", createBoardWidget({ declared, grantState }));
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelector("button");
  };
  expect(await show("pending")).toBeNull();
  expect(await show("rejected")).toBeNull();
  const badge = await show("granted");
  expect(badge?.textContent?.trim()).toBe("Granted");
  const description = badge?.getAttribute("aria-description");
  expect(description).toContain("Network: https://api.example.com");
  expect(description).toContain("Tool: health");
});
