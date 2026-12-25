import type { ShellView } from "@ui/app/app-shell-view-state.ts";
import type { GatewayStatusProps } from "@ui/components/gateway-status.ts";
import { FramePresentation } from "./frame-presentation";

class Presentation extends FramePresentation {
  readonly drawn: string[] = [];
  protected override afterCommit(): void {
    this.drawn.push("shell");
  }
  protected override afterNavigationCommit(): void {
    this.drawn.push("navigation");
  }
  resume = () => this.resumePresentation();
  suspend = () => this.suspendPresentation();
  /** The owners do not look at the view that was drawn. */
  draw = () => this.commitRendered({} as ShellView);
  connection(kind: GatewayStatusProps["kind"]): [recovery: boolean, flag: boolean] {
    this.syncConnectionFeedback(kind);
    return [this.connectionRecovery, this.connectionFlagVisible];
  }
}

it("completes an update when it is drawn, and tells a drawer from the whole shell", async () => {
  const presentation = new Presentation();
  presentation.invalidate();
  presentation.draw();
  expect(presentation.drawn).toEqual([]);

  presentation.resume();
  const settled = vi.fn();
  void presentation.updateComplete.then(settled);
  await Promise.resolve();
  expect(settled).not.toHaveBeenCalled();
  presentation.draw();
  await presentation.updateComplete;
  expect(settled).toHaveBeenCalledExactlyOnceWith(true);

  presentation.navDrawerOpen = true;
  presentation.draw();
  presentation.navDrawerOpen = false;
  presentation.activeSessionKey = "agent:main:main";
  presentation.draw();
  presentation.draw();
  expect(presentation.drawn).toEqual(["shell", "navigation", "shell"]);

  presentation.invalidate();
  const left = presentation.updateComplete;
  presentation.suspend();
  await expect(left).resolves.toBe(false);
});

it("shows a change of the connection for a while", () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const presentation = new Presentation();
  presentation.resume();
  const shown = () => [presentation.connectionRecovery, presentation.connectionFlagVisible];
  expect(presentation.connection("connected")).toEqual([false, false]);
  expect(presentation.connection("reconnecting")).toEqual([false, true]);
  vi.advanceTimersByTime(4_000);
  expect(shown()).toEqual([false, false]);
  expect(presentation.connection("connected")).toEqual([true, true]);
  const revision = presentation.shellRevision();
  vi.advanceTimersByTime(2_000);
  expect(shown()).toEqual([false, true]);
  expect(presentation.shellRevision()).toBe(revision + 1);
  vi.advanceTimersByTime(2_000);
  expect(shown()).toEqual([false, false]);
});
