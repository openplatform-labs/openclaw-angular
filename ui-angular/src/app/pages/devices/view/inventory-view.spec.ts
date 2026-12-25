import { describe, expect, it, vi } from "vitest";
import { createOfflineDeviceNode } from "@ui/test-helpers/devices-fixtures.ts";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import {
  action,
  button,
  buttons,
  clean,
  mountDevicesView,
  name,
  section,
  settingsRow,
  statuses,
  texts,
  toggle,
  type DevicesViewProps,
} from "./testing/devices-view-fixture";

prepareJsdomForCarbon();

const PENDING = "Pending approval";
const PAIRED = "Paired devices";

const facts = (row: ParentNode) =>
  Object.fromEntries(
    [...row.querySelectorAll(".device-fact")].map((fact) => [
      clean(fact.querySelector("dt")),
      clean(fact.querySelector("dd")),
    ]),
  );

const pendingDevice = (requestId: string, displayName: string) => ({
  requestId,
  deviceId: `${requestId}-device`,
  displayName,
  role: "operator",
  scopes: ["operator.read"],
  ts: Date.now(),
});

describe("devices that ask", () => {
  it.each([
    {
      why: "matches the id after trimming it",
      pending: { deviceId: " device-1 ", scopes: ["operator.admin", "operator.read"] },
      pairedKey: undefined,
      summary: /^Access change needs approval requested /u,
      approved: "Roles: operator Scopes: operator.read",
    },
    {
      why: "does not compare with a device that has another key",
      pending: { deviceId: "device-1", publicKey: "new-key", scopes: ["operator.admin"] },
      pairedKey: "old-key",
      summary: /^New device pairing request requested /u,
      approved: undefined,
    },
  ])("say what they want and what they have: $why", async (example) => {
    const { element } = await mountDevicesView({
      devicesList: {
        pending: [
          {
            requestId: "req-1",
            displayName: "Device One",
            role: "operator",
            ts: Date.now(),
            ...example.pending,
          },
        ],
        paired: [
          {
            deviceId: "device-1",
            publicKey: example.pairedKey,
            displayName: "Device One",
            roles: ["operator"],
            scopes: ["operator.read"],
          },
        ],
      },
    });
    const row = settingsRow(section(element, PENDING), "Device One");
    expect(clean(row.querySelector(".device-entry__meta"))).toMatch(example.summary);
    expect(facts(row)["Requested access"]).toBe(
      "Roles: operator Scopes: operator.admin, operator.read, operator.write",
    );
    expect(facts(row)["Approved access"]).toBe(example.approved);
  });

  it.each([
    [undefined, "key", "key", "Studio workstation"],
    ["Reported now", "key", "key", "Reported now"],
    [undefined, "new-key", "key", "device-1"],
    [undefined, undefined, "key", "device-1"],
    [undefined, "key", undefined, "device-1"],
  ])(
    "are named by the request or a verified pairing (%s, %s, %s)",
    async (displayName, requestKey, pairedKey, expected) => {
      const { element, actions } = await mountDevicesView({
        devicesList: {
          pending: [
            { deviceId: "device-1", requestId: "req-1", displayName, publicKey: requestKey },
          ],
          paired: [
            { deviceId: "device-1", operatorLabel: "Studio workstation", publicKey: pairedKey },
          ],
        },
      });
      const row = settingsRow(section(element, PENDING), expected);
      expect(name(action(row, "approve"))).toBe(`Approve ${expected}`);
      expect(name(action(row, "reject"))).toBe(`Reject ${expected}`);
      expect(row.querySelector(".device-fact__id")?.textContent).toContain("device-1");
      action(row, "approve").click();
      expect(actions.approveDevice).toHaveBeenCalledExactlyOnceWith("req-1");
      action(row, "reject").click();
      expect(actions.rejectDevice).toHaveBeenCalledExactlyOnceWith("req-1");
    },
  );

  it("show all roles when there is no single one", async () => {
    const { element } = await mountDevicesView({
      devicesList: {
        pending: [
          {
            requestId: "req-2",
            deviceId: "device-2",
            roles: ["node", "operator"],
            scopes: ["operator.read"],
            ts: Date.now(),
          },
        ],
        paired: [],
      },
    });
    expect(facts(section(element, PENDING))["Requested access"]).toBe(
      "Roles: node, operator Scopes: operator.read",
    );
  });

  it("wait alone while their own decision runs", async () => {
    const { element } = await mountDevicesView({
      devicesList: {
        pending: [pendingDevice("req-1", "Device One"), pendingDevice("req-2", "Device Two")],
        paired: [],
      },
      deciding: ["req-1"],
    });
    expect(
      buttons(section(element, PENDING)).map((control) => [name(control), control.disabled]),
    ).toEqual([
      ["Approve Device One", true],
      ["Reject Device One", true],
      ["Approve Device Two", false],
      ["Reject Device Two", false],
    ]);
  });

  it("show who asks and for what without opening anything", async () => {
    const { element } = await mountDevicesView({
      devicesList: {
        pending: [{ ...pendingDevice("req-1", "Device One"), remoteIp: "192.168.1.20" }],
        paired: [],
      },
    });
    const row = section(element, PENDING).querySelector(".device-entry");
    expect(row?.tagName).toBe("DIV");
    expect(row?.querySelector("details")).toBeNull();
    expect(row?.querySelector(".device-entry__meta")?.textContent).toContain("192.168.1.20");
    expect(row?.querySelector("dd[title='req-1-device']")?.textContent).toContain("req-1-device");
  });

  it("stand in one list with nodes, which tell what they declare", async () => {
    const { element, actions } = await mountDevicesView({
      devicesList: {
        pending: [{ requestId: "req-1", deviceId: "device-1", displayName: "Device One" }],
        paired: [],
      },
      nodes: [
        {
          nodeId: "node-pending",
          displayName: "clawmac",
          paired: true,
          connected: true,
          approvalState: "pending-reapproval",
          pendingRequestId: "node-req-1",
          pendingDeclaredCaps: ["screen"],
          pendingDeclaredCommands: ["screen.snapshot"],
          pendingDeclaredPermissions: { screenRecording: true, accessibility: true, camera: false },
        },
      ],
      deciding: ["other"],
    });
    const requests = section(element, PENDING);
    expect(clean(requests.querySelector(".settings-count"))).toBe("2");
    const row = settingsRow(requests, "clawmac");
    expect(facts(row)).toMatchObject({
      Capabilities: "Screen",
      Permissions: "accessibility, screenRecording",
    });
    expect(row.textContent).toContain("screen.snapshot");
    button(row, "Approve clawmac").click();
    button(row, "Reject clawmac").click();
    expect(actions.approveNode).toHaveBeenCalledExactlyOnceWith("node-req-1");
    expect(actions.rejectNode).toHaveBeenCalledExactlyOnceWith("node-req-1");

    const entry = settingsRow(section(element, PAIRED), "clawmac");
    expect(statuses(entry, "Approval needed")).toHaveLength(1);
    expect(entry.querySelector('[data-device-action="approve"]')).toBeNull();
  });
});

describe("the device list", () => {
  it.each(["gateway", "node:studio"])("opens the desktop of %s in a window", async (id) => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { element } = await mountDevicesView({
      basePath: "/ui",
      presence: [{ host: "This computer", mode: "gateway", ts: 1000 }],
      nodes: [{ nodeId: "studio", displayName: "Studio", paired: true, connected: true }],
      desktopEnvironments: [{ id, type: "host", status: "available", desktop: true }],
    });
    expect(element.querySelectorAll(".device-entry__desktop")).toHaveLength(1);
    action(settingsRow(element, id === "gateway" ? "This computer" : "Studio"), "desktop").click();
    expect(open).toHaveBeenCalledOnce();
    const url = new URL(String(open.mock.calls[0]![0]), window.location.href);
    expect(url.pathname).toMatch(/^\/ui\//u);
    expect(decodeURIComponent(url.href)).toContain(id);
    open.mockRestore();
  });

  it("does not take a command for a desktop", async () => {
    const { element } = await mountDevicesView({
      nodes: [
        { nodeId: "studio", displayName: "Studio", paired: true, commands: ["desktop.stream"] },
      ],
      desktopEnvironments: [
        { id: "node:studio", type: "node", status: "available", desktop: undefined },
        { id: "node:other", type: "node", status: "available", desktop: true },
      ],
    });
    const row = settingsRow(element, "Studio");
    expect(row.querySelector(".device-entry__desktop")).toBeNull();
    expect(facts(row)["Desktop"]).toContain("pending desktop access request");
    expect(facts(row)["Commands"]).toContain("desktop.stream");
  });

  it("has one row for a machine, with older pairings inside", async () => {
    const paired = { displayName: "MacBook", roles: ["operator", "node"] };
    const { element, actions } = await mountDevicesView({
      devicesList: {
        pending: [],
        paired: [
          { ...paired, deviceId: "mac-new", lastSeenAtMs: 3_000 },
          { ...paired, deviceId: "mac-old", approvedVia: "silent", lastSeenAtMs: 1_000 },
        ],
      },
      nodes: [{ nodeId: "mac-new", displayName: "MacBook", connected: true, paired: true }],
    });
    const list = section(element, PAIRED);
    expect(texts(list, ".settings-row__title")).toEqual(["MacBook", "MacBook"]);
    const older = list.querySelector(
      "details.device-entry > .device-entry__body .device-group__dups",
    );
    expect(older?.textContent).toContain("1 older pairing");
    expect(older?.textContent).toContain("mac-old");
    button(list, "Clean up 1 stale").click();
    expect(actions.removeStaleEntries).toHaveBeenCalledExactlyOnceWith([
      expect.objectContaining({ id: "mac-old" }),
    ]);
  });

  it("keeps a row, and its actions, with its device when the order changes", async () => {
    const kitchen = { deviceId: "kitchen", displayName: "iPad", lastSeenAtMs: 2_000 };
    const list = (lastSeenAtMs: number): Partial<DevicesViewProps> => ({
      devicesList: {
        pending: [],
        paired: [
          { ...kitchen, connected: true },
          { ...kitchen, connected: true, deviceId: "studio", lastSeenAtMs },
        ],
      },
    });
    const { element, actions, update } = await mountDevicesView(list(1_000));
    const rows = () => [...element.querySelectorAll<HTMLElement>("details[data-device-id]")];
    expect(rows().map((row) => row.dataset["deviceId"])).toEqual(["kitchen", "studio"]);
    const studio = action(rows()[1]!, "editAlias");
    await update(list(3_000), false);
    expect(rows().map((row) => row.dataset["deviceId"])).toEqual(["studio", "kitchen"]);
    expect(action(rows()[0]!, "editAlias")).toBe(studio);
    rows().forEach((row) => action(row, "editAlias").click());
    expect(actions.editAlias.mock.calls.map(([device]) => device.id)).toEqual([
      "studio",
      "kitchen",
    ]);
  });

  it("removes and renames a device, with the alias that it has", async () => {
    const { element, actions } = await mountDevicesView({
      devicesList: {
        pending: [],
        paired: [
          {
            deviceId: "alias-device",
            displayName: "LIN-5F196050F5D",
            operatorLabel: "Office node",
            roles: ["operator"],
          },
          { deviceId: "plain-device", displayName: "Fresh laptop", roles: ["operator"] },
        ],
      },
    });
    const row = settingsRow(element, "Fresh laptop");
    expect(row.querySelector("summary [data-device-action]")).toBeNull();
    expect(action(row, "remove").kind).toBe("danger-tertiary");
    action(row, "remove").click();
    expect(actions.removeEntry).toHaveBeenCalledExactlyOnceWith({
      id: "plain-device",
      name: "Fresh laptop",
      removeNode: false,
      removeDevice: true,
    });
    action(settingsRow(element, "Office node"), "editAlias").click();
    action(row, "editAlias").click();
    expect(actions.editAlias.mock.calls).toEqual([
      [{ id: "alias-device", name: "Office node", operatorLabel: "Office node" }],
      [{ id: "plain-device", name: "Fresh laptop", operatorLabel: undefined }],
    ]);
  });

  it("goes on to the next row when the one with the focus is removed", async () => {
    const paired = ["One", "Two", "Three"].map((displayName) => ({
      deviceId: displayName.toLowerCase(),
      displayName,
      roles: ["operator"],
    }));
    const { element, actions, update } = await mountDevicesView({
      devicesList: { pending: [], paired },
    });
    const summary = (label: string) => settingsRow(element, label).querySelector("summary");
    const remaining = () => texts(element, "summary .settings-row__title").slice(-2);
    const [, middle] = texts(element, "summary .settings-row__title").slice(-3);
    actions.removeEntry.mockImplementationOnce(() =>
      update({
        devicesList: {
          pending: [],
          paired: paired.filter(({ displayName }) => displayName !== middle),
        },
      }),
    );
    const remove = action(settingsRow(element, middle!), "remove");
    remove.focus();
    remove.click();
    await vi.waitFor(() => expect(remaining()).not.toContain(middle));
    await vi.waitFor(() => expect(document.activeElement).toBe(summary(remaining().at(-1)!)));
    // Declined: the row and the focus stay.
    const last = action(settingsRow(element, remaining().at(-1)!), "remove");
    last.focus();
    const { activeElement } = document;
    last.click();
    await update({});
    expect(document.activeElement).toBe(activeElement);
  });

  it("keeps an open row and the focus in it when somebody asks for access", async () => {
    const node = { nodeId: "node-one", displayName: "Node One", paired: true, connected: true };
    const { element, update } = await mountDevicesView({ nodes: [node] });
    const row = settingsRow(element, "Node One") as HTMLDetailsElement;
    const copy = row.querySelector<HTMLButtonElement>('button[aria-label="Copy device ID"]')!;
    copy.focus();
    await update({
      nodes: [{ ...node, approvalState: "pending-reapproval", pendingRequestId: "request-new" }],
    });
    expect(section(element, PENDING).textContent).toContain("Node One");
    expect(settingsRow(section(element, PAIRED), "Node One")).toBe(row);
    expect(row.open).toBe(true);
    expect(document.activeElement).toBe(copy);
  });

  it("keeps the warnings in place while their text changes", async () => {
    const node = {
      nodeId: "node-one",
      displayName: "Node One",
      paired: true,
      connected: false,
      platform: "win32",
      coreVersion: "2026.10.29",
      workerBundle: { status: "missing" as const },
    };
    const { element, update } = await mountDevicesView({
      gatewayVersion: "2026.10.30",
      nodes: [node],
    });
    const row = settingsRow(element, "Node One");
    const badges = () => [...row.querySelectorAll(".device-entry__alerts > span")];
    const explained = row.querySelector(".device-entry__facts > .device-fact")!;
    const [version] = badges();
    expect(badges()).toHaveLength(3);

    await update({ nodes: [{ ...node }], gatewayVersion: "2026.11.1" });
    expect(badges()[0]).toBe(version);
    expect(version!.getAttribute("title")).toContain("2026.11.1");
    expect(explained.textContent).toContain("2026.11.1");
    await update({ gatewayVersion: "2026.10.29" });
    expect(badges()).toHaveLength(2);
    expect(version!.isConnected).toBe(false);
  });

  it.each([true, false])("says on the button if the ID was copied (%s)", async (succeeds) => {
    const writeText = vi.fn(async () => {
      if (!succeeds) {
        throw new Error("Denied");
      }
    });
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const { element } = await mountDevicesView({
      canManagePairing: false,
      devicesList: {
        pending: [],
        paired: [{ deviceId: "copy-device-id", displayName: "Copy device", roles: ["operator"] }],
      },
    });
    const copy = settingsRow(element, "Copy device").querySelector<HTMLButtonElement>(
      'button[aria-label="Copy device ID"]',
    )!;
    expect(copy.disabled).toBe(false);
    copy.click();
    await vi.waitFor(() => expect(copy.dataset["copyState"]).toBe(succeeds ? "copied" : "error"));
    expect(writeText).toHaveBeenCalledExactlyOnceWith("copy-device-id");
    vi.unstubAllGlobals();
  });

  it("is quiet about installed device software and warns when it is missing", async () => {
    const { element } = await mountDevicesView({
      nodes: [
        {
          nodeId: "node-installed",
          displayName: "Installed Mac",
          connected: true,
          paired: true,
          workerSlots: { total: 2, available: 1 },
          workerBundle: { status: "installed", version: "2026.8.9" },
        },
        {
          nodeId: "node-missing",
          displayName: "Missing Mac",
          connected: true,
          paired: true,
          workerBundle: { status: "missing" },
        },
      ],
    });
    const installed = settingsRow(element, "Installed Mac");
    expect(facts(installed)["Version"]).toBe("Device software 2026.8.9");
    expect(installed.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe(
      "1 of 2 slots busy",
    );
    expect(installed.querySelector("summary")?.textContent).not.toContain("Device software");
    expect(statuses(installed, "Connected")).toHaveLength(1);

    const missing = settingsRow(element, "Missing Mac");
    const [badge] = statuses(missing, "Device software missing");
    const detail =
      "Required device software is missing. Start a new session on this device to reinstall it.";
    expect(badge?.closest("[title]")?.getAttribute("title")).toBe(detail);
    expect(facts(missing)["Device software missing"]).toBe(detail);
  });

  it("shows what an offline node was like, and that its device is gone", async () => {
    const { element } = await mountDevicesView({
      devicesList: {
        pending: [],
        paired: [
          {
            deviceId: "windows-mixed",
            displayName: "Mixed-role Windows",
            platform: "Windows 11",
            roles: ["operator", "node"],
            connected: true,
          },
        ],
      },
      nodes: [
        {
          nodeId: "windows-mixed",
          displayName: "Mixed-role Windows",
          platform: "Windows 11",
          connected: false,
          paired: true,
          workerSlots: { total: 8, available: 0 },
          hostStats: createOfflineDeviceNode().hostStats,
        },
      ],
    });
    const row = settingsRow(element, "Mixed-role Windows");
    expect(row.querySelector(".device-capacity [role=img]")?.getAttribute("aria-label")).toBe(
      "Couldn’t load device capacity. Try again.",
    );
    expect(row.querySelectorAll('.device-resource [data-tone="stale"]')).toHaveLength(3);
    expect(texts(row, ".device-resource__note")).toEqual([expect.stringContaining("27d ago")]);
    expect(row.querySelectorAll(".device-capacity .filled")).toHaveLength(0);
    expect(texts(row, ".settings-status").toSorted()).toEqual([
      "Disconnected",
      "Manual wake required",
    ]);
  });

  it("says that a host without slots runs Codex", async () => {
    const { element } = await mountDevicesView({
      nodes: [
        {
          nodeId: "exec",
          displayName: "Exec host",
          connected: true,
          paired: true,
          caps: ["codex.exec-server"],
          commands: [],
        },
      ],
    });
    const row = settingsRow(element, "Exec host");
    expect(facts(row)["Capacity"]).toBe("Codex exec");
    expect(row.querySelector("app-capacity-meter")).toBeNull();
  });

  it("rotates and revokes tokens in the open row", async () => {
    const { element, actions } = await mountDevicesView({
      devicesList: {
        pending: [],
        paired: [
          {
            deviceId: "device-1",
            displayName: "Device One",
            roles: ["operator"],
            scopes: ["operator.read"],
            tokens: [
              { role: "operator", scopes: ["operator.read"], createdAtMs: Date.now() },
              { role: "node", scopes: [], createdAtMs: Date.now(), revokedAtMs: Date.now() },
            ],
          },
        ],
      },
    });
    const row = settingsRow(element, "Device One");
    expect(row.querySelector("dd[title='device-1']")?.textContent).toContain("device-1");
    expect(Object.keys(facts(row))).not.toContain("Scopes");
    const [active, revoked] = row.querySelectorAll<HTMLElement>(".device-token");
    expect(clean(active!.querySelector(".device-token__role"))).toBe("Access token");
    expect(active!.querySelector("details")?.textContent).toContain("operator.read");
    expect(active!.textContent).not.toContain("Revoked");
    expect(clean(revoked!.querySelector(".device-token__role"))).toBe("Device token");
    expect(
      revoked!.querySelector(".device-token__text > .device-entry__meta")?.textContent,
    ).toContain("Revoked");
    expect(revoked!.querySelector("details")?.open).toBe(false);
    expect(buttons(revoked!).map(name)).toEqual(["Rotate"]);
    const device = { id: "device-1", name: "Device One" };
    button(active!, "Rotate").click();
    expect(actions.rotateToken).toHaveBeenCalledExactlyOnceWith(device, "operator");
    button(active!, "Revoke").click();
    expect(actions.revokeToken).toHaveBeenCalledExactlyOnceWith(device, "operator");
  });

  it("leads to the Access page for a browser of OpenClaw ID instead of removing it", async () => {
    const { element, navigate } = await mountDevicesView({
      devicesList: {
        pending: [],
        paired: [
          {
            deviceId: "ocid-browser",
            displayName: "Remote browser",
            roles: ["operator"],
            managedBy: "openclaw-id",
            tokens: [{ role: "operator", scopes: ["operator.read"], createdAtMs: Date.now() }],
          },
        ],
      },
    });
    const row = settingsRow(element, "Remote browser");
    expect(buttons(row).map(name)).toEqual(["Edit alias", "Rotate"]);
    expect(row.textContent).toContain("Manage people on the Access page");
    const link = row.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("/access");
    link.click();
    expect(navigate).toHaveBeenCalledExactlyOnceWith("access");
  });

  it("shows roles and scopes that no token has", async () => {
    const { element } = await mountDevicesView({
      devicesList: {
        pending: [],
        paired: [
          {
            deviceId: "device-1",
            displayName: "Device One",
            roles: ["operator"],
            scopes: ["operator.read"],
          },
        ],
      },
    });
    expect(facts(settingsRow(element, "Device One"))).toMatchObject({
      Roles: "Show details operator",
      Scopes: "Show details operator.read",
    });
  });

  it("explains only in the open row how to stop commands, for each kind of client", async () => {
    const clients = [
      {
        displayName: "CLI device",
        clientId: "node-host",
        instructions: /openclaw node stop, openclaw update, then openclaw node start.*npx/u,
        docs: "https://docs.openclaw.ai/install/updating/automatic-updates#update-a-node-by-hand",
      },
      {
        displayName: "Mac app device",
        clientId: "openclaw-macos",
        instructions: /Check for Updates.*Reopen/u,
        docs: "https://docs.openclaw.ai/platforms/macos#updates",
      },
      {
        displayName: "Unknown device",
        clientId: undefined,
        instructions: /Update OpenClaw on this device, then reconnect it/u,
        docs: "https://docs.openclaw.ai/install/updating",
      },
    ];
    const node = { connected: true, paired: true, sessionHost: true };
    const { element, openAll } = await mountDevicesView(
      {
        nodes: [
          ...clients.map(({ displayName, clientId }) => ({
            ...node,
            nodeId: displayName,
            displayName,
            clientId,
            platform: "darwin",
            workerHost: { requesterProcessStop: false },
          })),
          {
            ...node,
            nodeId: "new",
            displayName: "New node",
            workerHost: { requesterProcessStop: true },
          },
        ],
      },
      { open: false },
    );
    const badge = "Can’t confirm command stops";
    const detail =
      "If someone loses access, this device can’t confirm that their background commands have stopped.";
    for (const { displayName } of clients) {
      const row = settingsRow(element, displayName);
      const warning = row.querySelector("summary .device-entry__alerts [title]");
      expect(warning?.textContent).toContain(badge);
      expect(warning?.getAttribute("title")).toBe(detail);
      expect(row.querySelector(".device-entry__facts")).toBeNull();
    }
    await openAll();
    for (const { displayName, instructions, docs } of clients) {
      const row = settingsRow(element, displayName);
      expect(facts(row)[badge]).toContain(detail);
      expect(facts(row)[badge]).toMatch(instructions);
      expect(row.querySelector<HTMLElementTagNameMap["cds-link"]>("dd cds-link")?.href).toBe(docs);
    }
    expect(settingsRow(element, "New node").textContent).not.toContain(badge);
  });

  it("draws a body when the row is opened, and keeps it", async () => {
    const node = {
      nodeId: "node-one",
      displayName: "Node One",
      paired: true,
      connected: true,
      commands: ["system.run"],
      caps: ["browser", "codex-cli-session-source", "file", "browser", "codex-cli-sessions"],
    };
    const { element, update, fixture } = await mountDevicesView({ nodes: [node] }, { open: false });
    const row = settingsRow(element, "Node One") as HTMLDetailsElement;
    expect(row.querySelector(".device-entry__body")).toBeNull();
    const offline = { ...node, connected: false };
    await update({ canManagePairing: false, nodes: [offline] }, false);
    expect(settingsRow(element, "Node One")).toBe(row);
    expect(row.querySelector("summary")?.textContent).toContain("Disconnected");
    expect(row.querySelector(".device-entry__body")).toBeNull();

    // As a link to a setting does. The toggle event only comes later.
    row.open = true;
    await vi.waitFor(() => expect(row.querySelector(".device-entry__body")).not.toBeNull());
    const body = row.querySelector(".device-entry__body")!;
    const capabilities = () => clean(body.querySelector(".device-capabilities"));
    expect(capabilities()).toBe("Browser, Files, 1 runtime");
    expect(action(row, "remove").disabled).toBe(true);
    const nested = body.querySelector("details")!;
    nested.open = true;
    toggle(row, false);
    await fixture.whenStable();
    await update(
      {
        nodes: [{ ...offline, caps: ["pi-sessions", "claude-sessions"] }],
        canManagePairing: true,
      },
      false,
    );
    toggle(row, true);
    await fixture.whenStable();
    expect(row.querySelector(".device-entry__body")).toBe(body);
    expect(nested.open).toBe(true);
    expect(capabilities()).toBe("2 runtimes");
    expect(action(row, "remove").disabled).toBe(false);
  });

  it("lists who is connected without being paired", async () => {
    const { element } = await mountDevicesView({
      presence: [
        { instanceId: "tab", host: "kiosk", mode: "webchat", platform: "linux", ts: 1_000 },
      ],
    });
    const row = settingsRow(section(element, "Connected without pairing"), "kiosk");
    expect(row.textContent).toContain("Linux");
    expect(row.querySelector("app-copy-button")).toBeNull();
  });
});

describe("SSH machines", () => {
  const savedConfig = {
    gateway: { nodes: { ssh: { Lab: { host: "lab.test", user: "ada", port: 2222 } } } },
  };
  const nodes = [{ nodeId: "ssh:Lab", displayName: "Lab", commands: ["system.run"] }];
  const machine = { name: "Lab", host: "lab.test", user: "ada", port: 2222 };

  it("are edited and removed in their row", async () => {
    const { element, actions, update } = await mountDevicesView({ nodes, savedConfig });
    const row = settingsRow(section(element, "Paired devices and SSH machines"), "Lab");
    expect(row.querySelector("summary")?.id).toBe("gateway.nodes.ssh.Lab");
    expect(clean(row.querySelector("summary .device-entry__meta"))).toBe("SSH · ada@lab.test:2222");
    action(row, "editSsh").click();
    expect(actions.editSsh).toHaveBeenCalledExactlyOnceWith(machine);
    action(row, "removeSsh").click();
    expect(actions.removeSsh).toHaveBeenCalledExactlyOnceWith(machine);
    await update({ sshRemoveErrors: new Map([["Lab", "Removal failed"]]) });
    expect(clean(row.querySelector('[role="alert"]'))).toBe("Removal failed");
  });

  it("hide their address and actions without admin access", async () => {
    const { element } = await mountDevicesView({ nodes, savedConfig, canAdmin: false });
    const row = settingsRow(element, "Lab");
    expect(clean(row.querySelector("summary .device-entry__meta"))).toBe("SSH");
    expect(buttons(row)).toEqual([]);
  });
});

describe("the page", () => {
  it("waits for the first inventory, then shows every failure and an empty list", async () => {
    const { element, update } = await mountDevicesView({ inventoryReady: false });
    expect(element.querySelector("app-settings-skeleton")).not.toBeNull();
    expect(element.querySelector(".settings-section")).toBeNull();
    await update({
      inventoryReady: true,
      devicesError: "Device list unavailable",
      lastError: "Node list unavailable",
    });
    expect(texts(element, 'app-inline-alert[role="alert"]')).toEqual([
      "Device list unavailable",
      "Node list unavailable",
    ]);
    expect(section(element, PAIRED).textContent).toContain("No paired devices yet.");
  });

  it("says that nothing is loaded only after the read", async () => {
    const { element, update } = await mountDevicesView({
      devicesList: null,
      inventoryPending: true,
    });
    const list = section(element, PAIRED);
    expect(list.querySelector("app-settings-skeleton")).not.toBeNull();
    await update({ connected: false, inventoryPending: false });
    expect(list.querySelector("app-settings-skeleton, app-settings-empty")).toBeNull();
    await update({ connected: true });
    expect(list.querySelector("app-settings-empty")).not.toBeNull();
  });

  it("locks every change and tells why when it may only be read", async () => {
    const { element } = await mountDevicesView({
      canManagePairing: false,
      canAdmin: false,
      readOnlyNotice: "You can view devices, but only admins can change them.",
      nodes: [
        {
          nodeId: "node-pending",
          displayName: "Pending node",
          paired: true,
          approvalState: "pending-reapproval",
          pendingRequestId: "node-request",
        },
      ],
      devicesList: {
        pending: [pendingDevice("request-1", "Pending device")],
        paired: [
          {
            deviceId: "device-1",
            displayName: "Device One",
            roles: ["operator"],
            tokens: [{ role: "operator", scopes: ["operator.read"], createdAtMs: Date.now() }],
          },
        ],
      },
      configForm: { agents: { entries: { main: {} } } },
    });
    expect(texts(element, 'app-inline-alert[role="note"]')).toHaveLength(1);
    expect(buttons(element).filter((control) => !control.disabled)).toEqual([]);
    const row = settingsRow(element, "Device One");
    for (const id of ["remove", "editAlias"]) {
      expect(action(row, id).title).toContain("Admin access required");
    }
    expect(element.textContent).not.toContain("Command approvals");
  });
});
