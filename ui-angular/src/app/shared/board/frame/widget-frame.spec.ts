import { TestBed } from "@angular/core/testing";
import { createMcpAppConfirm } from "@ui/components/mcp-app-confirm.ts";
import type { BoardWidget } from "@ui/lib/board/types.ts";
import { createBoardWidget } from "@ui/lib/board/widget.test-support.ts";
import { BoardWidgetFrame, type BoardWidgetFrameView } from "./widget-frame";
import type { BoardWidgetFrameOwner } from "./widget-frame-owner";

async function mount(view: Partial<BoardWidgetFrameView>, widget: Partial<BoardWidget> = {}) {
  const fixture = TestBed.createComponent(BoardWidgetFrame);
  const owner = {
    bindFrame: vi.fn(),
    confirmation: createMcpAppConfirm(),
    frameConnected: () => () => {},
    postBoardHostState: vi.fn(),
    verifyAuthorization: vi.fn(),
  } as unknown as BoardWidgetFrameOwner;
  fixture.componentRef.setInput("owner", owner);
  fixture.componentRef.setInput("widget", createBoardWidget({ title: "Status", ...widget }));
  fixture.componentRef.setInput("view", { visible: true, ...view });
  await fixture.whenStable();
  const frame = () => fixture.nativeElement.querySelector("iframe") as HTMLIFrameElement;
  return { fixture, frame };
}

/** The code of a widget is not trusted. These attributes are what keeps it apart. */
it("gives a page of the gateway a frame without an origin", async () => {
  const { frame } = await mount({ src: "/__openclaw__/board/a/status/index.html" });
  expect(frame().getAttribute("sandbox")).toBe("allow-scripts");
  expect(frame().getAttribute("referrerpolicy")).toBe("no-referrer");
  expect(frame().getAttribute("allow")).toBe("fullscreen");
  expect(frame().getAttribute("src")).toBe("/__openclaw__/board/a/status/index.html");
});

it("keeps the origin only for the sandbox page, which has another one than the app", async () => {
  const sandboxSrc = "http://127.0.0.1:9/mcp-app-sandbox";
  const { fixture, frame } = await mount({ sandboxSrc });
  const first = frame();
  expect(first.getAttribute("sandbox")).toBe("allow-scripts allow-same-origin allow-forms");
  expect(first.getAttribute("referrerpolicy")).toBe("origin");
  expect(first.getAttribute("src")).toBe(sandboxSrc);

  // Nothing can be reached in it before its page is drawn, and it never loads a second time.
  const changed = vi.fn();
  const observer = new MutationObserver(changed);
  observer.observe(first, { attributeFilter: ["src"] });
  fixture.componentRef.setInput("view", { sandboxSrc, visible: false });
  await fixture.whenStable();
  expect(frame()).toBe(first);
  expect(first.inert).toBe(true);
  expect(first.style.opacity).toBe("0");
  expect(changed).not.toHaveBeenCalled();
  observer.disconnect();
});
