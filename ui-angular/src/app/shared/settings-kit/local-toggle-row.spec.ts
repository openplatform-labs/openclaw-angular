import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { SettingsService } from "../../core/settings/settings.service";
import { LocalToggleRow } from "./local-toggle-row";

prepareJsdomForCarbon();

@Component({
  imports: [LocalToggleRow],
  template: `
    <app-local-toggle-row
      preference="chatShowTaskProgress"
      label="Progress"
      description="Above the composer"
      (act)="acts.push($event)"
    />
    <app-local-toggle-row preference="lobsterPetSounds" label="Sounds" />
  `,
})
class Host {
  readonly acts: boolean[] = [];
}

async function setup() {
  const settings = signal<Record<string, boolean>>({});
  const patch = vi.fn((change: Record<string, boolean>) =>
    settings.update((current) => ({ ...current, ...change })),
  );
  TestBed.configureTestingModule({
    providers: [{ provide: SettingsService, useValue: { settings, patch } }],
  });
  const fixture = TestBed.createComponent(Host);
  document.body.append(fixture.nativeElement);
  onTestFinished(() => fixture.destroy());
  await fixture.whenStable();
  const row = (name: string) => document.getElementById(`local.${name}`)!;
  const on = (name: string) => row(name).querySelector("cds-toggle")!.toggled;
  return { fixture, settings, patch, row, on };
}

it("shows the stored preference or its default, and stores a change", async () => {
  const { fixture, settings, patch, row, on } = await setup();
  expect([on("chatShowTaskProgress"), on("lobsterPetSounds")]).toEqual([true, false]);
  row("chatShowTaskProgress").click();
  await fixture.whenStable();
  expect(patch).toHaveBeenCalledExactlyOnceWith({ chatShowTaskProgress: false });
  expect(fixture.componentInstance.acts).toEqual([false]);
  expect(on("chatShowTaskProgress")).toBe(false);
  settings.set({ lobsterPetSounds: true });
  await fixture.whenStable();
  expect([on("chatShowTaskProgress"), on("lobsterPetSounds")]).toEqual([true, true]);
});

it("focuses the switch when the menu of the task progress leads here", async () => {
  const { row } = await setup();
  const target = row("chatShowTaskProgress");
  target.tabIndex = -1;
  const focus = vi.spyOn(target.querySelector("cds-toggle")!, "focus");
  target.focus();
  expect(focus).not.toHaveBeenCalled();
  target.blur();
  const before = location.href;
  onTestFinished(() => history.replaceState(null, "", before));
  history.replaceState(null, "", "?from=task-progress#local.chatShowTaskProgress");
  target.focus();
  expect(focus).toHaveBeenCalledOnce();
});
