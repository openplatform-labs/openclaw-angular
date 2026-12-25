import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { MemberRole } from "@openclaw/openclaw-id-protocol";
import {
  clearCompositionEnd,
  isComposingKeyboardEvent,
  recordCompositionEnd,
} from "@ui/lib/ime.ts";
import { roleText } from "@ui/pages/access/access-text.ts";
import { type CreatedInvite, RoleClassificationChangedError } from "@ui/pages/access/invites.ts";
import type { PeopleError } from "@ui/pages/access/people-error.ts";
import {
  administratorWarning,
  definedRoles,
  grantableRoles,
} from "@ui/pages/access/people-roles.ts";
import type { ExistingProfile, Role } from "@ui/pages/access/types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { Button } from "../../../shared/ui/button";
import { CodeModeRoleNotice } from "./code-mode-role-notice";
import { Confirmation } from "./confirmation";
import { CreatedInviteCard } from "./created-invite";
import { focusCarbon } from "./focus-carbon";
import { OperationErrorView } from "./operation-error";
import { MotionGroupDirective, PeopleMotion } from "./people-motion";
import type { CreateInvite, QuickjsSwitch, SandboxSetup } from "./people.state";
import { RolePicker } from "./role-picker";
import { SandboxRoleNotice } from "./sandbox-role-notice";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

/** Makes an invitation link for an email address and a role, and shows it once. */
@Component({
  selector: "app-access-invite-form",
  imports: [
    Button,
    CdsTextInput,
    CodeModeRoleNotice,
    Confirmation,
    CreatedInviteCard,
    MotionGroupDirective,
    OperationErrorView,
    RolePicker,
    SandboxRoleNotice,
    SettingsSelect,
    TranslatePipe,
  ],
  templateUrl: "./invite-form.html",
  styleUrl: "../styles/invite.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InviteForm {
  readonly roles = input.required<readonly Role[]>();
  readonly existingProfiles = input<readonly ExistingProfile[]>([]);
  readonly create = input.required<CreateInvite>();
  readonly sandboxSetup = input<SandboxSetup>();
  readonly switchToQuickjs = input<QuickjsSwitch>();
  readonly error = input<PeopleError | null | undefined>(null);
  readonly disabled = input(false, { transform: flag });
  readonly busy = input(false, { transform: flag });

  private readonly motion = inject(PeopleMotion);
  private readonly injector = inject(Injector);
  private readonly emailField =
    viewChild<ElementRef<HTMLElementTagNameMap["cds-text-input"]>>("emailField");
  private readonly card = viewChild(CreatedInviteCard);

  protected readonly email = signal("");
  protected readonly profileId = signal("");
  private readonly chosenRole = signal<MemberRole | undefined>(undefined);
  protected readonly confirmAdmin = signal(false);
  protected readonly created = signal<(CreatedInvite & { role: MemberRole }) | null>(null);

  protected readonly defined = computed(() => definedRoles([...this.roles()]));
  protected readonly grantable = computed(() => grantableRoles([...this.roles()]));
  protected readonly role = computed(
    () => this.defined().find((role) => role.name === this.chosenRole()) ?? this.grantable()[0],
  );
  protected readonly ready = computed(
    () =>
      !this.disabled() &&
      this.role() !== undefined &&
      this.role()?.sandbox?.ready !== false &&
      EMAIL.test(this.email().trim()),
  );
  protected readonly profiles = computed(() => [
    { value: "", label: "Create a new person" },
    ...this.existingProfiles().map(({ id, displayName }) => ({
      value: id,
      label: displayName || id,
    })),
  ]);
  protected readonly missingRoles = computed(() =>
    this.defined().length
      ? null
      : roleText(this.roles().some((role) => role.defined) ? "noUsableRoles" : "noRoles"),
  );
  protected readonly adminWarning = computed(() => {
    const role = this.role();
    return this.confirmAdmin() && role?.admin ? administratorWarning(role.name) : null;
  });

  protected readonly clearCompositionEnd = clearCompositionEnd;
  protected readonly recordCompositionEnd = recordCompositionEnd;
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  protected editEmail(value: string): void {
    this.email.set(value);
    this.confirmAdmin.set(false);
  }

  protected chooseRole(name: MemberRole): void {
    this.chosenRole.set(name);
    this.confirmAdmin.set(false);
  }

  /** Enter in a Carbon field does not submit the form. */
  protected keydown(event: KeyboardEvent): void {
    const [field] = event.composedPath();
    if (
      event.key === "Enter" &&
      field instanceof HTMLInputElement &&
      !isComposingKeyboardEvent(event)
    ) {
      this.submit(event);
    }
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (!this.ready()) return;
    if (this.role()?.admin) this.confirmAdmin.set(true);
    else void this.send(false);
  }

  protected async send(confirmedAdmin: boolean): Promise<void> {
    const role = this.role()?.name;
    if (!role || !this.ready()) return;
    let made: CreatedInvite | undefined;
    try {
      made = await this.create()(
        this.email().trim().toLowerCase(),
        role,
        confirmedAdmin,
        this.profileId() || undefined,
      );
    } catch (error) {
      if (!(error instanceof RoleClassificationChangedError)) throw error;
      this.confirmAdmin.set(true);
      return;
    }
    if (!made) return;
    const created = { ...made, role };
    this.show(() => {
      this.created.set(created);
      this.email.set("");
      this.profileId.set("");
    });
    this.afterRender(() => this.card()?.focus());
  }

  /** Forgets the link, which gives access. */
  protected again(): void {
    this.show(() => {
      this.created.set(null);
      this.chosenRole.set(undefined);
      this.confirmAdmin.set(false);
    });
    this.afterRender(() => focusCarbon(this.emailField()));
  }

  private show(change: () => void): void {
    if (!this.destroyed) this.motion.update(change);
  }

  private afterRender(task: () => void): void {
    if (!this.destroyed) afterNextRender(task, { injector: this.injector });
  }
}
