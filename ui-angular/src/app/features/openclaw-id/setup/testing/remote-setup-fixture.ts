import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { createGatewayHarness } from "@ui/app/overlays-access.test-support.ts";
import type { FormerPeople, RemoteSetupApproval } from "@ui/lib/openclaw-id/remote-setup.ts";
import type { OpenClawIdSignedIn, OpenClawIdStatusResult } from "@ui/lib/openclaw-id/types.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_GATEWAY } from "../../../../core/gateway/gateway.service";
import { button, openModals } from "../../../../shared/dialogs/testing/dialog-dom";
import { isDisabled, openClawIdPage } from "../../account/testing/dialog-fixture";
import { checkboxes, toggle } from "../../people/testing/controls";
import { showRemoteSetupDialog } from "../remote/remote-setup-dialog";
import type { RemoteSetupServices } from "../remote/remote-setup.state";

/** Test support only. The fixtures of ui/src/components/openclaw-id/remote-setup-dialog.test.tsx. */

export const hostname = "studio.example.test";
export const bindingDigest = "A".repeat(43);
export const kitCode = `OCK2-${Array.from({ length: 14 }, () => "ABCD").join("-")}`;

export const first: OpenClawIdStatusResult = {
  channel: "local_operator",
  accountSignIn: "popup",
  remoteAccessSetup: "local",
  owner: true,
  link: { linked: false },
  protocol: { active: null, offered: "v2" },
  services: {
    issuerUrl: "https://issuer.example.test",
    discoveryUrl: "https://discovery.example.test",
    loaderDomain: "example.test",
  },
  status: { state: "on" },
};
export const active: OpenClawIdStatusResult = {
  ...first,
  link: { linked: true, version: 2, clawId: "next", hostname },
  protocol: { active: "v2", offered: "v2" },
};
export const pendingSetup: OpenClawIdStatusResult = {
  ...first,
  protocol: { active: "v2", offered: "v2" },
  pendingSetup: { hostname, bindingDigest },
};

type Upgrade = NonNullable<OpenClawIdStatusResult["upgrade"]>;

export function upgrade(
  state: Upgrade["state"],
  changes: Partial<Upgrade> = {},
): OpenClawIdStatusResult {
  return {
    ...first,
    protocol: { active: "v1", offered: "v2" },
    link: { linked: true, hostname },
    upgrade: {
      state,
      hostname,
      ...(state === "failed"
        ? { reason: "Check Discovery" }
        : {
            members: [
              { accountId: "morgan", label: "Morgan", role: "operator" },
              { accountId: "sam", label: "Sam", role: "reader" },
            ],
          }),
      impact: { ownerDevices: 1, members: 2, nodes: 3, pendingInvites: 4, automations: null },
      ...changes,
    },
  };
}

export function refusal(code: string, details: Record<string, unknown> = {}) {
  return {
    code: "INVALID_REQUEST",
    details: { code, ...details },
    message: "Private server diagnostic",
  };
}
export const discoveryUnavailable = refusal("setup_refused", {
  step: "discovery_confirm",
  httpStatus: 404,
});

export function signedInAs(sub: string, seconds = 360): OpenClawIdSignedIn {
  return { sub, idToken: "fresh", email: null, name: null, exp: Date.now() / 1000 + seconds };
}

/** Everything that leaves the dialog. Each part answers as when all goes well. */
export function fakeServices() {
  return {
    signIn: vi.fn<RemoteSetupServices["signIn"]>(async () => signedInAs("owner")),
    signInOnDevice: vi.fn<RemoteSetupServices["signInOnDevice"]>(async () => null),
    requestLinkCode: vi.fn<RemoteSetupServices["requestLinkCode"]>(async () => "new-code"),
    guardAccount: vi.fn<RemoteSetupServices["guardAccount"]>(() => () => {}),
    supportsOwnerKit: vi.fn<RemoteSetupServices["supportsOwnerKit"]>(async () => true),
    prepare: vi.fn<RemoteSetupServices["prepare"]>(async () => {
      throw new Error("No setup is prepared.");
    }),
    confirm: vi.fn<RemoteSetupServices["confirm"]>(async () => true),
  };
}

/** The Gateway creates the kit; the approval is asked for later. Returns the question for it. */
export function mockPrepared(
  services: ReturnType<typeof fakeServices>,
  expiresInMs = 60_000,
  prove: RemoteSetupApproval["prove"] = async () => "proof",
) {
  const expiresAtMs = Date.now() + expiresInMs;
  const approve = vi.fn<() => Promise<RemoteSetupApproval>>(async () => ({
    bindingDigest,
    expiresAtMs,
    prove,
  }));
  services.prepare.mockResolvedValue({
    kit: kitCode,
    subject: { accountId: "owner", clawId: "next" },
    hostname,
    kitId: "KITID0123456",
    approve,
  });
  return approve;
}

export const staleApproval = (): RemoteSetupApproval => ({
  bindingDigest,
  expiresAtMs: Date.now() + 1000,
  prove: async () => "stale",
});

export function redeemed(kind: string, inviteId: string, label: string) {
  const target =
    kind === "member"
      ? { role: "member", accountId: label, label: "Laptop" }
      : { role: "node", description: { display_name: "New name" } };
  return {
    inviteId,
    kind,
    label,
    pending: { code: "ABCD-2345", request: { inviteId, target } },
    expiresAtMs: Date.now() + 60_000,
  };
}

type Invite = { inviteId: string } | ReturnType<typeof redeemed>;

/** Opens the setup on a Gateway that answers every question. `next` is its status from then on. */
export async function openRemoteSetup(
  status: OpenClawIdStatusResult,
  {
    next = active,
    people: initialPeople = null,
    services = fakeServices(),
    suspended = Promise.resolve({
      jobs: [{ id: "one", name: "Morning digest", revision: "rev1", wasEnabled: true }],
    }),
  }: {
    next?: OpenClawIdStatusResult;
    people?: FormerPeople | null;
    services?: ReturnType<typeof fakeServices>;
    suspended?: Promise<{ jobs: unknown[] }>;
  } = {},
) {
  let people = initialPeople;
  let pending: unknown = null;
  const invites: Invite[] = [];
  const request = vi.fn(
    async (method: string, params: Record<string, unknown>): Promise<unknown> => {
      const { action } = params;
      switch (method) {
        case "openclawId.enrollment.pending":
          return { pending };
        case "openclawId.enrollment.approve":
          pending = null;
          return { ok: true };
        case "openclawId.status":
          return next;
        case "openclawId.formerPeople":
          return params["dismiss"] ? null : people;
        case "openclawId.membership": {
          if (action === "list") {
            return {
              clawId: "next",
              role: "owner",
              revision: 2,
              digest: "rev",
              invites,
              roles: [{ defined: true, name: "operator", admin: false }],
            };
          }
          const inviteId = invites.length ? "two" : "one";
          invites.push({ inviteId });
          return {
            inviteId,
            url: "https://studio.example.test/join",
            version: "1",
            discoveryUrl: "https://discovery.example.test",
          };
        }
        case "cron.listSuspended":
          return suspended;
        case "cron.reauthorize":
          return { restored: [{ id: "one", enabled: true }], skipped: [] };
      }
      switch (action) {
        case "check_name":
          return { hostname, available: true };
        case "setup_cancel":
          return { cancelled: true };
        case "setup_commit":
        case "setup_resume":
          return { published: true, clawId: "next" };
        default:
          throw new Error("Unexpected call");
      }
    },
  );
  const client = createTestGatewayClient((method, params) =>
    request(method, (params ?? {}) as Record<string, unknown>),
  );
  const harness = createGatewayHarness(client);
  const page = await openClawIdPage({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: harness.gateway }],
  });
  const attempt = vi.fn<(underWay: boolean) => void>();
  const open = () =>
    showRemoteSetupDialog(
      {
        client,
        gateway: harness.gateway,
        revision: harness.gateway.connectionRevision,
        status,
        basePath: "",
        interrupted: false,
        attempt,
      },
      services,
    );
  const result = open();
  await page.settle();
  const actions = (action: string) =>
    request.mock.calls.filter(([, params]) => params["action"] === action);
  return {
    ...page,
    request,
    attempt,
    invites,
    services,
    harness,
    result,
    reopen: open,
    /** The requests with this `action`. */
    actions,
    async click(label: string) {
      await page.settled(() => {
        if (isDisabled(button(label))) {
          throw new Error(`"${label}" is disabled.`);
        }
      });
      button(label).click();
      await page.settle();
    },
    /** Ticks or clears the checkbox at `index`. */
    async tick(index = 0) {
      toggle(checkboxes()[index]);
      await page.settle();
    },
    setScopes(scopes: string[]) {
      harness.update({
        // SAFETY: the access rules read only this part.
        hello: { auth: { role: "operator", scopes } } as ApplicationGatewaySnapshot["hello"],
      });
    },
    updatePeople(value: FormerPeople) {
      people = value;
      harness.emitEvent("openclawId.people.changed", {});
    },
    pendingDevice(value: unknown) {
      pending = value;
      harness.emitEvent("openclawId.people.changed", {});
    },
  };
}

/** The step on screen, or null once the dialog has closed. */
export function step(): string | null {
  return (
    openModals()
      .map((modal) => modal.querySelector("[data-remote-step]"))
      .find((element) => element !== null)
      ?.getAttribute("data-remote-step") ?? null
  );
}

/** Whether the main button of the setup can be used. */
export function canAdvance(): boolean {
  const main = document.querySelector<HTMLButtonElement>("button.advance");
  return main !== null && !main.disabled;
}

/** Takes the files that the page saves. */
export function watchDownloads(): { name: string; text: Promise<string> }[] {
  const files: { name: string; text: Promise<string> }[] = [];
  const { createObjectURL, revokeObjectURL } = URL;
  let content = new Blob();
  URL.createObjectURL = (source) => {
    if (source instanceof Blob) {
      content = source;
    }
    return "blob:kit";
  };
  URL.revokeObjectURL = () => {};
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push({ name: this.download, text: content.text() });
  });
  onTestFinished(() => {
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    click.mockRestore();
  });
  return files;
}
