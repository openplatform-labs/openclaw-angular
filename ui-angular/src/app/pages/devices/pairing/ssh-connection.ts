import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
} from "@angular/core";
import type { RuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { flag } from "../../../shared/carbon/carbon-element";
import { changeSshMachine, confirmedConfig, type SshMachine } from "../state/ssh-machines";
import { SshMachineForm } from "../view/ssh-machine-form";

/** Adds a machine that OpenClaw reaches over SSH. Nothing runs there, so there is no code. */
@Component({
  selector: "app-ssh-connection",
  imports: [SshMachineForm],
  template: `
    <app-ssh-machine-form
      [inactive]="inactive()"
      [busy]="verifying()"
      [error]="error()"
      [canSave]="canSave()"
      (dismissed)="finished.emit()"
      (save)="save($event)"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SshConnection {
  readonly config = input.required<RuntimeConfigCapability>();
  readonly disconnected = input.required<boolean>();
  readonly inactive = input(false, { transform: flag });
  /** The gateway tries the connection before it saves the machine. */
  readonly verifying = model(false);
  /** Saved, or cancelled. */
  readonly finished = output();

  protected readonly error = signal<string | null>(null);
  private readonly revision = signal(0);
  private destroyed = false;
  protected readonly canSave = computed(() => {
    this.revision();
    const { canPatch, state } = this.config();
    return !this.disconnected() && canPatch === true && confirmedConfig(state) !== null;
  });

  constructor() {
    effect((onCleanup) => {
      onCleanup(this.config().subscribe(() => this.revision.update((count) => count + 1)));
    });
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  protected async save(machine: SshMachine): Promise<void> {
    if (this.verifying() || !this.canSave()) {
      return;
    }
    this.error.set(null);
    this.verifying.set(true);
    let failure: string | null = null;
    try {
      await changeSshMachine(this.config(), undefined, machine);
    } catch (error) {
      failure = error instanceof Error ? error.message : t("devices.ssh.failed");
    }
    if (this.destroyed) {
      return;
    }
    this.verifying.set(false);
    this.error.set(failure);
    if (failure === null) {
      this.finished.emit();
    }
  }
}
