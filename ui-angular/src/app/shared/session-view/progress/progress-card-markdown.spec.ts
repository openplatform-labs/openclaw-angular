import { TestBed } from "@angular/core/testing";
import { ProgressCardMarkdown } from "./progress-card-markdown";

/** Port of ui/src/components/session-progress-card-view.test.tsx. */
it("omits progress bars and their emptied paragraphs on request", () => {
  const fixture = TestBed.createComponent(ProgressCardMarkdown);
  fixture.componentRef.setInput(
    "markdown",
    'Building.\n\n<progress value="3" max="7"></progress>\n\nWaiting.',
  );
  fixture.componentRef.setInput("omitProgress", true);
  document.body.append(fixture.nativeElement as HTMLElement);
  fixture.autoDetectChanges();
  TestBed.tick();
  const markdown: HTMLElement = fixture.nativeElement;
  expect(markdown.classList).toContain("session-progress-card__markdown");
  expect(markdown.querySelector("progress")).toBeNull();
  expect(markdown.textContent).toContain("Building.");
  expect(markdown.textContent).toContain("Waiting.");
  expect(markdown.querySelectorAll("p")).toHaveLength(2);
});
