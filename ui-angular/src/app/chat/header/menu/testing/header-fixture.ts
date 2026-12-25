import { signal, type WritableSignal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import type { PreparedChatSessionSharing } from "../../../../pages/chat/session-features/substitutes/session-sharing-shared";
import type { PaneMobileHost } from "../../../contracts/pane-panels";
import { createCardsContext } from "../../../../shared/cards/testing/cards-context";
import { ChatPaneHeader } from "../chat-pane-header";
import type { ChatPaneHeaderProps, ChatPaneHeaderSlots } from "../pane-header.types";

/** Test and gallery support only. */
export const headerRow = (patch: Partial<GatewaySessionRow> = {}): GatewaySessionRow => ({
  key: "agent:main:test",
  kind: "direct",
  updatedAt: 0,
  ...patch,
});

export function headerProps(patch: Partial<ChatPaneHeaderProps> = {}): ChatPaneHeaderProps {
  return {
    paneId: "pane-1",
    presented: true,
    narrow: false,
    mergedChrome: false,
    title: "Session title",
    session: headerRow(),
    catalog: false,
    editing: false,
    renameValue: "Session title",
    workspaceRoot: "/repo/openclaw",
    workspaceLabel: "openclaw",
    workspaceIcon: null,
    parentSession: null,
    branch: "feature/header",
    branches: [],
    branchSwitchDisabledReason: null,
    platform: "darwin",
    canReveal: true,
    copiedAction: null,
    onBeginRename: vi.fn(),
    onRenameInput: vi.fn(),
    onCommitRename: vi.fn(),
    onCancelRename: vi.fn(),
    onMenuOpenChange: vi.fn(),
    onMenuAction: vi.fn(),
    onOpenParentSession: vi.fn(),
    onOpenAgentSettings: vi.fn(),
    onBranchSelect: vi.fn(),
    ...patch,
  };
}

export function headerSharing(
  patch: Partial<PreparedChatSessionSharing> = {},
): PreparedChatSessionSharing {
  return {
    session: headerRow({ visibility: "shared", sharingRole: "owner" }),
    state: undefined,
    onOpen: vi.fn(),
    onVisibilityChange: vi.fn(async () => ({ status: "success" as const })),
    onMemberChange: vi.fn(async () => ({ status: "success" as const })),
    onPublicShareChange: vi.fn(async () => ({ status: "success" as const })),
    onCopyPublicLink: vi.fn(async () => ({ status: "success" as const })),
    ...patch,
  };
}

/** The sheet of a phone without its look: it remembers where it is. */
export function mobileHostDouble(scopeKey = "scope") {
  const host: WritableSignal<PaneMobileHost> = signal({
    scopeKey,
    open: false,
    exiting: false,
    suspended: false,
    mode: "dock",
    height: undefined,
    reservedHeight: 0,
    destination: { area: "panels" },
    detailsMount: null,
    setDetailsMount: vi.fn(),
    navigate: vi.fn((destination: PaneMobileHost["destination"]) =>
      host.update((value) => ({ ...value, open: true, suspended: false, destination })),
    ),
    reveal: vi.fn(() => host.update((value) => ({ ...value, open: true }))),
    close: vi.fn(() => host.update((value) => ({ ...value, open: false }))),
    back: vi.fn(() =>
      host.update((value) => ({
        ...value,
        destination: value.destination.backTo ?? { area: "details" },
      })),
    ),
    toggleExpanded: vi.fn(() => host.update((value) => ({ ...value, mode: "expanded" }))),
    resize: vi.fn(),
    keyboardVisible: false,
    onComposerEditingChange: vi.fn(),
  });
  return host;
}

export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let round = 0; round < 3; round += 1) {
    await fixture.whenStable();
  }
}

export async function mountHeader(
  patch: Partial<ChatPaneHeaderProps> = {},
  options: { readonly context?: unknown; readonly slots?: ChatPaneHeaderSlots } = {},
) {
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: options.context ?? createCardsContext().context },
    ],
  });
  const fixture = TestBed.createComponent(ChatPaneHeader);
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element);
  onTestFinished(() => {
    fixture.destroy();
    element.remove();
  });
  let props = headerProps(patch);
  fixture.componentRef.setInput("props", props);
  if (options.slots) {
    fixture.componentRef.setInput("slots", options.slots);
  }
  await settle(fixture);
  const query = <T extends HTMLElement>(selector: string) => element.querySelector<T>(selector);
  const need = <T extends HTMLElement>(selector: string): T => {
    const found = query<T>(selector);
    if (!found) {
      throw new Error(`No ${selector} in the header`);
    }
    return found;
  };
  /** Opens a menu by its trigger; `menu` is the element around `app-menu`, or its trigger. */
  const openMenu = async (trigger: string) => {
    const button = need<HTMLButtonElement>(trigger);
    if (button.getAttribute("aria-expanded") !== "true") {
      button.click();
      await settle(fixture);
    }
    const panel = document.getElementById(button.getAttribute("aria-controls") ?? "");
    if (!panel) {
      throw new Error(`${trigger} opened no menu`);
    }
    return panel;
  };
  const row = (panel: HTMLElement, value: string) =>
    panel.querySelector<HTMLButtonElement>(`[data-value="${value}"]`);
  return {
    element,
    fixture,
    query,
    need,
    openMenu,
    row,
    text: (selector: string) => query(selector)?.textContent?.trim().replaceAll(/\s+/gu, " "),
    get props() {
      return props;
    },
    settle: () => settle(fixture),
    async update(changes: Partial<ChatPaneHeaderProps>) {
      props = { ...props, ...changes };
      fixture.componentRef.setInput("props", props);
      await settle(fixture);
    },
    async select(trigger: string, value: string) {
      const panel = await openMenu(trigger);
      const button = row(panel, value);
      if (!button) {
        const values = [...panel.querySelectorAll<HTMLElement>("[data-value]")];
        throw new Error(`No ${value} among ${values.map((item) => item.dataset["value"])}`);
      }
      button.click();
      await settle(fixture);
    },
  };
}
