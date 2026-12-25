import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  completePanelRefresh,
  createPanelRefreshStatus,
  failPanelRefresh,
} from "@ui/components/panel-refresh-status-state.ts";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { PanelRefreshStatus } from "./refresh-status";

prepareJsdomForCarbon();

@Component({
  imports: [PanelRefreshStatus],
  template: `<app-panel-refresh-status [status]="status()" [errorMessage]="message()" />`,
})
class Host {
  readonly status = signal(createPanelRefreshStatus());
  readonly message = signal<string | undefined>(undefined);
}

it("shows a failed refresh and old data, but nothing while the gateway is away", async () => {
  const fixture = TestBed.createComponent(Host);
  fixture.autoDetectChanges();
  const host = fixture.componentInstance;
  const root = fixture.nativeElement as HTMLElement;
  const shown = async (status = host.status(), message?: string) => {
    host.status.set(status);
    host.message.set(message);
    await fixture.whenStable();
    const alert = root.querySelector("app-inline-alert");
    return alert && [alert.getAttribute("role"), alert.textContent.replace(/\s+/gu, " ").trim()];
  };
  expect(await shown()).toBeNull();
  const loaded = completePanelRefresh();
  expect(await shown(loaded)).toBeNull();

  const failed = failPanelRefresh(loaded, new Error("Catalog service failed"), null);
  expect(await shown({ ...failed, awaitingGateway: true }, "Could not load")).toBeNull();
  const answer = await shown({ ...failed, awaitingGateway: false });
  expect(answer![0]).toBe("alert");
  expect(answer![1]).toContain("Catalog service failed");
  expect(answer![1]).toContain("Showing last known data");
  expect(root.querySelector("button")).toBeNull();

  expect((await shown({ ...failed, awaitingGateway: false }, "Could not load"))![1]).toContain(
    "Could not load",
  );
  const stale = await shown({ ...loaded, stale: true });
  expect(stale).toEqual(["status", "Showing last known data."]);
});
