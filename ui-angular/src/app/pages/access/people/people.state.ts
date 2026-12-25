import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  type Signal,
  signal,
  untracked,
} from "@angular/core";
import {
  fingerprint,
  type IrohEndpointKey,
  type MemberRole,
  type PublicKeyText,
} from "@openclaw/openclaw-id-protocol";
import { type Membership, readMembership, usesMembership } from "@ui/lib/openclaw-id/membership.ts";
import type { AccessHost, AccessRequest } from "@ui/pages/access/access-host.ts";
import { roleText } from "@ui/pages/access/access-text.ts";
import { quickjsExecutorPatch } from "@ui/pages/access/code-mode-switch.ts";
import {
  createInvite,
  type CreatedInvite,
  decideInvite,
  removeMember,
  RoleClassificationChangedError,
} from "@ui/pages/access/invites.ts";
import {
  createNodeInvite,
  type CreatedNodeInvite,
  decideNodeInvite,
  removeNode,
} from "@ui/pages/access/nodes.ts";
import { signMembershipChange, thisOwnerDevice } from "@ui/pages/access/owner-signing.ts";
import {
  peopleError,
  type PeopleError,
  type PeopleErrorAction,
  type PeopleOperationError,
} from "@ui/pages/access/people-error.ts";
import { memberName, removalNote } from "@ui/pages/access/people-format.ts";
import { observePeople } from "@ui/pages/access/people-refresh.ts";
import { guestCodeModeAgents, switchableQuickjsAgents } from "@ui/pages/access/people-roles.ts";
import { askAgentToSetUpSandbox } from "@ui/pages/access/sandbox-setup.ts";
import type {
  Invite,
  Link,
  Member,
  MemberDevice,
  NodeInvite,
  NodeRecord,
  RemovalSummary,
  Role,
  StatusResult,
} from "@ui/pages/access/types.ts";
import { ACCESS_HOST } from "../access-host.token";
import { PeopleMotion } from "./people-motion";

export type PeopleStatus = StatusResult & { inventory?: Membership };
/** A note at the place of the row that was removed. */
export type RemovalNotice = { index: number; message: string };
export type SandboxSetup = {
  readonly status: Signal<"idle" | "asking" | "asked" | "failed">;
  ask(this: void, roles: readonly Role[]): void;
  checkAgain(this: void): void;
};
export type QuickjsSwitch = (
  agentIds: readonly string[],
) => Promise<{ saved: true } | { saved: false; error?: string; unavailable?: true }>;
export type CreateInvite = (
  email: string,
  role: MemberRole,
  confirmedAdmin: boolean,
  existingProfileId?: string,
) => Promise<CreatedInvite | undefined>;

async function pendingFingerprints(invites: Invite[]): Promise<ReadonlyMap<string, string>> {
  const keys = invites.flatMap((invite) => (invite.pending ? [invite.pending.devicePub] : []));
  const entries = await Promise.all(
    keys.map(async (key) => {
      try {
        // SAFETY: fingerprint rejects a malformed key, which the catch below drops.
        return [key, await fingerprint(key as PublicKeyText)] as const;
      } catch {
        return undefined;
      }
    }),
  );
  return new Map(entries.filter((entry) => entry !== undefined));
}

export function sessionTitleFrom(host: AccessHost) {
  return (sessionKey: string): string | undefined => {
    const key = host.sessions.normalizeKey(sessionKey);
    const row = host.sessions.rows.find((candidate) => candidate.key === key);
    return row?.derivedTitle || row?.displayName || row?.label || undefined;
  };
}

/**
 * Who can reach this claw, and the changes that its owner signs in this browser. Port of the logic
 * in ui/src/pages/access/people-page.tsx.
 */
@Injectable()
export class PeopleState {
  private readonly host = inject(ACCESS_HOST);
  private readonly motion = inject(PeopleMotion);
  private readonly observer: ReturnType<typeof observePeople>;
  private disposed = false;
  private readonly actionsInFlight = new Set<"invite" | "update">();
  private refreshedError: PeopleOperationError | null = null;

  readonly status = signal<PeopleStatus | null>(null);
  readonly ownDevicePub = signal<string | null>(null);
  readonly fingerprints = signal<ReadonlyMap<string, string>>(new Map());
  readonly nowMs = signal(Date.now());
  readonly busy = signal(false);
  readonly creatingInvite = signal(false);
  readonly error = signal<PeopleOperationError | null>(null);
  readonly notice = signal<RemovalNotice | null>(null);
  readonly readError = signal<PeopleError | null>(null);
  private readonly sandboxStatus = signal<"idle" | "asking" | "asked" | "failed">("idle");

  readonly link = computed(() => this.status()?.link);

  readonly sandboxSetup: SandboxSetup = {
    status: this.sandboxStatus.asReadonly(),
    ask: (roles) => {
      if (this.sandboxStatus() === "asking") return;
      this.sandboxStatus.set("asking");
      askAgentToSetUpSandbox(this.host, roles).then(
        () => this.disposed || this.sandboxStatus.set("asked"),
        () => this.disposed || this.sandboxStatus.set("failed"),
      );
    },
    checkAgain: () => {
      this.sandboxStatus.set("idle");
      void this.refresh();
    },
  };

  constructor() {
    this.observer = observePeople(
      this.host,
      (isCurrent) => this.read(isCurrent),
      () => {
        this.status.set(null);
        this.error.set(null);
        this.notice.set(null);
        this.readError.set(null);
      },
    );
    inject(DestroyRef).onDestroy(() => {
      this.disposed = true;
      this.observer.dispose();
    });
  }

  readonly refresh = (): Promise<void> => this.observer.refresh();

  /** Reads again, and drops the error of the last decision when that succeeds. */
  recheck(): void {
    this.refreshedError = this.error();
    void this.refresh();
  }

  private async read(isCurrent: () => boolean): Promise<void> {
    const { host, motion } = this;
    try {
      const gateway = host.bindRequest();
      const summary = await gateway<StatusResult>("openclawId.status", {});
      if (!isCurrent()) return;
      const member = summary.connection?.kind === "member" ? summary.connection : undefined;
      if (
        summary.status.state === "on" &&
        usesMembership(summary.link) &&
        (summary.owner ||
          summary.channel === "local_operator" ||
          member ||
          summary.connection?.kind === "owner")
      ) {
        const inventory = await readMembership(
          gateway,
          summary.link,
          member ? (member.accountId ?? "") : undefined,
        );
        if (isCurrent()) {
          this.status.set({ ...summary, inventory });
          this.readError.set(null);
        }
        return;
      }
      const next =
        summary.owner && summary.link.linked && !usesMembership(summary.link)
          ? { ...summary, link: (await gateway<{ link: Link }>("openclawId.people", {})).link }
          : summary;
      const [own, fingerprints] = await Promise.all([
        thisOwnerDevice(next.link).catch(() => undefined),
        pendingFingerprints(next.link.invites ?? []),
      ]);
      if (!isCurrent()) return;
      host.agents.loadIdentities(
        guestCodeModeAgents(next.link.roles ?? []).map((agent) => agent.agentId),
      );
      const pending = (next.link.invites ?? []).filter((invite) => invite.status === "pending");
      await motion.leaveRequests(new Set(pending.map((invite) => invite.inviteId)));
      if (!isCurrent()) return;
      motion.update(() => {
        this.ownDevicePub.set(own?.devicePub ?? null);
        this.fingerprints.set(fingerprints);
        this.nowMs.set(Date.now());
        this.status.set(next);
        this.readError.set(null);
        if (this.refreshedError) {
          const previous = this.refreshedError;
          this.refreshedError = null;
          this.error.update((current) => (current === previous ? null : current));
        }
      });
    } catch (failure) {
      if (isCurrent()) {
        const readError = peopleError(failure, "load", host.redact);
        motion.update(() => this.readError.set(readError));
      }
    }
  }

  /** Reads who has access right before the change, because the signature covers that state. */
  private async run<T>(
    target: PeopleOperationError["target"],
    action: (link: Link, gateway: AccessRequest) => Promise<T>,
    kind: PeopleErrorAction = "update",
  ): Promise<T | undefined> {
    const { host, motion, actionsInFlight } = this;
    const operation = target === "invite" ? "invite" : "update";
    const pending = operation === "invite" ? this.creatingInvite : this.busy;
    if (
      this.disposed ||
      !untracked(this.link) ||
      actionsInFlight.has(operation) ||
      !host.connection.connected
    ) {
      return undefined;
    }
    actionsInFlight.add(operation);
    pending.set(true);
    motion.update(() => {
      this.error.set(null);
      this.notice.set(null);
    });
    try {
      const gateway = host.bindRequest();
      const { link } = await gateway<{ link: Link }>("openclawId.people", {});
      if (this.disposed || !host.connection.connected || !host.connection.canAdmin) {
        return undefined;
      }
      return await action(link, gateway);
    } catch (failure) {
      if (!this.disposed) {
        const error = peopleError(failure, kind, host.redact);
        motion.update(() => this.error.set({ target, ...error }));
      }
      if (failure instanceof RoleClassificationChangedError) {
        throw failure;
      }
      return undefined;
    } finally {
      actionsInFlight.delete(operation);
      if (!this.disposed) {
        await this.refresh();
        if (!this.disposed) pending.set(false);
      }
    }
  }

  readonly invite: CreateInvite = (email, role, confirmedAdmin, existingProfileId) =>
    this.run("invite", (link, gateway) =>
      createInvite(
        gateway,
        link,
        email,
        role,
        confirmedAdmin,
        existingProfileId ? { existingProfileId } : undefined,
      ),
    );

  decide(invite: Invite, approve: boolean): void {
    void this.run(
      `request:${invite.inviteId}`,
      (link, gateway) => decideInvite(gateway, link, invite, approve),
      approve ? "approve" : "update",
    );
  }

  removeMember(member: Member): void {
    const index = this.indexOf(member);
    void this.run(`member:${member.accountId}`, async (link, gateway) => {
      const removal = await removeMember(gateway, link, member.accountId);
      this.note(index, removalNote(memberName(member), removal));
    });
  }

  removeDevice(member: Member, device: MemberDevice): void {
    const index = this.indexOf(member);
    void this.run(`member:${member.accountId}`, async (link, gateway) => {
      const statement = await signMembershipChange(link, {
        op: "revoke_device",
        // SAFETY: the owner-only People response contains admitted iroh keys.
        peer_key: device.peerKey as IrohEndpointKey,
      });
      const result = await gateway<{ removal?: RemovalSummary | null }>("openclawId.authority", {
        action: "submit",
        statement,
      });
      this.note(index, removalNote(device.label, result.removal ?? null));
    });
  }

  readonly createNode = (label: string): Promise<CreatedNodeInvite | undefined> => {
    const relayUrl = this.status()?.status.tunnel?.relayUrl ?? "";
    return this.run("nodes", (link, gateway) => createNodeInvite(gateway, link, label, relayUrl));
  };

  readonly decideNode = (invite: NodeInvite, approve: boolean): Promise<boolean | undefined> =>
    this.run(
      "nodes",
      (link, gateway) => decideNodeInvite(gateway, link, invite, approve),
      approve ? "approve" : "update",
    );

  removeNode(node: NodeRecord): void {
    void this.run("nodes", (link, gateway) => removeNode(gateway, link, node));
  }

  readonly switchToQuickjs: QuickjsSwitch = async (agentIds) => {
    const { host } = this;
    let roles: Role[];
    try {
      roles = (await host.request<{ link: Link }>("openclawId.people", {})).link.roles ?? [];
    } catch {
      return { saved: false, error: roleText("codeModeSwitchCheckFailed") };
    }
    const switchable = new Set(switchableQuickjsAgents(roles));
    if (this.disposed || !agentIds.every((agentId) => switchable.has(agentId))) {
      void this.refresh();
      const unavailable = guestCodeModeAgents(roles).some(
        (agent) => agent.reason === "node_executor" && agent.quickjsUnavailable !== undefined,
      );
      return unavailable
        ? { saved: false, error: roleText("codeModeSwitchQuickjsUnavailable"), unavailable: true }
        : { saved: false, error: roleText("codeModeSwitchAgentsChanged") };
    }
    const result = await host.config.patch((base) => {
      const raw = quickjsExecutorPatch(base, agentIds);
      return raw ? { raw } : { error: roleText("codeModeSwitchAgentsChanged") };
    }, "Use QuickJS so invited guests get Code Mode");
    if (result.saved && !this.disposed) {
      await this.refresh();
    }
    return result;
  };

  private indexOf(member: Member): number {
    const rows = this.link()?.members ?? [];
    return Math.max(
      0,
      rows.findIndex((row) => row.accountId === member.accountId),
    );
  }

  private note(index: number, message: string): void {
    if (!this.disposed) this.motion.update(() => this.notice.set({ index, message }));
  }
}
