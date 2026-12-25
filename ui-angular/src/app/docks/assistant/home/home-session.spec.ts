import { ChangeDetectionStrategy, Component, ElementRef, inject, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { GatewayRequestError } from "@ui/api/gateway.ts";
import { AssistantDock } from "@ui/app/assistant-dock.ts";
import { chatInputOwnerForContext } from "@ui/app/chat-input-owner.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createCustodianContext } from "../../../pages/custodian/surface/testing/custodian-fixture";
import { provideChatPanePanels } from "../../../pages/chat/chat-pane-panels";
import { ChatDialogs } from "../../../pages/chat/page-view/chat-dialogs";
import { ChatPaneComponent } from "../../../pages/chat/pane-view/chat-pane.component";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { SessionDialogs } from "../../../shared/session-actions/views/session-dialogs";
import "../../link-reader/testing/page.setup";
import { HomeSession } from "./home-session";

// Port of ui/src/components/home-session.test.tsx. The chat pane is a double, as it is there.

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const focusComposerInput = vi.fn(() => true);
const stageSelectionComment = vi.fn(() => true);
let composerDisabled = false;

@Component({
  selector: "openclaw-chat-pane",
  template: "",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPane {
  readonly paneId = input<string>();
  readonly presentationId = input<string>();
  readonly sessionKey = input<string>();
  readonly agentId = input<string>();
  readonly inputRegion = input<string>();
  readonly active = input<boolean>();
  readonly compact = input<boolean>();
  readonly viewport = input<unknown>();
  readonly workContext = input<unknown>();
  readonly workContextAttachment = input<unknown>();

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    Object.defineProperties(host, {
      composerElement: { get: () => ({ disabled: composerDisabled }) },
      sessionKey: { get: () => this.sessionKey() },
      inputRegion: { get: () => this.inputRegion() },
      workContext: { get: () => this.workContext() },
    });
    Object.assign(host, { focusComposerInput, stageSelectionComment });
  }
}

type Pane = HTMLElement & { sessionKey: string; inputRegion: string; workContext: unknown };

afterEach(() => {
  focusComposerInput.mockClear();
  stageSelectionComment.mockClear();
  composerDisabled = false;
  window.getSelection()?.removeAllRanges();
});

type Harness = ReturnType<typeof createCustodianContext>;

function createHarness(request = vi.fn(async (): Promise<unknown> => ({}))) {
  const harness = createCustodianContext(request, ["openclaw.chat"], {
    agentsList: {
      defaultId: "main",
      mainKey: "main",
      scope: "per-sender",
      agents: [{ id: "main" }],
    },
  });
  const assistantDock = new AssistantDock();
  Object.assign(harness.context, { assistantDock });
  return { ...harness, assistantDock, request };
}

async function mountHome({ context }: Pick<Harness, "context">, inputs: Record<string, unknown>) {
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: context },
      { provide: APPLICATION_GATEWAY, useValue: context.gateway },
      { provide: SessionDialogs, useValue: {} },
      { provide: ChatDialogs, useValue: {} },
    ],
  });
  TestBed.overrideComponent(HomeSession, {
    remove: { imports: [ChatPaneComponent], providers: [provideChatPanePanels()] },
    add: { imports: [TestPane] },
  });
  const fixture = TestBed.createComponent(HomeSession);
  const host: HTMLElement = fixture.nativeElement;
  document.body.append(host);
  const set = (values: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(values)) {
      fixture.componentRef.setInput(name, value);
    }
    return fixture.whenStable();
  };
  await set({ sessionKey: "agent:main:main", agentId: "main", ...inputs });
  const button = (name: string) => {
    const found = [
      ...host.querySelectorAll<HTMLElement>("button, cds-button, cds-icon-button"),
    ].find(
      (candidate) =>
        candidate.getAttribute("aria-label") === name || candidate.textContent?.trim() === name,
    );
    expect(found, name).toBeDefined();
    return found!;
  };
  return {
    fixture,
    host,
    set,
    button,
    pane: () => host.querySelector<Pane>("openclaw-chat-pane"),
    context: () => host.querySelector("pre")?.textContent,
  };
}

function select(node: Node): void {
  const range = document.createRange();
  range.selectNodeContents(node);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
}

function addText(text: string): HTMLElement {
  const source = document.body.appendChild(document.createElement("p"));
  source.textContent = text;
  onTestFinished(() => source.remove());
  return source;
}

it("captures external text, clears it on context changes, and retains the conversation", async () => {
  const source = addText("Selected source text");
  const home = await mountHome(createHarness(), {
    workContext: { page: "chat", file: "first.ts" },
  });
  const pane = home.pane();
  expect(pane?.inputRegion).toBe("dock");
  const attach = home.button("Attach selected text") as HTMLButtonElement;
  expect(attach.disabled).toBe(true);
  select(source);
  await home.fixture.whenStable();
  expect(attach.disabled).toBe(false);
  // A click of the keyboard, which has no mousedown before it.
  attach.click();
  await home.fixture.whenStable();
  expect(home.context()).toContain("Selected source text");
  expect(pane?.workContext).toMatchObject({ selection: "Selected source text" });

  await home.set({ workContext: { page: "chat", file: "first.ts", title: "Updated title" } });
  expect(home.context()).toContain("Updated title");
  expect(home.context()).toContain("Selected source text");
  await home.set({ workContext: { page: "chat", file: "second.ts" } });
  expect(home.context()).not.toContain("Selected source text");
  await home.set({ workContext: { page: "chat", file: "first.ts" } });
  expect(home.context()).toContain("first.ts");
  expect(home.context()).not.toContain("Selected source text");
  expect(home.pane()).toBe(pane);
});

it("takes the selection with the pointer before the browser drops it, and lets it go again", async () => {
  const source = addText("Pointed at");
  const home = await mountHome(createHarness(), { workContext: { page: "chat" } });
  select(source);
  await home.fixture.whenStable();
  const press = new MouseEvent("mousedown", { bubbles: true, cancelable: true, detail: 1 });
  home.button("Attach selected text").dispatchEvent(press);
  expect(press.defaultPrevented).toBe(true);
  await home.fixture.whenStable();
  expect(home.context()).toContain("Pointed at");
  home.button("Remove selected text").click();
  await home.fixture.whenStable();
  expect(home.context()).not.toContain("Pointed at");

  // Text of the conversation itself is no context for it.
  select(home.host.querySelector("pre")!);
  await home.fixture.whenStable();
  expect((home.button("Attach selected text") as HTMLButtonElement).disabled).toBe(true);
});

it("registers as the Home dock selection target only while active as Home and writable", async () => {
  const harness = createHarness();
  const { context, assistantDock: dock } = harness;
  let homeOpen = true;
  dock.attach({
    openSession: () => {},
    closeSession: () => {},
    openHomePage: () => {},
    get openSessionKey() {
      return null;
    },
    get homeOpen() {
      return homeOpen;
    },
  });
  const home = await mountHome(harness, {
    homeDock: true,
    workContext: { page: "chat", title: "Active task" },
  });
  expect(dock.resolveHomeSelection()).toBeTypeOf("function");
  expect(dock.resolveHomeSelection(document.createElement("p"))).toBeTypeOf("function");
  expect(dock.resolveHomeSelection(home.host)).toBeUndefined();
  expect(home.host.querySelector(".assistant-panel-context")).toBeNull();
  expect(home.pane()?.workContext).toBeUndefined();

  chatInputOwnerForContext(context).claim("page");
  const annotation = {
    text: "Quoted from work chat",
    comment: "Check this.",
    sessionKey: "agent:main:work",
    start: 0,
    end: 21,
  };
  expect(dock.resolveHomeSelection()?.(annotation)).toBe(true);
  expect(stageSelectionComment).toHaveBeenCalledWith(annotation);
  expect(home.context()).toBeUndefined();
  expect(chatInputOwnerForContext(context).current).toBe("dock");
  expect(focusComposerInput).toHaveBeenCalledOnce();

  composerDisabled = true;
  expect(dock.resolveHomeSelection()).toBeUndefined();
  expect(stageSelectionComment).toHaveBeenCalledOnce();
  composerDisabled = false;
  expect(dock.resolveHomeSelection()).toBeTypeOf("function");

  await home.set({ homeDock: false });
  expect(dock.resolveHomeSelection()).toBeUndefined();
  expect(home.pane()?.workContext).toEqual({ page: "chat", title: "Active task" });
  home.button("Remove work context").click();
  await home.set({ sessionKey: "agent:main:card" });
  expect(home.pane()?.sessionKey).toBe("agent:main:card");
  expect(home.pane()?.workContext).toBeUndefined();
  await home.set({ homeDock: true });
  expect(dock.resolveHomeSelection()).toBeTypeOf("function");
  homeOpen = false;
  expect(dock.resolveHomeSelection()).toBeUndefined();
});

function restrict(harness: Harness, sessionCap: "none" | "view"): void {
  const hello = gatewayHelloForMethods(["sessions.resolve"], ["operator.sessions.write"]);
  harness.setGatewaySnapshot({
    hello: { ...hello, auth: { ...hello.auth!, sessionCap } } as typeof hello,
  });
}

it.each([
  ["none", false],
  ["none", true],
  ["view", false],
  ["view", true],
] as const)("confirms %s dock Home before loading chat (visible: %s)", async (cap, visible) => {
  const request = vi.fn(async (): Promise<unknown> => {
    if (!visible) {
      throw new GatewayRequestError({ code: "INVALID_REQUEST", message: "No session found" });
    }
    return { ok: true, key: "agent:main:main", agentId: "main" };
  });
  const harness = createHarness(request);
  restrict(harness, cap);
  const home = await mountHome(harness, {});
  if (visible) {
    await vi.waitFor(() => expect(home.pane()).not.toBeNull());
  } else {
    await vi.waitFor(() =>
      expect(home.host.textContent).toContain(
        "OpenClaw couldn’t open Home. Choose New session or open another session from Sessions.",
      ),
    );
    expect(home.pane()).toBeNull();
    home.button("New session").click();
    expect(harness.context.navigate).toHaveBeenCalledWith("new-session", { search: "?agent=main" });
  }
  expect(request).toHaveBeenCalledExactlyOnceWith("sessions.resolve", {
    key: "agent:main:main",
    agentId: "main",
    allowMissing: true,
  });
});

it("says why it could not ask, tries again and keeps the conversation on a new connection", async () => {
  const request = vi.fn(async (): Promise<unknown> => {
    throw new Error("The line is dead");
  });
  const harness = createHarness(request);
  restrict(harness, "view");
  const onClose = vi.fn();
  const home = await mountHome(harness, { onClose });
  await vi.waitFor(() => expect(home.host.textContent).toContain("The line is dead"));
  expect(home.pane()).toBeNull();
  request.mockResolvedValue({ ok: true, key: "agent:main:main", agentId: "main" });
  home.button("Retry").click();
  await vi.waitFor(() => expect(home.pane()).not.toBeNull());
  const pane = home.pane();

  const answer = Promise.withResolvers<unknown>();
  request.mockReturnValue(answer.promise);
  restrict(harness, "view");
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  expect(home.pane()).toBe(pane);
  answer.resolve({ ok: true, key: "agent:main:main", agentId: "main" });
  await home.fixture.whenStable();
  expect(home.pane()).toBe(pane);
  expect(onClose).not.toHaveBeenCalled();
});
