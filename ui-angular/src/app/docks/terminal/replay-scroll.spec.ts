import type { TerminalSessionTab } from "./renderer";
import { createReplayScroll } from "./replay-scroll";
import { asController, createEmulator } from "./testing/mount-panel";

function tabFixture(status: TerminalSessionTab["status"]) {
  const emulator = createEmulator();
  const tab: TerminalSessionTab = {
    id: "tab-1",
    sequence: 1,
    shellName: "zsh",
    agentId: "main",
    cwd: "/work",
    status,
    gatewaySessionId: "session-1",
    controller: asController(emulator),
    shell: "/bin/zsh",
    host: document.createElement("div"),
  };
  return { tab, scrollLines: emulator.terminal.scrollLines };
}

function touch(target: EventTarget, ...points: [x: number, y: number][]): TouchEvent {
  const touches = points.map(([clientX, clientY]) => ({ clientX, clientY }));
  return Object.defineProperties(new Event("touch"), {
    target: { value: target },
    touches: { value: Object.assign(touches, { item: (index: number) => touches[index] ?? null }) },
  }) as TouchEvent;
}

it("scrolls whole lines of the output, and keeps the rest of the way", () => {
  const { tab, scrollLines } = tabFixture("exited");
  const scroll = createReplayScroll(() => tab);
  scroll.start(touch(tab.host, [0, 100]));
  scroll.move(touch(tab.host, [0, 95]));
  expect(scrollLines).not.toHaveBeenCalled();
  scroll.move(touch(tab.host, [0, 85]));
  scroll.move(touch(tab.host, [0, 79]));
  scroll.move(touch(tab.host, [0, 105]));
  expect(scrollLines.mock.calls).toEqual([[1], [1], [-2]]);
});

it("leaves a sideways gesture alone", () => {
  const { tab, scrollLines } = tabFixture("exited");
  const scroll = createReplayScroll(() => tab);
  scroll.start(touch(tab.host, [0, 100]));
  scroll.move(touch(tab.host, [40, 80]));
  expect(scrollLines).not.toHaveBeenCalled();
});

it("ends with a second finger, the end of the touch, or another tab", () => {
  const { tab, scrollLines } = tabFixture("exited");
  let active = tab;
  const scroll = createReplayScroll(() => active);
  scroll.start(touch(tab.host, [0, 100]));
  scroll.move(touch(tab.host, [0, 50], [9, 50]));
  scroll.move(touch(tab.host, [0, 40]));
  scroll.start(touch(tab.host, [0, 100]));
  scroll.finish();
  scroll.move(touch(tab.host, [0, 50]));
  scroll.start(touch(tab.host, [0, 100]));
  active = { ...tab, id: "tab-2" };
  scroll.move(touch(tab.host, [0, 50]));
  expect(scrollLines).not.toHaveBeenCalled();
});

it("does nothing for a running shell, or outside the output", () => {
  const live = tabFixture("live");
  const running = createReplayScroll(() => live.tab);
  running.start(touch(live.tab.host, [0, 100]));
  running.move(touch(live.tab.host, [0, 50]));
  expect(live.scrollLines).not.toHaveBeenCalled();
  const ended = tabFixture("exited");
  const outside = createReplayScroll(() => ended.tab);
  outside.start(touch(document.body, [0, 100]));
  outside.move(touch(document.body, [0, 50]));
  expect(ended.scrollLines).not.toHaveBeenCalled();
});
