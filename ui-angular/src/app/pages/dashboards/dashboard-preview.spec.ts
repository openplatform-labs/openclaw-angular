import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import { BOARD_DOCUMENT_LOADER, DashboardPreview } from "./dashboard-preview";
import { settled, stubIntersections } from "./testing/gallery-fixture";

@Component({
  imports: [DashboardPreview],
  template: `@if (shown()) {
    <openclaw-dashboard-preview sessionKey="agent:main:one" />
  }`,
})
class Host {
  readonly shown = signal(true);
}

beforeEach(() => i18n.setLocale("en"));

function mount(message: string) {
  const load = vi.fn(() => Promise.reject(new Error(message)));
  TestBed.configureTestingModule({
    providers: [{ provide: BOARD_DOCUMENT_LOADER, useValue: load }],
  });
  const view = stubIntersections();
  const fixture = TestBed.createComponent(Host);
  const host: HTMLElement = fixture.nativeElement;
  document.body.append(host);
  onTestFinished(() => host.remove());
  TestBed.tick();
  return { ...view, host, load, shown: fixture.componentInstance.shown };
}

it("draws near the visible part of the page only, also after it was away", async () => {
  const { host, load, report, shown, watched } = mount("Preview unavailable");
  expect(load).not.toHaveBeenCalled();
  for (let round = 0; round < 2; round += 1) {
    shown.set(true);
    TestBed.tick();
    expect(watched()).toBe(1);
    expect(host.textContent).not.toContain("Preview unavailable");
    report(true);
    await settled(() => expect(host.textContent).toContain("Preview unavailable"));
    report(false);
    expect(host.textContent).not.toContain("Preview unavailable");
    shown.set(false);
    TestBed.tick();
    expect(watched()).toBe(0);
  }
});

it("shows reload guidance rather than an asset URL when the preview module fails", async () => {
  const { host, report } = mount(
    "Failed to fetch dynamically imported module: https://example.test/assets/board-document-abcdef.js",
  );
  report(true);
  await settled(() =>
    expect(host.querySelector(".dashboard-preview__error")?.textContent).toBe(
      "Some interface files could not be downloaded. Check your connection, then reload.",
    ),
  );
});
