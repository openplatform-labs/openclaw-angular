import { computed, signal, untracked, type EnvironmentProviders } from "@angular/core";
import type { UsersMentionableResult } from "@openclaw/gateway-protocol";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type { MemberRole } from "@openclaw/openclaw-id-protocol";
import type { GatewayBrowserClient, GatewayEventListener } from "@ui/api/gateway.ts";
import { registerChatMentionInviteEnglish } from "@ui/i18n/locales/en-chat-mention-invite.ts";
import { openClawIdFeatureSignal } from "@ui/lib/openclaw-id/feature-lifetime.ts";
import { readMembership, usesMembership, type Membership } from "@ui/lib/openclaw-id/membership.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  createInvite,
  createMembershipInvite,
  RoleClassificationChangedError,
  type CreatedInvite,
} from "@ui/pages/access/invites.ts";
import { thisOwnerDevice } from "@ui/pages/access/owner-signing.ts";
import { peopleError } from "@ui/pages/access/people-error.ts";
import { formatDay } from "@ui/pages/access/people-format.ts";
import { createPeopleRefreshTimer } from "@ui/pages/access/people-refresh.ts";
import { administratorWarning, grantableRoles } from "@ui/pages/access/people-roles.ts";
import type { Invite, Link, Role } from "@ui/pages/access/types.ts";
import {
  createDialogView,
  type DialogViewContent,
} from "../../../chat/session-features/substitutes/dialog-view";

registerEnglishCatalog(registerChatMentionInviteEnglish);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type MentionPerson = UsersMentionableResult["users"][number];
type DirectoryState = "offline" | "connected" | "changed";
export type MentionInviteStatus = Invite["status"] | "unavailable" | "offline";
export type RegisteredMentionInvite = CreatedInvite & { profileId: string };
type InviteState = Pick<Invite, "inviteId" | "status" | "expiresAt"> & {
  existingProfile?: { id: string } | undefined;
};

export type MentionInviteRequest = {
  client: GatewayBrowserClient;
  email: string;
  resolvePerson: (email: string, profileId: string) => Promise<MentionPerson | undefined>;
  subscribeEvents: GatewayBrowserClient["addEventListener"];
  subscribeDirectory: (listener: (state: DirectoryState) => void) => () => void;
};

/** A control of the dialog that is about to be disabled or removed. */
export type MentionInviteControl = "copy" | "close" | "primary";

const STATUS_TEXT = {
  offline: "chat.mentions.inviteOffline",
  pending: "chat.mentions.inviteWaiting",
  approved: "chat.mentions.inviteApproved",
  denied: "chat.mentions.inviteDenied",
  expired: "chat.mentions.inviteExpired",
  unavailable: "chat.mentions.inviteUnavailable",
} as const;

/** Only roles that can reach the session in which the person is mentioned. */
const sessionRoles = (roles: readonly Role[]) =>
  grantableRoles([...roles]).filter((role) => role.defined && role.sessions !== "none");

const membershipInvites = (inventory: Membership): InviteState[] =>
  inventory.invites
    .filter((invite) => invite.kind === "member")
    .map((invite) => ({
      inviteId: invite.inviteId,
      status: invite.pending ? "pending" : "open",
      expiresAt: invite.expiresAtMs / 1000,
      existingProfile: invite.profileId ? { id: invite.profileId } : undefined,
    }));

const currentStatus = (invite: InviteState, now: number) =>
  invite.status === "open" && invite.expiresAt * 1000 <= now ? "expired" : invite.status;

const selectablePerson = (
  person: MentionPerson | undefined,
  invites: InviteState[],
  now: number,
) =>
  person?.invitePending &&
  !invites.some(
    (invite) =>
      invite.existingProfile?.id === person.profileId &&
      (currentStatus(invite, now) === "open" || invite.status === "pending"),
  )
    ? undefined
    : person;

/** The state of the dialog that invites somebody by email and then mentions them. */
export class MentionInvite {
  readonly #link = signal<Link | Membership | null>(null);
  readonly #ownerBrowser = signal<boolean | null>(null);
  readonly #email = signal("");
  readonly #selected = signal<MemberRole | undefined>(undefined);
  readonly #confirmAdmin = signal(false);
  readonly #confirmMember = signal(false);
  readonly #busy = signal(false);
  readonly #error = signal<string | null>(null);
  readonly #created = signal<RegisteredMentionInvite | undefined>(undefined);
  readonly #person = signal<MentionPerson | undefined>(undefined);
  readonly #status = signal<MentionInviteStatus | undefined>(undefined);

  readonly #changes = createPeopleRefreshTimer(() => void this.#refreshRecipient());
  readonly #stops: (() => unknown)[];
  #expiry: ReturnType<typeof setTimeout> | undefined;
  #releaseFocus: ((control: MentionInviteControl) => void) | undefined;
  #connected = true;
  #previewVersion = 0;
  #inserting = false;
  #settled = false;

  /** `null` until the Gateway answered. False shows `inviteOwnerOnly`. */
  readonly ownerBrowser = this.#ownerBrowser.asReadonly();
  readonly email = this.#email.asReadonly();
  readonly busy = this.#busy.asReadonly();
  readonly error = this.#error.asReadonly();
  /** Set once the link exists: the dialog then shows the link instead of the form. */
  readonly created = this.#created.asReadonly();
  /** Set while the invited person can be mentioned. */
  readonly person = this.#person.asReadonly();
  readonly status = this.#status.asReadonly();
  readonly roles = computed(() => sessionRoles(this.#link()?.roles ?? []));
  readonly role = computed(() => this.#roleIn(this.roles()));
  readonly formDisabled = computed(() => !this.#ownerBrowser() || this.#busy());
  readonly canSubmit = computed(
    () => !this.formDisabled() && Boolean(this.role()) && EMAIL.test(this.#email().trim()),
  );
  /** Name of the member who already has this address, once the form was sent with it. */
  readonly existingMember = computed(() => {
    const member = this.#confirmMember() ? this.#memberIn(this.#link()) : undefined;
    return member && { name: member.displayName || member.email || "" };
  });
  readonly adminWarning = computed(() =>
    this.#confirmAdmin() ? administratorWarning(this.role()?.name) : undefined,
  );
  readonly submitLabel = computed(() =>
    this.#confirmAdmin()
      ? t("chat.mentions.inviteConfirmAdmin")
      : this.#confirmMember()
        ? t("chat.mentions.inviteAnyway")
        : t("chat.mentions.inviteCreate"),
  );
  readonly statusText = computed(() => {
    const status = this.#status();
    const created = this.#created();
    if (!status || !created) {
      return undefined;
    }
    return status === "open"
      ? t("chat.mentions.inviteShare", { expiry: formatDay(created.expiresAt) })
      : t(STATUS_TEXT[status]);
  });
  /** The link may only be shown and copied while the invitation is known to be open. */
  readonly shareUrl = computed(() =>
    this.#status() === "open" ? this.#created()?.url : undefined,
  );
  readonly notMentionable = computed(() => {
    const status = this.#status();
    return (
      !this.#person() &&
      !this.#busy() &&
      !this.#error() &&
      (status === "open" || status === "pending" || status === "approved")
    );
  });
  readonly closeShown = computed(() => !this.#person() || Boolean(this.#error()));
  readonly primaryShown = computed(() => Boolean(this.#person() || this.#error()));
  readonly primaryLabel = computed(() =>
    this.#error() ? t("common.retry") : t("chat.mentions.inviteMention"),
  );
  /** Accessible description of the dialog. */
  readonly description = computed(() =>
    this.#created() ? (this.#error() ?? this.statusText()) : t("chat.mentions.inviteBody"),
  );

  constructor(
    private readonly request: MentionInviteRequest,
    private readonly finish: (person: MentionPerson | undefined) => void,
  ) {
    this.#email.set(EMAIL.test(request.email) ? request.email : "");
    this.#stops = [
      request.subscribeEvents(this.#onGatewayEvent),
      request.subscribeDirectory((state) => this.#onDirectoryChange(state)),
    ];
    void this.#load();
  }

  /**
   * The view moves the focus to the heading if the control has it, because the control goes away
   * with the next render.
   */
  attachFocus(release: (control: MentionInviteControl) => void): () => void {
    this.#releaseFocus = release;
    return () => {
      if (this.#releaseFocus === release) {
        this.#releaseFocus = undefined;
      }
    };
  }

  setEmail(email: string): void {
    this.#email.set(email);
    this.#confirmAdmin.set(false);
    this.#confirmMember.set(false);
  }

  selectRole(role: MemberRole): void {
    this.#selected.set(role);
    this.#confirmAdmin.set(false);
  }

  cancel(): void {
    this.#finish(undefined);
  }

  /** The primary button once the link exists: mentions the person, or checks again after an error. */
  confirm(): Promise<void> {
    return untracked(this.#busy)
      ? Promise.resolve()
      : this.#refreshRecipient(!untracked(this.#error));
  }

  /** Asks first when the address belongs to a member and when the role is an administrator. */
  submit(): Promise<void> {
    return untracked(() => this.#submit(this.#confirmAdmin()));
  }

  close(): void {
    this.#settled = true;
    this.#changes.cancel();
    clearTimeout(this.#expiry);
    for (const stop of this.#stops) {
      stop();
    }
  }

  readonly #call = <T>(method: string, body: Record<string, unknown> = {}) =>
    this.request.client.request<T>(method, body);

  readonly #onGatewayEvent: GatewayEventListener = ({ event, payload }) => {
    if (
      event === "openclawId.people.changed" &&
      asNullableRecord(payload)?.["activityOnly"] !== true &&
      this.#connected &&
      untracked(this.#created)
    ) {
      this.#invalidatePreview("people");
    }
  };

  #finish(person: MentionPerson | undefined): void {
    if (!this.#settled) {
      this.#settled = true;
      this.finish(person);
    }
  }

  #roleIn<T extends Role>(choices: readonly T[]): T | undefined {
    return (
      choices.find((entry) => entry.name === this.#selected()) ??
      choices.find((entry) => entry.defined && entry.sessions === "invited") ??
      choices[0]
    );
  }

  #memberIn(source: Link | Membership | null) {
    const address = this.#email().trim().toLowerCase();
    return source?.members?.find((member) => member.email?.trim().toLowerCase() === address);
  }

  #setStatus(status: MentionInviteStatus | undefined): void {
    if (status !== "open") {
      this.#releaseFocus?.("copy");
    }
    this.#status.set(status);
  }

  #beginRefresh(): number {
    this.#releaseFocus?.("primary");
    this.#busy.set(true);
    return ++this.#previewVersion;
  }

  #scheduleExpiry(registered: RegisteredMentionInvite): void {
    clearTimeout(this.#expiry);
    this.#expiry = setTimeout(
      () => {
        if (untracked(this.#status) === "open") {
          this.#invalidatePreview("expired");
        }
      },
      registered.expiresAt * 1000 - Date.now(),
    );
  }

  #onDirectoryChange(state: DirectoryState): void {
    if (state === "changed") {
      this.#finish(undefined);
      return;
    }
    this.#connected = state === "connected";
    if (untracked(this.#created)) {
      this.#invalidatePreview(state);
    }
  }

  #invalidatePreview(reason: "expired" | "people" | "offline" | "connected"): void {
    this.#changes.cancel();
    this.#beginRefresh();
    if (reason === "expired" || reason === "offline") {
      this.#setStatus(reason);
    } else if (reason === "connected" || untracked(this.#status) === "open") {
      this.#setStatus(undefined);
    }
    if (this.#inserting || !this.#connected) {
      this.#person.set(undefined);
      this.#error.set(null);
    } else if (reason === "people") {
      this.#changes.schedule();
    } else {
      void this.#refreshRecipient();
    }
  }

  async #load(): Promise<void> {
    try {
      const summary = await this.#call<{ link: Link }>("openclawId.status");
      if (this.#settled) {
        return;
      }
      if (usesMembership(summary.link)) {
        const inventory = await readMembership(this.#call, summary.link);
        if (!this.#settled) {
          this.#link.set(inventory);
          this.#ownerBrowser.set(true);
        }
        return;
      }
      const { link } = await this.#call<{ link: Link }>("openclawId.people");
      const own = await thisOwnerDevice(link).catch(() => undefined);
      if (!this.#settled) {
        this.#link.set(link);
        this.#ownerBrowser.set(Boolean(own));
      }
    } catch (failure) {
      if (!this.#settled) {
        this.#error.set(peopleError(failure, "load", (text) => text).message);
      }
    }
  }

  async #refreshRecipient(mention = false, initial?: RegisteredMentionInvite): Promise<void> {
    const registered = initial ?? untracked(this.#created);
    if (!registered) {
      return;
    }
    this.#inserting = mention;
    this.#changes.cancel();
    const version = this.#beginRefresh();
    const latest = () => !this.#settled && version === this.#previewVersion;
    const current = () => !this.#settled && (mention || version === this.#previewVersion);
    const now = Date.now();
    const recipient = this.request
      .resolvePerson(registered.email, registered.profileId)
      .catch(() => null);
    try {
      let invites: InviteState[] | undefined;
      if (!initial) {
        const source = untracked(this.#link);
        invites =
          source && "revision" in source
            ? membershipInvites(await readMembership(this.#call, source))
            : ((await this.#call<{ link: Link }>("openclawId.people")).link.invites ?? []);
        if (latest()) {
          const saved = invites.find((invite) => invite.inviteId === registered.inviteId);
          this.#setStatus(saved ? currentStatus(saved, now) : "unavailable");
          if (!mention) {
            this.#person.set(selectablePerson(untracked(this.#person), invites, now));
          }
        }
      }
      const resolved = await recipient;
      const next = resolved && invites ? selectablePerson(resolved, invites, now) : resolved;
      if (mention && next) {
        this.#finish(next);
      } else if (current()) {
        if (next) {
          this.#releaseFocus?.("close");
        }
        this.#person.set(next ?? undefined);
        this.#error.set(next === null ? t("chat.mentions.inviteLookupFailed") : null);
      }
    } catch {
      if (current()) {
        this.#setStatus(undefined);
        this.#error.set(t("chat.mentions.inviteRefreshFailed"));
      }
    } finally {
      if (current()) {
        this.#inserting = false;
        this.#busy.set(false);
      }
    }
  }

  async #submit(confirmedAdmin: boolean): Promise<void> {
    const address = this.#email().trim().toLowerCase();
    const chosen = this.role();
    const source = this.#link();
    if (!source || !this.#ownerBrowser() || this.#busy() || !chosen || !EMAIL.test(address)) {
      return;
    }
    if (this.#memberIn(source) && !this.#confirmMember()) {
      this.#confirmMember.set(true);
      return;
    }
    if (chosen.defined && chosen.admin && !confirmedAdmin) {
      this.#confirmAdmin.set(true);
      return;
    }
    this.#busy.set(true);
    this.#error.set(null);
    try {
      const made = await this.#register(source, address, chosen.name, confirmedAdmin);
      if (this.#settled) {
        return;
      }
      if (!made.profileId) {
        throw new Error("This Gateway cannot mention invitees yet. Update it and try again.");
      }
      const registered = { ...made, profileId: made.profileId };
      this.#created.set(registered);
      this.#scheduleExpiry(registered);
      this.#setStatus(this.#connected ? "open" : "offline");
      if (this.#connected) {
        void this.#refreshRecipient(false, registered);
      }
    } catch (failure) {
      if (failure instanceof RoleClassificationChangedError) {
        this.#confirmAdmin.set(true);
      }
      const message = peopleError(failure, "update", (text) => text).message;
      if ("revision" in source) {
        await this.#reviewChangedMembership(source);
      }
      if (!this.#settled) {
        this.#error.set(message);
        this.#busy.set(false);
      }
    }
  }

  async #register(
    source: Link | Membership,
    address: string,
    role: Role["name"],
    confirmedAdmin: boolean,
  ): Promise<CreatedInvite> {
    if ("revision" in source) {
      return createMembershipInvite(this.#call, source, address, role, confirmedAdmin, {
        placeholder: true,
      });
    }
    const { link } = await this.#call<{ link: Link }>("openclawId.people");
    return createInvite(this.#call, link, address, role, confirmedAdmin, { placeholder: true });
  }

  /** Somebody changed the access meanwhile: shows it, and waits for another confirmed submit. */
  async #reviewChangedMembership(source: Membership): Promise<void> {
    const current = await readMembership(this.#call, source).catch(() => undefined);
    if (
      this.#settled ||
      !current ||
      (current.revision === source.revision && current.digest === source.digest)
    ) {
      return;
    }
    untracked(() => {
      const next = this.#roleIn(sessionRoles(current.roles ?? []));
      this.#link.set(current);
      this.#confirmAdmin.set(Boolean(next?.defined && next.admin));
      this.#confirmMember.set(this.#memberIn(current) !== undefined);
    });
  }
}

const dialog = createDialogView<MentionInvite>();

/** Installs the component that shows a MentionInvite, which it finds in the data of DIALOG_REF. */
export const provideMentionInviteDialog = (content: DialogViewContent): EnvironmentProviders =>
  dialog.provide(content);

/**
 * Substitute for ui/src/components/openclaw-id/mention-invite-dialog.tsx. Resolves to the person to
 * mention, or to nothing when the dialog was left.
 */
export async function showMentionInviteDialog(
  request: MentionInviteRequest,
): Promise<MentionPerson | undefined> {
  const lifetime = openClawIdFeatureSignal();
  if (lifetime.aborted) {
    return undefined;
  }
  return dialog.open<MentionPerson | undefined>({
    label: t("chat.mentions.inviteTitle"),
    signal: lifetime,
    cancelValue: undefined,
    createState: (finish) => new MentionInvite(request, finish),
  });
}
