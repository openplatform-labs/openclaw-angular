import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import { registerProcessesEnglish } from "@ui/i18n/locales/en-processes.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createSessionPanel, SessionPanelGroups, type SessionPanelInputs } from "./session-panel";

registerEnglishCatalog(registerProcessesEnglish);

class PanelData {
  rows: string[] = [];
  readonly sync = vi.fn<(input: SessionPanelInputs) => void>();
  readonly refresh = vi.fn(async () => {});
  readonly dispose = vi.fn();

  constructor(
    readonly context: ApplicationContext,
    private readonly changed: () => void,
  ) {}

  publish(...rows: string[]): void {
    this.rows = rows;
    this.changed();
  }
}

it("gives the data its session, reports its changes and ends it with the panel", () => {
  // SAFETY: the data of this test only passes it on.
  const context = {} as ApplicationContext;
  const injector = createPageInjector([{ provide: APPLICATION_CONTEXT, useValue: context }]);
  const inputs = signal({ sessionKey: "a", agentId: "main", presented: true });
  const selections: boolean[] = [];
  const panel = createSessionPanel(inputs, PanelData, (changed) => selections.push(changed), {
    injector,
  });
  TestBed.tick();
  const data = panel();
  expect(data.context).toBe(context);
  expect(data.sync).toHaveBeenLastCalledWith(inputs());
  inputs.update((value) => ({ ...value, presented: false }));
  TestBed.tick();
  inputs.update((value) => ({ ...value, sessionKey: "b" }));
  TestBed.tick();
  expect(data.sync).toHaveBeenCalledTimes(3);
  expect(selections).toEqual([true, false, true]);

  const seen: string[][] = [];
  @Component({ template: "{{ read() }}" })
  class Reader {
    protected read(): string {
      seen.push(panel().rows);
      return panel().rows.join();
    }
  }
  const fixture = TestBed.createComponent(Reader);
  TestBed.tick();
  data.publish("one", "two");
  TestBed.tick();
  expect(fixture.nativeElement.textContent).toBe("one,two");
  expect(seen.at(-1)).toEqual(["one", "two"]);

  injector.destroy();
  expect(data.dispose).toHaveBeenCalledOnce();
  data.publish("late");
  TestBed.tick();
  expect(fixture.nativeElement.textContent).toBe("one,two");
});

@Component({
  imports: [SessionPanelGroups],
  template: `
    <app-session-panel-groups
      kind="processes"
      finishedId="done"
      [running]="running()"
      [finished]="['build', 'lint']"
      [keyFor]="key"
      [row]="row"
      [finishedOpen]="open()"
      (toggleFinished)="open.set(!open())"
    />
    <ng-template #row let-name
      ><div role="listitem">{{ name }}</div></ng-template
    >
  `,
})
class Groups {
  readonly running = signal<readonly string[]>([]);
  readonly open = signal(false);
  readonly key = (name: string) => name;
}

it("keeps the rows of the running work, and shows the finished work on request", () => {
  const fixture = TestBed.createComponent(Groups);
  document.body.append(fixture.nativeElement);
  onTestFinished(() => fixture.nativeElement.remove());
  TestBed.tick();
  const element: HTMLElement = fixture.nativeElement;
  const rows = () => [...element.querySelectorAll<HTMLElement>("[role=listitem]")];
  expect(element.querySelector(".chat-processes__empty")).not.toBeNull();
  const toggle = element.querySelector<HTMLButtonElement>(".chat-processes__finished-toggle")!;
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(toggle.textContent).toContain("2");
  expect(document.getElementById("done")?.hidden).toBe(true);
  toggle.click();
  TestBed.tick();
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(rows().map((row) => row.textContent)).toEqual(["build", "lint"]);
  toggle.click();
  fixture.componentInstance.running.set(["dev", "test"]);
  TestBed.tick();
  const [dev, test] = rows();
  fixture.componentInstance.running.set(["test", "dev"]);
  TestBed.tick();
  expect(rows()).toEqual([test, dev]);
  expect(element.querySelector(".chat-processes__empty")).toBeNull();
});
