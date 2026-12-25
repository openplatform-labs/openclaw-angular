import { ChangeDetectionStrategy, Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { injectBoardApplication } from "./application";

@Component({
  selector: "app-test-cell",
  template: "{{ application.gateway()?.phase }}{{ application.plugins()?.revision }}",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Cell {
  protected readonly application = injectBoardApplication();
}

function createOwner(values: object) {
  const listeners = new Set<() => void>();
  const subscribe = vi.fn((listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  });
  return {
    listeners,
    owner: { ...values, subscribe },
    publish: () => listeners.forEach((listener) => listener()),
    subscribe,
  };
}

it("follows the owners once for all cells, also when they change in place", async () => {
  const snapshot = { phase: "connecting" };
  const gateway = createOwner({ snapshot, connectionRevision: 1 });
  const plugins = createOwner({ revision: "" });
  TestBed.configureTestingModule({
    providers: [
      {
        provide: APPLICATION_CONTEXT,
        useValue: {
          gateway: gateway.owner,
          plugins: plugins.owner,
        } as unknown as ApplicationContext,
      },
    ],
  });
  const cells = Array.from({ length: 3 }, () => TestBed.createComponent(Cell));
  const texts = async () => {
    await Promise.all(cells.map((cell) => cell.whenStable()));
    return cells.map((cell) => cell.nativeElement.textContent);
  };
  expect(await texts()).toEqual(["connecting", "connecting", "connecting"]);
  expect(gateway.subscribe).toHaveBeenCalledOnce();
  expect(plugins.subscribe).toHaveBeenCalledOnce();

  snapshot.phase = "connected";
  gateway.publish();
  Object.assign(plugins.owner, { revision: "!" });
  plugins.publish();
  expect(await texts()).toEqual(["connected!", "connected!", "connected!"]);

  cells.pop()!.destroy();
  expect(gateway.listeners.size).toBe(1);
  cells.forEach((cell) => cell.destroy());
  expect([gateway.listeners.size, plugins.listeners.size]).toEqual([0, 0]);
});
