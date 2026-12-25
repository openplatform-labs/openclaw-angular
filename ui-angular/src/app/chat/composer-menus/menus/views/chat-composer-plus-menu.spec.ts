import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { SessionToolOverrides } from "@ui/lib/sessions/patch.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import type { ChatAttachmentInputHandle } from "@ui/pages/chat/components/chat-attachment-inputs.ts";
import type {
  ChatComposerCapabilityMenuProps,
  ChatComposerPlusMenuView,
} from "@ui/pages/chat/composer-capability-types.ts";
import type { MicrophonePickerProps } from "@ui/pages/chat/composer-microphone-picker.ts";
import type { PluginActionItem } from "@ui/plugins/control-ui-actions.ts";
import { describe, expect, it, vi } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
  type RequestHandler,
} from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { focused, press, renderPage } from "../../../../shared/floating/testing/fixture";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import type { PlusMenuResourceCatalog, PlusMenuRootToggle } from "../plus-menu/plus-menu-options";
import {
  capabilitiesOf,
  docsServer,
  docsTools,
  microphoneOf,
} from "../plus-menu/testing/plus-menu-fixture";
import { ChatComposerPlusMenu } from "./chat-composer-plus-menu";

prepareJsdomForPopovers();

@Component({
  imports: [ChatComposerPlusMenu],
  template: `
    <input aria-label="Other field" />
    <app-chat-composer-plus-menu
      [attachments]="attachments()"
      [inputHandle]="inputs"
      [capabilities]="capabilities()"
      [toolOverrides]="overrides()"
      [disabled]="disabled()"
      [resourceCatalog]="catalog()"
      [pluginActions]="actions()"
      [microphoneOptions]="microphone()"
      [rootToggles]="toggles()"
      [(open)]="open"
      (viewChange)="views.push($event)"
    />
  `,
})
class Host {
  readonly attachments = signal<ChatAttachmentControlsProps>({});
  readonly capabilities = signal<ChatComposerCapabilityMenuProps | null>(null);
  readonly overrides = signal<SessionToolOverrides | null>(null);
  readonly disabled = signal(false);
  readonly catalog = signal<PlusMenuResourceCatalog | undefined>(undefined);
  readonly actions = signal<readonly PluginActionItem[]>([]);
  readonly microphone = signal<MicrophonePickerProps | undefined>(undefined);
  readonly toggles = signal<readonly PlusMenuRootToggle[]>([]);
  readonly open = signal(false);
  readonly views: ChatComposerPlusMenuView[] = [];
  readonly release = vi.fn();
  readonly openInput = vi.fn((_kind: string, dismiss?: () => boolean) => dismiss?.() ?? true);
  readonly bindAnchor = vi.fn(() => this.release);
  // SAFETY: the menu uses these two of the handle.
  readonly inputs = {
    open: this.openInput,
    bindAnchor: this.bindAnchor,
  } as unknown as ChatAttachmentInputHandle;
}

async function setup(prepare?: (host: Host) => void, request?: RequestHandler) {
  const { gateway } = createGatewayFixture(request ? { client: gatewayClient(request) } : {});
  // SAFETY: pictures of plugins read the gateway and the path of the icons.
  const context = { gateway, resourceBasePath: "" } as unknown as ApplicationContext;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: gateway },
      { provide: APPLICATION_CONTEXT, useValue: context },
    ],
  });
  const page = await renderPage(Host);
  prepare?.(page.host);
  await page.settle();
  const panel = () => page.root.querySelector<HTMLElement>(".agent-chat__capability-menu-panel")!;
  const rows = () => [
    ...panel().querySelectorAll<HTMLElement>('[role^="menuitem"]:not([data-menu-chrome])'),
  ];
  const row = (name: string) => {
    const found = rows().find((element) => element.getAttribute("aria-label") === name);
    if (!found) {
      throw new Error(`No row "${name}" among ${names().join(", ")}.`);
    }
    return found;
  };
  const names = () => rows().map((element) => element.getAttribute("aria-label"));
  const click = async (element: HTMLElement) => {
    element.click();
    await page.settle();
  };
  return {
    ...page,
    panel,
    row,
    names,
    click,
    trigger: () => page.get(".agent-chat__input-btn--attach"),
    isOpen: () => panel().matches(":popover-open"),
    async choose(...labels: string[]) {
      for (const label of labels) {
        await click(row(label));
      }
    },
    async key(name: string) {
      press(name);
      await page.settle();
    },
  };
}

const toggleOf = (patch: Partial<PlusMenuRootToggle> = {}): PlusMenuRootToggle => ({
  value: "incognito",
  label: "Incognito",
  icon: "pencil",
  checked: false,
  disabled: false,
  onChange: vi.fn(),
  ...patch,
});

describe("the button", () => {
  it("is there while the menu has something to offer, and anchors the camera", async () => {
    const page = await setup();
    const trigger = page.trigger();
    expect(trigger.getAttribute("aria-label")).toBe("Add attachment");
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(page.host.bindAnchor).toHaveBeenCalledExactlyOnceWith(trigger);
    expect(trigger.classList).not.toContain("agent-chat__input-btn--has-overrides");
    page.host.overrides.set({ webSearch: true });
    page.host.capabilities.set(capabilitiesOf());
    await page.settle();
    expect(trigger.classList).toContain("agent-chat__input-btn--has-overrides");

    page.host.capabilities.set(null);
    // SAFETY: only this flag of the configuration is read.
    const uploadConfig = {
      current: { uploadsEnabled: false },
    } as unknown as ChatAttachmentControlsProps["uploadConfig"];
    page.host.attachments.set({ uploadConfig });
    await page.settle();
    expect(page.root.querySelector(".agent-chat__input-btn--attach")).toBeNull();
    expect(page.host.release).toHaveBeenCalledOnce();
  });

  it.each([
    ["ArrowDown", "Incognito"],
    ["ArrowUp", "File"],
  ])("leads with %s to %s", async (key, name) => {
    const page = await setup((host) => host.toggles.set([toggleOf()]));
    page.trigger().focus();
    await page.key(key);
    expect(page.isOpen()).toBe(true);
    expect(page.host.open()).toBe(true);
    expect(focused()?.getAttribute("aria-label")).toBe(name);
  });

  it("keeps the focus after a click with the mouse", async () => {
    const page = await setup();
    page.trigger().dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    await page.settle();
    expect(page.isOpen()).toBe(true);
    expect(focused()).toBe(page.trigger());
    await page.key("Escape");
    expect(page.isOpen()).toBe(false);
    expect(page.host.open()).toBe(false);
  });

  it("follows the page, except while it is disabled", async () => {
    const page = await setup((host) => host.open.set(true));
    expect(page.isOpen()).toBe(true);
    page.host.open.set(false);
    await page.settle();
    expect(page.isOpen()).toBe(false);
    page.host.disabled.set(true);
    page.host.open.set(true);
    await page.settle();
    expect(page.isOpen()).toBe(false);
    expect(page.host.open()).toBe(false);
  });

  it("keeps its rows while it closes and opens again", async () => {
    const page = await setup((host) => {
      host.toggles.set([toggleOf()]);
      host.open.set(true);
    });
    const choice = page.row("Incognito");
    expect(choice.querySelector("svg")).not.toBeNull();
    page.host.open.set(false);
    await page.settle();
    page.host.toggles.set([toggleOf({ checked: true })]);
    await page.settle();
    expect(choice.getAttribute("aria-checked")).toBe("false");
    page.host.open.set(true);
    await page.settle();
    expect(page.row("Incognito")).toBe(choice);
    expect(choice.getAttribute("aria-checked")).toBe("true");
  });
});

describe("the menu", () => {
  it("closes without a transition before the browser asks for a file", async () => {
    const page = await setup((host) => host.open.set(true));
    expect(page.names()).toEqual(["Camera", "Media", "File"]);
    expect(page.panel().querySelector(".agent-chat__attachment-sources")).not.toBeNull();
    await page.choose("File");
    expect(page.host.openInput).toHaveBeenCalledExactlyOnceWith("file", expect.any(Function));
    expect(page.host.openInput).toHaveReturnedWith(true);
    expect(page.isOpen()).toBe(false);
    expect(page.panel().style.animationName).toBe("");
  });

  it("changes switches in place", async () => {
    const onChange = vi.fn();
    const page = await setup((host) => {
      host.toggles.set([toggleOf({ onChange })]);
      host.open.set(true);
    });
    const row = page.row("Incognito");
    expect(row.getAttribute("role")).toBe("menuitemcheckbox");
    await page.click(row);
    expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
    expect(page.isOpen()).toBe(true);
  });

  it("moves the focus into another view, unless the user went elsewhere", async () => {
    const page = await setup((host) => {
      host.capabilities.set(capabilitiesOf({ mcpServers: [docsServer(true)] }));
      host.open.set(true);
    });
    page.row("Plugins").focus();
    await page.key("Enter");
    expect(page.host.views).toEqual(["connectors"]);
    expect(focused()).toBe(page.row("Plugins"));
    expect(focused()?.dataset["value"]).toBe("back");
    await page.key("Enter");
    expect(focused()).toBe(page.row("Skills"));

    page.row("Plugins").focus();
    page.row("Plugins").click();
    const other = page.get('[aria-label="Other field"]');
    other.focus();
    await page.settle();
    expect(focused()).toBe(other);
  });

  it("goes to a page of the application itself, and leaves new tabs to the browser", async () => {
    const onNavigate = vi.fn();
    const page = await setup((host) => {
      host.capabilities.set(capabilitiesOf({ onNavigate }));
      host.open.set(true);
    });
    await page.choose("Skills");
    const link = page.row("Manage skills") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/control/skills");
    const modified = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
    link.addEventListener("click", (event) => event.preventDefault(), { once: true });
    link.dispatchEvent(modified);
    expect(onNavigate).not.toHaveBeenCalled();
    const plain = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(plain);
    await page.settle();
    expect(plain.defaultPrevented).toBe(true);
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith("skills");
    expect(page.isOpen()).toBe(false);
  });

  it("filters the skills from the header, and brings all back when the search closes", async () => {
    const page = await setup((host) => {
      host.capabilities.set(
        capabilitiesOf({
          skills: [
            { key: "notes", name: "Notes", enabled: true, baseEnabled: true },
            { key: "nfd", name: "é", enabled: false, baseEnabled: false, missingDeps: true },
          ],
        }),
      );
      host.open.set(true);
    });
    await page.choose("Skills");
    await page.click(page.get('button[aria-label="Search skills"]'));
    const field = page.get('input[aria-label="Search skills"]') as HTMLInputElement;
    expect(focused()).toBe(field);
    const search = async (query: string) => {
      field.value = query;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      await page.settle();
    };
    await search("É");
    expect(page.names()).toEqual(["Skills", "é", "Manage skills"]);
    expect(page.row("é").matches(":disabled")).toBe(true);
    expect(page.row("é").getAttribute("title")).toBeTruthy();
    await search("missing");
    expect(page.panel().textContent).toContain("No skills match your search.");
    await page.key("Escape");
    expect(page.isOpen()).toBe(true);
    expect(page.root.querySelector("input[type=search]")).toBeNull();
    expect(focused()).toBe(page.row("Skills"));
    expect(page.names()).toContain("Notes");
  });

  it("keeps the switch of a server apart from the list of its tools", async () => {
    const onPatchToolOverrides = vi.fn((next: SessionToolOverrides | null) =>
      page.host.overrides.set(next),
    );
    const onOpenToolAccess = vi.fn();
    const page = await setup((host) => {
      host.capabilities.set(
        capabilitiesOf({
          mcpServers: [docsServer(true), { ...docsServer(true), name: "other" }],
          toolsEffectiveResult: docsTools(true),
          onOpenToolAccess,
          onPatchToolOverrides,
        }),
      );
      host.open.set(true);
    });
    await page.choose("Plugins");
    const server = page.row("docs");
    expect(server.getAttribute("aria-expanded")).toBe("false");
    const control = server.querySelector<HTMLElement>('[role="switch"]')!;
    await page.click(control);
    expect(onPatchToolOverrides).toHaveBeenLastCalledWith({ mcpServers: { docs: false } });
    expect(onOpenToolAccess).not.toHaveBeenCalled();
    expect(control.getAttribute("aria-checked")).toBe("false");
    expect(page.row("docs")).toBe(server);

    await page.choose("docs");
    expect(server.getAttribute("aria-expanded")).toBe("true");
    expect(page.names()).toContain("Search documents");
    await page.choose("Turn all off");
    expect(onPatchToolOverrides).toHaveBeenLastCalledWith({
      mcpServers: { docs: false },
      mcpToolsDeny: { docs: ["list", "search"] },
    });
    await page.choose("other");
    expect(page.names()).not.toContain("Search documents");

    await page.choose("Plugins", "Tools for this session");
    const saved = page.get(".chat-plugin-menu-scroll[role=region]");
    expect(saved.tabIndex).toBe(0);
    expect(page.panel().textContent).toContain("2 custom settings");
    page.row("Restore tool defaults").focus();
    await page.choose("Restore tool defaults");
    expect(onPatchToolOverrides).toHaveBeenLastCalledWith(null);
    expect(focused()).toBe(page.row("Back"));
  });

  it("says that the tools of a server could not be read, with a way to ask again", async () => {
    const onOpenToolAccess = vi.fn();
    const page = await setup((host) => {
      host.capabilities.set(
        capabilitiesOf({
          mcpServers: [docsServer(true)],
          toolsEffectiveError: true,
          onOpenToolAccess,
        }),
      );
      host.open.set(true);
    });
    await page.choose("Plugins", "docs");
    const status = page.get('.agent-chat__capability-menu-panel [role="status"]');
    expect(status.textContent?.replace(/\s+/gu, " ").trim()).toBe(
      "Couldn’t load tools for this MCP server. Retry",
    );
    onOpenToolAccess.mockClear();
    await page.click(status.querySelector("button")!);
    expect(onOpenToolAccess).toHaveBeenCalledExactlyOnceWith("docs");
  });

  it("chooses the microphone", async () => {
    const microphone = microphoneOf({
      devices: [{ deviceId: "usb", label: "USB microphone" }],
      selectedDeviceId: "usb",
    });
    const page = await setup((host) => {
      host.microphone.set(microphone);
      host.open.set(true);
    });
    await page.choose("Microphone options");
    expect(page.row("USB microphone").getAttribute("role")).toBe("menuitemradio");
    expect(page.row("USB microphone").getAttribute("aria-checked")).toBe("true");
    await page.choose("System default");
    expect(microphone.onSelect).toHaveBeenCalledExactlyOnceWith("");
    expect(microphone.onClose).toHaveBeenCalledOnce();
    expect(page.isOpen()).toBe(false);
  });

  it("searches the resources of an app from the field on top", async () => {
    const request = vi.fn<RequestHandler>(async () => ({
      resources: [{ uri: "doc://1", name: "Plan", description: "For the week" }],
    }));
    const server = { serverName: "docs", label: "Docs", mentionTool: "find" };
    const page = await setup((host) => {
      host.catalog.set({
        available: () => true,
        // SAFETY: the menu reads these three of a server.
        servers: () => [server] as unknown as ReturnType<PlusMenuResourceCatalog["servers"]>,
        target: () => ({ sessionKey: "main", agentId: "main" }),
      });
      host.open.set(true);
    }, request);
    await page.choose("Add from an app");
    expect(page.host.views).toEqual(["resources"]);
    expect(page.get(".agent-chat__capability-menu-panel input[type=search]")).not.toBeNull();
    await vi.waitFor(() => expect(page.names()).toContain("Plan"));
    expect(page.row("Plan").textContent).toContain("For the week");
  });
});
