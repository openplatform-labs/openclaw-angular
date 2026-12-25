import { Component, signal } from "@angular/core";
import { DeferBlockBehavior, TestBed } from "@angular/core/testing";
import { expect, it, vi } from "vitest";
import { clickOn, focused, renderPage } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { AgentEmojiPicker } from "./agent-emoji-picker";

prepareJsdomForPopovers();

@Component({
  imports: [AgentEmojiPicker],
  template: `
    <openclaw-agent-emoji-picker
      [value]="value()"
      [disabled]="disabled()"
      (picked)="picked($event)"
    />
  `,
})
class Host {
  readonly value = signal<string | null>("🚀");
  readonly disabled = signal(false);
  readonly picked = vi.fn<(emoji: string) => void>();
}

it("offers the emoji that suit an agent", async () => {
  TestBed.configureTestingModule({ deferBlockBehavior: DeferBlockBehavior.Playthrough });
  const page = await renderPage(Host);
  const trigger = page.get("openclaw-agent-emoji-picker button") as HTMLButtonElement;
  expect(trigger.getAttribute("aria-label")).toBe("Choose emoji");
  trigger.focus();
  clickOn(trigger);
  await page.settle();
  await vi.waitFor(() => expect(focused()?.tagName).toBe("INPUT"));
  expect(page.get('[aria-pressed="true"]').textContent.trim()).toBe("🚀");
  const lobster = [...document.querySelectorAll<HTMLElement>("[aria-pressed]")].find((emoji) =>
    emoji.textContent.includes("🦞"),
  )!;
  lobster.click();
  await page.settle();
  expect(page.host.picked).toHaveBeenCalledExactlyOnceWith("🦞");
  page.host.disabled.set(true);
  await page.settle();
  expect(trigger.disabled).toBe(true);
  page.fixture.destroy();
});
