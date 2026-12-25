import {
  ApplicationRef,
  Component,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ShellFrame } from "../../../shell/frame/shell-frame";
import { mountFrame } from "../../../shell/frame/testing/frame-fixture";
import "../testing/page.setup";
import { ShellLinkPreviews } from "./shell-link-previews";

@Component({
  selector: "app-test-shell",
  imports: [ShellLinkPreviews],
  template: `
    <openclaw-link-reader-hovercard-provider appShellLinks
      ><main></main
    ></openclaw-link-reader-hovercard-provider>
  `,
})
class TestShell {}

it("lets an open card find its link again when the page gets another size", async () => {
  const { frame } = await mountFrame("/usage");
  const observed = new Map<Element, () => void>();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly deliver: (entries: { target: Element }[]) => void) {}
      observe(target: Element) {
        observed.set(target, () => this.deliver([{ target }]));
      }
      unobserve(target: Element) {
        observed.delete(target);
      }
      disconnect() {}
    },
  );
  onTestFinished(() => void vi.unstubAllGlobals());
  const environmentInjector = createEnvironmentInjector(
    [{ provide: ShellFrame, useValue: frame }],
    TestBed.inject(EnvironmentInjector),
  );
  const shell = createComponent(TestShell, { environmentInjector });
  const host: HTMLElement = shell.location.nativeElement;
  document.body.append(host);
  onTestFinished(() => host.remove());
  TestBed.inject(ApplicationRef).attachView(shell.hostView);
  TestBed.tick();
  const main = host.querySelector("main")!;
  const resize = observed.get(main);
  expect(resize).toBeDefined();
  const scrolled = vi.fn();
  window.addEventListener("scroll", scrolled);
  onTestFinished(() => window.removeEventListener("scroll", scrolled));
  resize?.();
  expect(scrolled).not.toHaveBeenCalled();
  const card = document.body.appendChild(document.createElement("div"));
  card.className = "link-reader-hovercard";
  onTestFinished(() => card.remove());
  resize?.();
  expect(scrolled).toHaveBeenCalledOnce();
  shell.destroy();
  environmentInjector.destroy();
  expect(observed.has(main)).toBe(false);
});
