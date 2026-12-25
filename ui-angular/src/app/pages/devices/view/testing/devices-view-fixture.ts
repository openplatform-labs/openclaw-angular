import { computed, signal, type Type } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type { EnvironmentSummary, SystemInfoResult } from "@openclaw/gateway-protocol";
import type { NodeListNode } from "@openclaw-src/shared/node-list-types.ts";
import type { PresenceEntry } from "@ui/api/types.ts";
import type { DevicesPageDataState } from "@ui/lib/nodes/page-operations.ts";
import { vi } from "vitest";
import { parseLocation } from "../../../../core/routing/route-location";
import { NavigationService } from "../../../../core/routing/navigation.service";
import { DevicesPageStore, type DevicesExecApprovals } from "../../state/devices-page.store";
import { resolveExecApprovals } from "../../state/exec-approval-rows";
import { describeInventory } from "../../state/inventory-rows";
import { resolveNodeBindings } from "../../state/node-bindings";
import { listPendingRequests } from "../../state/pending-requests";
import type { SshMachine } from "../../state/ssh-machines";
import { DevicesView } from "../devices-view";

/** Test support only: what the store reads from the Gateway. */
export type DevicesViewProps = {
  connected: boolean;
  canAdmin: boolean;
  canManagePairing: boolean;
  inventoryReady: boolean;
  inventoryPending: boolean;
  inventorySaving: boolean;
  nodesLoading: boolean;
  nodes: NodeListNode[];
  devicesList: DevicesPageDataState["devicesList"];
  deciding: string[];
  presence: PresenceEntry[];
  gatewayVersion: string | null;
  systemInfo: SystemInfoResult | null;
  desktopEnvironments: EnvironmentSummary[] | undefined;
  readOnlyNotice: string | null;
  devicesError: string | null;
  devicesLoadError: string | null;
  lastError: string | null;
  nodesLoadError: string | null;
  approvals: Partial<DevicesExecApprovals>;
  target: { kind: "gateway" } | { kind: "node"; nodeId: string | null };
  configForm: Record<string, unknown> | null;
  savedConfig: Record<string, unknown> | null;
  configLoading: boolean;
  configFormMode: "form" | "raw";
  configError: string | null;
  canEditSsh: boolean;
  sshRemoveErrors: ReadonlyMap<string, string>;
  basePath: string;
  hash: string;
};

const DEFAULTS: DevicesViewProps = {
  connected: true,
  canAdmin: true,
  canManagePairing: true,
  inventoryReady: true,
  inventoryPending: false,
  inventorySaving: false,
  nodesLoading: false,
  nodes: [],
  devicesList: { pending: [], paired: [] },
  deciding: [],
  presence: [],
  gatewayVersion: null,
  systemInfo: null,
  desktopEnvironments: undefined,
  readOnlyNotice: null,
  devicesError: null,
  devicesLoadError: null,
  lastError: null,
  nodesLoadError: null,
  approvals: {},
  target: { kind: "gateway" },
  configForm: null,
  savedConfig: null,
  configLoading: false,
  configFormMode: "form",
  configError: null,
  canEditSsh: true,
  sshRemoveErrors: new Map(),
  basePath: "",
  hash: "",
};

const NO_APPROVALS: DevicesExecApprovals = {
  execApprovalsLoading: false,
  execApprovalsSaving: false,
  execApprovalsDirty: false,
  execApprovalsSnapshot: null,
  execApprovalsForm: null,
  execApprovalsError: null,
  execApprovalsSavedNotice: false,
  gatewayHostDefaults: null,
};

/** The store of the page with given data. Its actions do nothing but can be asserted. */
export function createFakeStore(overrides: Partial<DevicesViewProps> = {}) {
  const props = signal<DevicesViewProps>({ ...DEFAULTS, ...overrides });
  const read = <Key extends keyof DevicesViewProps>(key: Key) => computed(() => props()[key]);
  const approvals = computed(() => ({ ...NO_APPROVALS, ...props().approvals }));
  const actions = {
    approveDevice: vi.fn<DevicesPageStore["approveDevice"]>(),
    approveNode: vi.fn<DevicesPageStore["approveNode"]>(),
    rejectDevice: vi.fn<DevicesPageStore["rejectDevice"]>(async () => undefined),
    rejectNode: vi.fn<DevicesPageStore["rejectNode"]>(async () => undefined),
    removeEntry: vi.fn<DevicesPageStore["removeEntry"]>(async () => undefined),
    removeStaleEntries: vi.fn<DevicesPageStore["removeStaleEntries"]>(async () => undefined),
    revokeToken: vi.fn<DevicesPageStore["revokeToken"]>(async () => undefined),
    rotateToken: vi.fn<DevicesPageStore["rotateToken"]>(async () => undefined),
    editAlias: vi.fn<DevicesPageStore["editAlias"]>(async () => undefined),
    reloadExecApprovals: vi.fn<DevicesPageStore["reloadExecApprovals"]>(),
    selectExecApprovalsTarget: vi.fn<DevicesPageStore["selectExecApprovalsTarget"]>(
      async () => true,
    ),
    patchExecApprovals: vi.fn<DevicesPageStore["patchExecApprovals"]>(),
    removeExecApprovalsValue: vi.fn<DevicesPageStore["removeExecApprovalsValue"]>(),
    saveExecApprovals: vi.fn<DevicesPageStore["saveExecApprovals"]>(async () => undefined),
    reloadConfig: vi.fn<DevicesPageStore["reloadConfig"]>(),
    bindNode: vi.fn<DevicesPageStore["bindNode"]>(),
    editSsh: vi.fn<(machine: SshMachine) => void>(),
    removeSsh: vi.fn<DevicesPageStore["removeSsh"]>(async () => undefined),
  };
  const store = {
    ...actions,
    connected: read("connected"),
    canAdmin: read("canAdmin"),
    canManagePairing: read("canManagePairing"),
    readOnlyNotice: read("readOnlyNotice"),
    inventoryReady: read("inventoryReady"),
    inventoryPending: read("inventoryPending"),
    inventorySaving: read("inventorySaving"),
    nodes: read("nodes"),
    nodesLoading: read("nodesLoading"),
    nodesLoadError: read("nodesLoadError"),
    devicesList: read("devicesList"),
    devicesLoading: signal(false).asReadonly(),
    devicesError: read("devicesError"),
    devicesLoadError: read("devicesLoadError"),
    lastError: read("lastError"),
    execApprovals: approvals,
    configLoading: read("configLoading"),
    configForm: read("configForm"),
    configFormMode: read("configFormMode"),
    configError: read("configError"),
    canBindNodes: computed(() => props().canAdmin && props().configFormMode !== "raw"),
    canEditSsh: read("canEditSsh"),
    sshRemoveErrors: read("sshRemoveErrors"),
    pendingRequests: computed(() =>
      listPendingRequests({
        devicesList: props().devicesList,
        nodes: props().nodes,
        decidingRequestIds: new Set(props().deciding),
      }),
    ),
    inventory: computed(() =>
      describeInventory({
        paired: props().devicesList?.paired ?? [],
        nodes: props().nodes,
        presence: props().presence,
        gatewayVersion: props().gatewayVersion,
        systemInfo: props().systemInfo,
        desktopEnvironments: props().desktopEnvironments,
        savedConfig: props().canAdmin ? props().savedConfig : null,
      }),
    ),
    bindings: computed(() => resolveNodeBindings(props().configForm, props().nodes)),
    execPolicy: computed(() =>
      resolveExecApprovals({
        approvals: approvals(),
        target: props().target,
        nodes: props().nodes,
        config: props().configForm,
        savedConfig: props().savedConfig,
        connected: props().connected,
        canAdmin: props().canAdmin,
      }),
    ),
  };
  return { store, actions, props };
}

export async function mountDevicesView(
  overrides: Partial<DevicesViewProps> = {},
  { open = true }: { open?: boolean } = {},
) {
  const { store, actions, props } = createFakeStore(overrides);
  const navigate = vi.fn(async () => true);
  TestBed.configureTestingModule({
    providers: [
      { provide: DevicesPageStore, useValue: store },
      {
        provide: NavigationService,
        useValue: {
          basePath: props().basePath,
          location: computed(() => parseLocation(`/settings/devices${props().hash}`)),
          href: (routeId: string) => `${props().basePath}/${routeId}`,
          navigate,
        },
      },
    ],
  });
  const fixture = await render(DevicesView);
  const element: HTMLElement = fixture.nativeElement;
  if (open) {
    await openAll(fixture);
  }
  return {
    element,
    actions,
    navigate,
    fixture,
    async update(next: Partial<DevicesViewProps>, openRows = true) {
      props.update((current) => ({ ...current, ...next }));
      await fixture.whenStable();
      if (openRows) {
        await openAll(fixture);
      }
    },
    openAll: () => openAll(fixture),
  };
}

export async function render<T>(component: Type<T>): Promise<ComponentFixture<T>> {
  const fixture = TestBed.createComponent(component);
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
  return fixture;
}

/** Opens every row, also the ones inside rows. */
async function openAll(fixture: ComponentFixture<unknown>): Promise<void> {
  const root: HTMLElement = fixture.nativeElement;
  for (;;) {
    const closed = root.querySelectorAll<HTMLDetailsElement>("details.device-entry:not([open])");
    if (closed.length === 0) {
      return;
    }
    for (const row of closed) {
      toggle(row, true);
    }
    await fixture.whenStable();
  }
}

export function toggle(row: HTMLDetailsElement, open: boolean): void {
  row.open = open;
  row.dispatchEvent(new Event("toggle"));
}

export type CarbonButton = HTMLElementTagNameMap["cds-button"];

export function section(root: ParentNode, heading: string): HTMLElement {
  const found = [...root.querySelectorAll<HTMLElement>(".settings-section")].find((candidate) =>
    candidate.querySelector(".settings-section__heading")?.textContent?.trim().startsWith(heading),
  );
  if (!found) {
    throw new Error(`There is no section "${heading}".`);
  }
  return found;
}

/** The row with this title: the whole entry when it can be opened. */
export function settingsRow(root: ParentNode, title: string): HTMLElement {
  const row = [...root.querySelectorAll<HTMLElement>(".settings-row")].find(
    (candidate) => candidate.querySelector(".settings-row__title")?.textContent?.trim() === title,
  );
  if (!row) {
    throw new Error(`There is no row "${title}".`);
  }
  return row.matches(".device-entry__summary")
    ? (row.closest<HTMLElement>(".device-entry") ?? row)
    : row;
}

export function action(root: ParentNode, name: string): CarbonButton {
  const button = root.querySelector<CarbonButton>(`[data-device-action="${name}"]`);
  if (!button) {
    throw new Error(`There is no action "${name}".`);
  }
  return button;
}

export function button(root: ParentNode, label: string): CarbonButton {
  const found = buttons(root).find((candidate) => name(candidate) === label);
  if (!found) {
    throw new Error(`There is no button "${label}".`);
  }
  return found;
}

export const buttons = (root: ParentNode) => [...root.querySelectorAll("cds-button")];

/** What a screen reader says: a hidden text beside the visible one replaces it. */
export function name(control: Element): string {
  return (control.querySelector(".sr-only") ?? control).textContent?.trim() ?? "";
}

export function statuses(root: ParentNode, text: string): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(".settings-status")].filter(
    (status) => status.textContent?.trim() === text,
  );
}

export function texts(root: ParentNode, selector: string): string[] {
  return [...root.querySelectorAll(selector)].map((element) => clean(element));
}

export function clean(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/gu, " ").trim() ?? "";
}

/** A list of Carbon by the values of our options, which Carbon does not know. */
export function choice(root: ParentNode, title: string) {
  const list = settingsRow(root, title).querySelector("cds-select");
  if (!list) {
    throw new Error(`The row "${title}" has no list.`);
  }
  const items = () => [...list.querySelectorAll("cds-select-item")];
  const selected = () => items().find((item) => item.value === list.value);
  return {
    list,
    items,
    value: () => selected()?.dataset["value"],
    label: () => clean(selected()),
    selected,
    async choose(value: string, fixture: ComponentFixture<unknown>) {
      const item = items().find((candidate) => candidate.dataset["value"] === value);
      if (!item) {
        throw new Error(`"${title}" does not offer "${value}".`);
      }
      list.value = item.value;
      list.dispatchEvent(
        new CustomEvent("cds-select-selected", { bubbles: true, detail: { value: item.value } }),
      );
      await fixture.whenStable();
    },
  };
}
