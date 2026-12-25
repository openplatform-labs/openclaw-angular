import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from "@angular/core";
import {
  DEFAULT_NODE_INVITE_LIFETIME_SECONDS,
  PENDING_REDEMPTION_TTL_SECONDS,
} from "@openclaw/openclaw-id-protocol";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import {
  changeMembership,
  readMembership,
  type Membership,
} from "@ui/lib/openclaw-id/membership.ts";
import { distinguishMembers } from "@ui/lib/openclaw-id/remote-setup.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { buildNodeJoinCommands } from "@ui/pages/access/node-commands.ts";
import { administratorWarning, grantableRoles } from "@ui/pages/access/people-roles.ts";
import { createTimeout } from "../../../../core/adapters/timers";
import { injectDialogState } from "../../../../shared/session-actions/views/dialogs/dialog-state";
import { EnrollmentReviewState } from "../../people/enrollment-review.state";
import {
  personKey,
  reconcileInvitations,
  type Invitation,
  type Invitations,
  type Person,
} from "./invitations";
import { RemoteSetupState } from "./remote-setup.state";

export type RoleChoice = {
  readonly accountId: string;
  readonly roles: readonly string[];
  readonly selected: string;
};

type Failure =
  "openclawId.remoteLiveError" | "openclawId.remoteInviteError" | "openclawId.remoteRole";

/**
 * Brings back who and what was connected before the upgrade. The links are known here only, until
 * they expire, are revoked or are used. The requests behind them are decided in Access.
 */
@Injectable()
export class ReconnectPeopleState {
  readonly #setup = injectDialogState(RemoteSetupState);
  readonly #invitations = signal<Invitations>(new Map());
  readonly #failure = signal<Failure | null>(null);
  readonly #picker = signal<RoleChoice | null>(null);
  readonly #copied = signal<string | null>(null);
  #read = 0;

  /** The device of an owner or a member that asks for approval right now. */
  readonly review: EnrollmentReviewState;
  readonly invitations = this.#invitations.asReadonly();
  readonly failure = this.#failure.asReadonly();
  readonly picker = this.#picker.asReadonly();
  readonly copied = this.#copied.asReadonly();
  readonly people = computed<readonly Person[]>(() => {
    const people = this.#setup.people();
    return people ? [...distinguishMembers(people.members), ...people.nodes] : [];
  });
  /** Requests of nodes with a name that several rows or requests have. */
  readonly separateRequests = computed(() =>
    [...this.#invitations().values()].flatMap((invitation) =>
      invitation.review !== undefined && typeof invitation.match === "object"
        ? [{ ...invitation.match, search: invitation.review }]
        : [],
    ),
  );
  readonly waitsInAccess = computed(() =>
    [...this.#invitations().values()].some(({ review }) => review !== undefined),
  );

  constructor() {
    const { client, gateway } = this.#setup.options;
    this.review = new EnrollmentReviewState({
      gateway,
      client,
      current: this.#setup.current,
      live: true,
    });
    this.review.start();
    inject(DestroyRef).onDestroy(() => {
      this.review.close();
      this.#invitations.set(new Map());
    });
    effect(() => {
      this.people();
      untracked(() => void this.refresh());
    });
    createTimeout(
      () =>
        this.#invitations.update(
          (previous) =>
            new Map([...previous].filter(([, { expiresAtMs }]) => expiresAtMs > Date.now())),
        ),
      () => {
        const invitations = this.#invitations();
        if (!invitations.size) {
          return undefined;
        }
        const next = Math.min(
          ...Array.from(invitations.values(), ({ expiresAtMs }) => expiresAtMs),
        );
        return Math.max(0, next - Date.now());
      },
    );
  }

  async copyAddress(): Promise<void> {
    const copied = await copyToClipboard(`https://${this.#hostname()}`);
    this.#copied.set(t(copied ? "common.copied" : "common.copyFailed"));
  }

  chooseRole(selected: string): void {
    this.#picker.update((picker) => picker && { ...picker, selected });
  }

  async refresh(): Promise<void> {
    await this.#readInventory();
  }

  invite(person: Person, key: string): Promise<void> {
    const picker = untracked(this.#picker);
    const selected =
      "accountId" in person && picker?.accountId === person.accountId ? picker.selected : undefined;
    return this.#setup.run(() => this.#invite(person, key, selected));
  }

  #hostname(): string {
    return untracked(this.#setup.link).hostname ?? "";
  }

  /** Null when it failed, was overtaken, or there is an invitation for `forInvite` already. */
  async #readInventory(forInvite?: string): Promise<Membership | null> {
    const { client } = this.#setup.options;
    const people = untracked(this.people);
    const read = ++this.#read;
    const latest = () => this.#setup.current() && read === this.#read;
    try {
      const inventory = await readMembership(client.request.bind(client), {
        clawId: untracked(this.#setup.link).clawId ?? "",
      });
      if (!latest()) {
        return null;
      }
      const invitations = reconcileInvitations(
        people,
        inventory.invites,
        untracked(this.#invitations),
      );
      this.#invitations.set(invitations);
      this.#failure.update((failure) =>
        failure === "openclawId.remoteLiveError" ? null : failure,
      );
      return forInvite !== undefined && invitations.has(forInvite) ? null : inventory;
    } catch {
      if (latest()) {
        this.#failure.set(
          forInvite === undefined ? "openclawId.remoteLiveError" : "openclawId.remoteInviteError",
        );
      }
      return null;
    }
  }

  async #invite(person: Person, key: string, selected: string | undefined): Promise<void> {
    this.#failure.set(null);
    try {
      const inventory = await this.#readInventory(key);
      if (!inventory || !this.#setup.current()) {
        return;
      }
      const invitation =
        "accountId" in person
          ? await this.#inviteMember(person, inventory, selected)
          : await this.#inviteNode(person.name, inventory);
      if (invitation && this.#setup.current() && invitation.expiresAtMs > Date.now()) {
        // A list that is still under way does not know this invitation.
        this.#read += 1;
        this.#invitations.update((previous) => new Map(previous).set(key, invitation));
      }
    } catch {
      this.#failure.set("openclawId.remoteInviteError");
    }
  }

  async #inviteMember(
    person: Extract<Person, { accountId: string }>,
    inventory: Membership,
    selected: string | undefined,
  ): Promise<Invitation | null> {
    const roles = grantableRoles(inventory.roles ?? []);
    const role = roles.find(({ name }) => name === (selected ?? person.role));
    if (!role) {
      if (roles.length) {
        this.#picker.set({
          accountId: person.accountId,
          roles: roles.map(({ name }) => name),
          selected: "",
        });
      } else {
        this.#picker.set(null);
        this.#failure.set("openclawId.remoteRole");
      }
      return null;
    }
    if (
      role.admin &&
      !(await this.#setup.ask({
        title: person.label,
        message: administratorWarning(role.name),
        confirmLabel: t("openclawId.remoteInvite"),
      }))
    ) {
      return null;
    }
    if (!this.#setup.current()) {
      return null;
    }
    const { client } = this.#setup.options;
    const expiresAtMs = Date.now() + PENDING_REDEMPTION_TTL_SECONDS * 1000;
    const { inviteId, url } = await changeMembership(client.request.bind(client), inventory, {
      action: "inviteMember",
      audience: { kind: "account_id", value: person.accountId },
      role: role.name,
      expiresAtMs,
    });
    return { inviteId, expiresAtMs, value: url };
  }

  /** The command that joins the node, or the link where the Gateway cannot tell enough for one. */
  async #inviteNode(name: string, inventory: Membership): Promise<Invitation> {
    const { client } = this.#setup.options;
    const expiresAtMs = Date.now() + DEFAULT_NODE_INVITE_LIFETIME_SECONDS * 1000;
    const { inviteId, url, version, discoveryUrl } = await changeMembership(
      client.request.bind(client),
      inventory,
      { action: "inviteNode", label: name, expiresAtMs },
    );
    const commands = version
      ? buildNodeJoinCommands({
          joinLink: url,
          displayName: name,
          version,
          discoveryUrl: discoveryUrl ?? null,
        })
      : null;
    return { inviteId, expiresAtMs, value: commands?.command || url };
  }
}
