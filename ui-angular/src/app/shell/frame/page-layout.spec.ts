import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  signal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ShellLayoutOwner, type ShellLayoutTraits } from "@ui/app/shell-layout-owner.ts";
import { registerFooterControl, reportShellLayout } from "./page-layout";

@Component({
  selector: "test-page",
  template: "",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPage {
  readonly traits = input.required<ShellLayoutTraits>();
  constructor() {
    reportShellLayout(this.traits);
  }
}

@Component({
  selector: "test-composer",
  template: "",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestComposer {
  constructor() {
    registerFooterControl();
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    host.checkVisibility = () => true;
    host.getBoundingClientRect = () => new DOMRect(60, 760, 600, 80);
  }
}

@Component({
  imports: [TestComposer, TestPage],
  template: `
    @for (page of pages(); track page.id) {
      <test-page [traits]="page.traits" />
    }
    @if (composer()) {
      <test-composer />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestContent {
  readonly pages = signal<readonly { id: string; traits: ShellLayoutTraits }[]>([]);
  readonly composer = signal(false);
}

async function setup(inShell = true) {
  const fixture = TestBed.createComponent(TestContent);
  const main = document.createElement("main");
  main.className = "content";
  document.body.append(main);
  main.append(fixture.nativeElement);
  onTestFinished(() => main.remove());
  const owner = new ShellLayoutOwner();
  if (inShell) {
    owner.contentRef(main);
  }
  await fixture.whenStable();
  return { fixture, main, owner, content: fixture.componentInstance };
}

const first = { id: "first", traits: { settingsPage: true, settingsWide: true } };
const second = { id: "second", traits: { settingsPage: true } };

it("gives the shell the layout of the pages in it, and takes it back with each of them", async () => {
  const { content, fixture, main } = await setup();
  content.pages.set([first, second]);
  await fixture.whenStable();
  expect([...main.classList]).toEqual([
    "content",
    "content--settings-page",
    "content--settings-wide",
  ]);
  content.pages.set([{ ...first, traits: { hubHeader: true } }, second]);
  await fixture.whenStable();
  expect([...main.classList].toSorted()).toEqual([
    "content",
    "content--hub-header",
    "content--settings-page",
  ]);
  content.pages.set([second]);
  await fixture.whenStable();
  expect([...main.classList]).toEqual(["content", "content--settings-page"]);
  fixture.destroy();
  expect(main.className).toBe("content");
});

it("does nothing outside a shell", async () => {
  const { content, fixture, main } = await setup(false);
  content.pages.set([first]);
  content.composer.set(true);
  await fixture.whenStable();
  expect(main.className).toBe("content");
  fixture.destroy();
});

it("keeps floating cards off the composer while it exists", async () => {
  const { content, fixture, owner } = await setup();
  const bounds = { left: 44, right: 284, top: 756, bottom: 800 };
  expect(owner.footerControlsOverlap(bounds)).toBe(false);
  content.composer.set(true);
  await fixture.whenStable();
  expect(owner.footerControlsOverlap(bounds)).toBe(true);
  expect(owner.footerControlsOverlap({ ...bounds, top: 0, bottom: 100 })).toBe(false);
  content.composer.set(false);
  await fixture.whenStable();
  expect(owner.footerControlsOverlap(bounds)).toBe(false);
});
