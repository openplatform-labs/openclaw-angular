import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  signal,
  type Type,
} from "@angular/core";
import { i18n } from "@ui/i18n/index.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import type { FirstRunState } from "../state/model-providers-page-state";
import { eventually, openBody, settle, withView } from "../testing/open-body";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeAll(installDialogPolyfill);
beforeEach(async () => {
  sessionStorage.clear();
  await i18n.setLocale("en");
});

/** Takes the place of the setup screen, with its inputs and outputs. */
@Component({
  selector: "app-setup-stand-in",
  template: `<button data-setup (click)="closed.emit()">{{ agentLabel() }}</button>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SetupStandIn {
  readonly firstRun = input(false);
  readonly discoveryOpen = input(false);
  readonly agentLabel = input("");
  readonly credentialChoices = input<readonly string[]>([]);
  readonly resultsBelow = input(false);
  readonly closed = output();
  readonly firstRunState = output<FirstRunState>();
}

const agent = (agentLabel: string) => (view: Parameters<ReturnType<typeof withView>>[0]) => ({
  ...view,
  discovery: { ...view.discovery, agentLabel },
});

it("can be cancelled while it loads, and opens for the agent that is chosen then", async () => {
  const code = createDeferred<Type<unknown>>();
  const page = await openBody({
    setupPanel: lazyComponent(() => code.promise),
    adjust: agent("First agent"),
  });
  const discover = () => page.get("[data-models-login-discover]");
  const setup = () => page.query("[data-setup]");
  // A browser takes the focus from a button that is off, jsdom does not.
  const open = () => {
    discover().focus();
    discover().click();
    discover().blur();
  };
  open();
  await eventually(() => expect(page.query("app-discovery-dialog [role=status]")).not.toBeNull());
  page.get("app-discovery-dialog dialog").dispatchEvent(new Event("cancel", { cancelable: true }));
  await eventually(() => expect(page.page.discovery.busy).toBe(false));
  await eventually(() => expect(document.activeElement).toBe(discover()));
  page.adjust(agent("Second agent"));
  open();
  code.resolve(SetupStandIn);
  await eventually(() => expect(setup()?.textContent).toBe("Second agent"));
  // It has loaded, so this does not close it any more.
  page.page.discovery.cancelLoading();
  page.adjust(agent("Renamed agent"));
  await settle();
  expect(setup()?.textContent).toBe("Renamed agent");
  const readAt = page.page.view().updatedAt!;
  setup()!.click();
  await eventually(() => expect(setup()).toBeNull());
  await eventually(() => expect(page.page.view().updatedAt).toBeGreaterThan(readAt));
  expect(document.activeElement).toBe(discover());
});

it("closes and can be opened again after its code did not load", async () => {
  const load = vi
    .fn<() => Promise<Type<unknown>>>()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue(SetupStandIn);
  const page = await openBody({ setupPanel: lazyComponent(load) });
  page.get("[data-models-login-discover]").click();
  await eventually(() => expect(load).toHaveBeenCalledOnce());
  await eventually(() => expect(page.page.discovery.busy).toBe(false));
  page.get("[data-models-login-discover]").click();
  await eventually(() => expect(page.query("[data-setup]")).not.toBeNull());
});

it("shows the setup above the providers in the first run, and can load it again", async () => {
  const load = vi
    .fn<() => Promise<Type<unknown>>>()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue(SetupStandIn);
  const instances = signal<SetupStandIn[]>([]);
  @Component({
    selector: "app-counted-setup",
    template: `<p data-setup>{{ firstRun() }} {{ discoveryOpen() }}</p>`,
    changeDetection: ChangeDetectionStrategy.OnPush,
  })
  class CountedSetup extends SetupStandIn {
    constructor() {
      super();
      instances.update((all) => [...all, this]);
    }
  }
  load.mockResolvedValue(CountedSetup);
  const page = await openBody({
    firstRun: true,
    search: "?firstRun=1",
    setupPanel: lazyComponent(load),
  });
  await eventually(() => expect(page.query("app-lazy-view-error")).not.toBeNull());
  page.get("app-lazy-view-error cds-button, app-lazy-view-error button").click();
  await eventually(() => expect(page.query("[data-setup]")).not.toBeNull());
  expect(page.query("app-lazy-view-error")).toBeNull();
  const [setup] = instances();
  expect(page.get("[data-setup]").textContent).toBe("true false");
  setup!.firstRunState.emit({ unresolved: false, detected: true });
  await settle();
  expect(page.page.setup.state()).toEqual({ unresolved: false, detected: true });
  page.get("[data-models-login-discover]").click();
  await settle();
  expect(page.get("[data-setup]").textContent).toBe("true true");
  setup!.closed.emit();
  await settle();
  expect(page.get("[data-setup]").textContent).toBe("true false");
  expect(instances()).toHaveLength(1);
});
