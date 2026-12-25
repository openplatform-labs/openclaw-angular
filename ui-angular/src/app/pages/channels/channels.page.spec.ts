import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { ChannelsPairingListResult, ChannelsStatusSnapshot } from "@ui/api/types.ts";
import type { JsonSchema } from "@ui/components/config-form.shared.ts";
import { i18n } from "@ui/i18n/index.ts";
import { pairingRequest, pairingSnapshot } from "@ui/pages/channels/pairing.test-support.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { button, installDialogDom, openModals } from "../../shared/dialogs/testing/dialog-dom";
import { ROUTE_PAGE, type RoutePageSource } from "../../shell/outlet/route-page";
import {
  createPageFixture,
  eventually,
  type Handlers,
  type PageFixture,
} from "../agents/state/testing/page-fixture";
import { installToasts } from "../agents/state/testing/page-root";
import { ChannelsPage } from "./channels.page";
import { createChannelsPageState } from "./state/channels-page-state";
import { ChannelsPageService } from "./state/channels-page.service";
import { channelSnapshot, required, text, texts } from "./testing/channels-view-fixture";

const METHODS = [
  "channels.status",
  "channels.pairing.list",
  "channels.pairing.approve",
  "channels.pairing.dismiss",
  "config.schema",
  "wizard.start",
  "wizard.next",
  "wizard.cancel",
];
const objectSchema = (properties: Record<string, JsonSchema>): JsonSchema => ({
  type: "object",
  properties,
});
const schema = objectSchema({
  channels: objectSchema({ telegram: objectSchema({ botName: { type: "string" } }) }),
});

let dom: ReturnType<typeof installDialogDom>;
let fixture: PageFixture;

beforeEach(async () => {
  await i18n.setLocale("en");
  dom = installDialogDom();
});
afterEach(() => {
  fixture.dispose();
  dom.restore();
});

const slack = (label: string, partial = false): ChannelsStatusSnapshot =>
  channelSnapshot(
    { slack: { configured: true, running: true, connected: true } },
    {
      channelLabels: { slack: label },
      partial,
      warnings: partial ? ["Slack probe unavailable"] : [],
    },
  );

async function openPage(
  options: { handlers?: Handlers; scopes?: readonly string[]; path?: string } = {},
) {
  let source: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    providers: [
      {
        provide: ROUTE_PAGE,
        useValue: {
          routeId: signal("channels"),
          location: signal({ pathname: "/channels", search: "", hash: "" }),
          presented: signal(true),
          connect: (connected: RoutePageSource) => (source = connected),
        },
      },
    ],
  });
  // The page takes its context from the running app. Here it is the one of the fixture.
  TestBed.overrideComponent(ChannelsPage, {
    set: {
      providers: [
        {
          provide: ChannelsPageService,
          useFactory: () => ({ props: createChannelsPageState(fixture.context).props }),
        },
      ],
    },
  });
  fixture = await createPageFixture({
    path: options.path ?? "/channels",
    methods: METHODS,
    scopes: options.scopes ?? ["operator.admin", "operator.read"],
    config: { channels: { telegram: { botName: "Ada" } } },
    handlers: {
      "channels.status": () =>
        channelSnapshot(
          { telegram: { configured: true, running: true } },
          { channelLabels: { telegram: "Telegram" } },
        ),
      "channels.pairing.list": () => pairingSnapshot({ commandOwnerConfigured: true }),
      "config.schema": () => ({
        schema,
        uiHints: { "channels.telegram.botName": { advanced: false } },
        version: "1",
      }),
      ...options.handlers,
    },
  });
  const page = TestBed.createComponent(ChannelsPage);
  page.componentRef.setInput("routeId", "channels");
  const root = page.nativeElement as HTMLElement;
  document.body.append(root);
  page.autoDetectChanges();
  return { root, source: () => source!, close: () => page.destroy() };
}

it("shows the channels of the gateway below its heading", async () => {
  const { root, source } = await openPage();
  await eventually(() => expect(texts(root, "button.channels-item")).toHaveLength(2));
  expect(text(root, "h1")).toBe("Channels");
  expect(required<HTMLAnchorElement>(root, ".page-subtitle [href]").href).toBe(
    "https://docs.openclaw.ai/channels",
  );
  expect(source().status()).toEqual({ kind: "ready" });
  const reads = fixture.calls("channels.status").length;
  source().reload?.();
  await eventually(() => expect(fixture.calls("channels.status").length).toBe(reads + 1));
});

it("opens the channel of the address and saves a change of its settings", async () => {
  const patched = createDeferred<unknown>();
  const { root } = await openPage({
    path: "/channels?channel=telegram",
    handlers: { "config.patch": () => patched.promise },
  });
  await eventually(() => {
    const input = root.querySelector<HTMLInputElement>('.channels-detail form input[type="text"]');
    expect(input?.value).toBe("Ada");
  });
  const input = required<HTMLInputElement>(root, '.channels-detail form input[type="text"]');
  input.value = "Grace";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await eventually(() =>
    expect(text(root, ".channels-detail__footer [role=status]")).toBe("Unsaved changes"),
  );
  required(root, ".channels-detail form").dispatchEvent(new Event("submit", { cancelable: true }));
  await eventually(() => expect(fixture.calls("config.patch")).toHaveLength(1));
  expect(fixture.calls("config.patch")[0]).toMatchObject({
    raw: JSON.stringify({ channels: { telegram: { botName: "Grace" } } }),
  });
  await eventually(() => expect(button("Save", root).getAttribute("aria-busy")).toBe("true"));
  const config = { channels: { telegram: { botName: "Grace" } } };
  fixture.setConfig(config);
  patched.resolve({ ok: true, config, hash: "hash-2" });
  await eventually(() => {
    expect(text(root, ".channels-detail__footer [role=status]")).toBe("Saved");
    expect(texts(root, ".channels-detail__decide")).toHaveLength(0);
  });
});

it.each([false, true])(
  "keeps the channels through a failure and the next attempt (loaded before: %s)",
  async (cached) => {
    const failure = createDeferred<ChannelsStatusSnapshot>();
    const recovery = createDeferred<ChannelsStatusSnapshot>();
    const answers = [failure.promise, recovery.promise];
    let loaded = !cached;
    const { root } = await openPage({
      handlers: {
        "channels.status": () => (loaded ? answers.shift() : slack("Slack", true)),
      },
    });
    const find = (selector: string) => root.querySelector(selector);
    const errors = () => texts(root, 'app-settings-page > * [role="alert"]').filter(Boolean);
    let card: HTMLButtonElement | undefined;
    if (cached) {
      await eventually(() => expect(root.textContent).toContain("Slack probe unavailable"));
      card = required<HTMLButtonElement>(root, '[data-channel-detail="slack"]');
      card.focus();
      loaded = true;
      void fixture.channels.refresh(true);
    }
    await eventually(() => {
      if (cached) {
        expect(find(".settings-control__sr-label[role='status']")).not.toBeNull();
        expect(document.activeElement).toBe(card);
      } else {
        expect(find("app-loading-state")).not.toBeNull();
        expect(find(".channels-item__detail")).toBeNull();
      }
    });
    failure.reject(new Error("Status unavailable"));
    await eventually(() => expect(root.textContent).toContain("Status unavailable"));
    const recommended = find(".channels-item__detail");
    expect(recommended).not.toBeNull();
    let dialog: Element | null = null;
    if (card) {
      expect(document.activeElement).toBe(card);
      card.click();
      await eventually(() => expect(find("openclaw-modal-dialog")).not.toBeNull());
      dialog = find("openclaw-modal-dialog");
    }
    const recovered = fixture.channels.refresh();
    await eventually(() => {
      expect(root.textContent).toContain("Status unavailable");
      expect(find("app-loading-state")).toBeNull();
      expect(find(".settings-control__sr-label[role='status']") !== null).toBe(cached);
      expect(find(".channels-item__detail")).toBe(recommended);
      expect(find("openclaw-modal-dialog")).toBe(dialog);
    });
    if (cached) expect(root.textContent).toContain("Slack probe unavailable");
    recovery.resolve(slack("Slack recovered"));
    await recovered;
    await eventually(() => {
      expect(errors()).toEqual([]);
      expect(root.textContent).not.toContain("Slack probe unavailable");
      expect(root.textContent).toContain("Slack recovered");
    });
    expect(find("openclaw-modal-dialog")).toBe(dialog);
    if (card) expect(root.contains(card)).toBe(true);
  },
);

it("keeps the people who wait when their list cannot be read again", async () => {
  const toasts = installToasts();
  const refresh = createDeferred<ChannelsPairingListResult>();
  const { root } = await openPage();
  const queue = () => required(root, "#channels-pairing-requests");
  await eventually(() => expect(queue().textContent).toContain("Alice"));
  const details = required<HTMLDetailsElement>(queue(), "details");
  const approve = button("Approve", queue());
  details.open = true;
  approve.focus();
  fixture.handlers["channels.pairing.list"] = () => refresh.promise;
  required<HTMLButtonElement>(queue(), 'button[aria-label="Refresh"]').click();
  await eventually(() =>
    expect(required(queue(), 'button[aria-label="Refresh"]').getAttribute("aria-busy")).toBe(
      "true",
    ),
  );
  refresh.reject(new Error("Pairing refresh unavailable"));
  await eventually(() => expect(toasts()).toHaveLength(1));
  expect(toasts()[0]!.message).toContain("Couldn’t refresh DM access requests");
  expect(queue().querySelector('[role="alert"]')).toBeNull();
  const updated = { ...pairingRequest, metadata: { name: "Alice Updated" } };
  fixture.handlers["channels.pairing.list"] = () => pairingSnapshot({ requests: [updated] });
  await fixture.channels.refreshPairing();
  await eventually(() => expect(details.textContent).toContain("Alice Updated"));
  expect(required(queue(), "details")).toBe(details);
  expect(details.open).toBe(true);
  expect(document.activeElement).toBe(approve);
});

it("recovers a first read that failed, and drops the answer after the access is gone", async () => {
  const toasts = installToasts();
  const failure = createDeferred<ChannelsPairingListResult>();
  const { root } = await openPage({ handlers: { "channels.pairing.list": () => failure.promise } });
  const queue = () => required(root, "#channels-pairing-requests");
  const nobody = "No channel accounts use DM access requests yet.";
  const loading = () => queue().querySelector("app-settings-skeleton");
  await eventually(() => expect(fixture.calls("channels.pairing.list")).toHaveLength(1));
  await eventually(() => expect(loading()).not.toBeNull());
  failure.reject(new Error("First read failed"));
  await eventually(() => expect(toasts()).toHaveLength(1));
  expect(toasts()[0]!.message).toContain("Couldn’t load DM access requests");
  expect(queue().textContent).not.toContain(nobody);
  const retired = createDeferred<ChannelsPairingListResult>();
  fixture.handlers["channels.pairing.list"] = () => retired.promise;
  const retry = fixture.channels.refreshPairing();
  await eventually(() => expect(loading()).not.toBeNull());
  const hello = fixture.gateway.snapshot.hello!;
  const withScopes = (...scopes: string[]) =>
    fixture.publish({ hello: { ...hello, auth: { ...hello.auth, scopes } } });
  withScopes("operator.read");
  await eventually(() => {
    expect(queue().textContent).toContain(
      "You don’t have permission to review DM access requests.",
    );
    expect(loading()).toBeNull();
  });
  retired.resolve(pairingSnapshot());
  await retry;
  await eventually(() => expect(queue().textContent).not.toContain("Alice"));
  fixture.handlers["channels.pairing.list"] = () => pairingSnapshot();
  withScopes("operator.admin", "operator.read");
  await fixture.channels.refreshPairing();
  await eventually(() => expect(queue().textContent).toContain("Alice"));
});

it("hides the people who wait as soon as the access is gone", async () => {
  const { root } = await openPage();
  const queue = () => required(root, "#channels-pairing-requests");
  await eventually(() => expect(queue().textContent).toContain("Alice"));
  const hello = fixture.gateway.snapshot.hello!;
  fixture.publish({ hello: { ...hello, auth: { ...hello.auth, scopes: ["operator.read"] } } });
  await eventually(() => {
    expect(queue().textContent).toContain(
      "You don’t have permission to review DM access requests.",
    );
    expect(queue().textContent).not.toContain("Alice");
  });
  expect(root.textContent).toContain("You can view channels, but only admins can change them.");
});

it("sets up a channel and leaves nothing behind when the page closes", async () => {
  const page = await openPage({
    handlers: {
      "channels.status": () => channelSnapshot({}, { channelLabels: { telegram: "Telegram" } }),
      "wizard.start": () => ({
        sessionId: "session",
        done: false,
        status: "running",
        step: { id: "hello", type: "note", message: "Create a bot first" },
      }),
    },
  });
  await eventually(() =>
    expect(page.root.querySelector('button[aria-label="Set up Telegram"]')).not.toBeNull(),
  );
  required(page.root, 'button[aria-label="Set up Telegram"]').click();
  await eventually(() =>
    expect(text(page.root, ".channels-wizard__output")).toBe("Create a bot first"),
  );
  expect(text(page.root, ".channels-wizard h2")).toContain("Set up Telegram");
  page.close();
  await vi.waitFor(() => expect(fixture.calls("wizard.cancel")).toHaveLength(1));
  expect(openModals()).toEqual([]);
});
