import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { onTestFinished } from "vitest";
import {
  createGatewayFixture,
  createPageInjector,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import {
  createPluginPrompt,
  createPluginPromptOverlay,
  readPluginPrefix,
  type PluginPromptElements,
} from "./plugin-prompt";

const github = { id: "github", name: " GitHub ", installed: true, hasIcon: false };
const hello = gatewayHello(["plugins.list"], ["operator.read"]);

function setup(text = "@github open the last issue") {
  const request = vi.fn<RequestHandler>(async () => ({ plugins: [github] }));
  const fixture = createGatewayFixture({ client: gatewayClient(request), hello });
  Object.assign(fixture.gateway, {
    connection: { gatewayUrl: location.origin.replace("http", "ws"), token: "", password: "" },
  });
  // SAFETY: the prompt reads the gateway and the path of the icons.
  const context = {
    gateway: fixture.gateway,
    resourceBasePath: "",
  } as unknown as ApplicationContext;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: fixture.gateway },
      { provide: APPLICATION_CONTEXT, useValue: context },
    ],
  });
  const draft = signal(text);
  const mentions = signal<readonly HumanMention[]>([]);
  const disabled = signal(false);
  const page = createPageInjector();
  const state = runInInjectionContext(page, () =>
    createPluginPrompt({ text: draft, mentions, disabled }),
  );
  const settle = async () => {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
  };
  return { ...fixture, request, draft, mentions, disabled, page, state, settle };
}

describe("plugin at the start of a draft", () => {
  it("is an id with a space behind it, unless a person has that place", () => {
    const person: HumanMention = { profileId: "mia", start: 0, end: 7 };
    expect(readPluginPrefix("@github open", [])).toBe("github");
    expect(readPluginPrefix("@github", [])).toBeUndefined();
    expect(readPluginPrefix("ask @github now", [])).toBeUndefined();
    expect(readPluginPrefix("@github open", [person])).toBeUndefined();
    expect(readPluginPrefix("@github open", [{ ...person, start: 8, end: 12 }])).toBe("github");
  });

  it("asks for the plugins once the text names one, and keeps the rest of the text", async () => {
    const page = setup("@github");
    await page.settle();
    expect(page.request).not.toHaveBeenCalled();
    page.draft.set("@github open");
    await page.settle();
    expect(page.state.prompt()).toEqual({
      id: "github",
      name: "GitHub",
      iconUrl: undefined,
      reference: "@github",
      rest: " open",
    });
    page.draft.set("@github open the last issue");
    await page.settle();
    expect(page.state.prompt()?.rest).toBe(" open the last issue");
    expect(page.request).toHaveBeenCalledExactlyOnceWith("plugins.list", {});
    page.draft.set("@unknown open");
    await page.settle();
    expect(page.state.prompt()).toBeNull();
    page.draft.set("@github open");
    page.disabled.set(true);
    await page.settle();
    expect(page.state.prompt()).toBeNull();
  });

  it("leaves the text as it is when the plugins cannot be read", async () => {
    const page = setup();
    page.request.mockRejectedValue(new Error("Unavailable"));
    await page.settle();
    expect(page.state.prompt()).toBeNull();
    page.request.mockClear();
    page.publish({ hello: gatewayHello(["plugins.list"], ["operator.sessions.read"]) });
    await page.settle();
    expect(page.request).not.toHaveBeenCalled();
  });

  it("does not name a plugin that is not installed", async () => {
    const page = setup();
    page.request.mockResolvedValue({ plugins: [{ ...github, installed: false }] });
    await page.settle();
    expect(page.state.prompt()).toBeNull();
  });

  it("forgets the plugins of a connection that was replaced, and its late answer", async () => {
    const page = setup();
    await page.settle();
    expect(page.state.prompt()).not.toBeNull();
    const first = Promise.withResolvers<unknown>();
    const second = Promise.withResolvers<unknown>();
    page.publish({ client: gatewayClient(() => first.promise) });
    expect(page.state.prompt()).toBeNull();
    await page.settle();
    page.publish({ client: gatewayClient(() => second.promise) });
    await page.settle();
    first.resolve({ plugins: [github] });
    await page.settle();
    expect(page.state.prompt()).toBeNull();
    second.resolve({ plugins: [{ ...github, name: "GitHub Tools" }] });
    await page.settle();
    expect(page.state.prompt()?.name).toBe("GitHub Tools");
  });

  it("loads the icon, and releases it when it fails or the prompt ends", async () => {
    const fetchIcon = vi.fn(
      async () => new Response("png", { headers: { "content-type": "image/png" } }),
    );
    vi.stubGlobal("fetch", fetchIcon);
    const revoke = vi.fn();
    let urls = 0;
    Object.assign(URL, { createObjectURL: () => `blob:icon-${++urls}`, revokeObjectURL: revoke });
    onTestFinished(() => {
      vi.unstubAllGlobals();
      Reflect.deleteProperty(URL, "createObjectURL");
      Reflect.deleteProperty(URL, "revokeObjectURL");
    });
    const page = setup();
    page.request.mockResolvedValue({ plugins: [{ ...github, hasIcon: true }] });
    await page.settle();
    await vi.waitFor(() => expect(page.state.prompt()?.iconUrl).toBe("blob:icon-1"));
    page.state.iconFailed();
    expect(page.state.prompt()?.iconUrl).toBeUndefined();
    expect(revoke).toHaveBeenLastCalledWith("blob:icon-1");
    await page.settle();
    expect(fetchIcon).toHaveBeenCalledOnce();

    page.draft.set("hello");
    await page.settle();
    page.draft.set("@github again");
    await page.settle();
    await vi.waitFor(() => expect(page.state.prompt()?.iconUrl).toBe("blob:icon-2"));
    page.page.destroy();
    expect(revoke).toHaveBeenLastCalledWith("blob:icon-2");
  });
});

describe("name of a plugin over the text field", () => {
  it("moves the caret by the difference, and shows the id where that must be edited", () => {
    const observers: (() => void)[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly deliver: ResizeObserverCallback) {
          observers.push(() =>
            this.deliver(
              this.targets.map((target) => entry(target)),
              this,
            ),
          );
        }
        private readonly targets: Element[] = [];
        observe(target: Element) {
          this.targets.push(target);
        }
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
    onTestFinished(() => void vi.unstubAllGlobals());
    const entry = (target: Element): ResizeObserverEntry => ({
      target,
      contentRect: target.getBoundingClientRect(),
      borderBoxSize: [],
      contentBoxSize: [],
      devicePixelContentBoxSize: [],
    });
    const sized = <T extends HTMLElement>(element: T, width: number) => {
      element.getBoundingClientRect = () => new DOMRect(0, 0, width, 20);
      Object.defineProperty(element, "clientWidth", { configurable: true, value: width });
      Object.defineProperty(element, "scrollWidth", { configurable: true, value: width });
      return element;
    };
    const input = sized(document.createElement("textarea"), 300);
    input.value = "@github open";
    document.body.append(input);
    onTestFinished(() => input.remove());
    const label = sized(document.createElement("span"), 80);
    const elements = signal<PluginPromptElements | undefined>({
      input,
      label,
      reference: sized(document.createElement("span"), 50),
    });
    const prompt = signal<{ reference: string } | null>({ reference: "@github" });
    runInInjectionContext(createPageInjector(), () =>
      createPluginPromptOverlay({ prompt, elements }),
    );
    TestBed.tick();
    const measure = () => observers.at(-1)?.();
    const native = () => input.hasAttribute("data-native-plugin-draft");

    measure();
    expect(input.style.getPropertyValue("--plugin-mention-offset")).toBe("30px");
    expect(native()).toBe(false);

    input.focus();
    input.setSelectionRange(3, 3);
    input.dispatchEvent(new Event("selectionchange"));
    expect(native()).toBe(true);
    input.setSelectionRange(9, 9);
    input.dispatchEvent(new Event("selectionchange"));
    expect(native()).toBe(false);

    Object.defineProperty(label, "scrollWidth", { configurable: true, value: 200 });
    measure();
    expect(native()).toBe(true);

    prompt.set(null);
    TestBed.tick();
    expect(native()).toBe(false);
    expect(input.style.getPropertyValue("--plugin-mention-offset")).toBe("");
    input.dispatchEvent(new Event("selectionchange"));
    expect(native()).toBe(false);
  });
});
