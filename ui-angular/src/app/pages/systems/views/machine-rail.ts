import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { createTimeout } from "../../../core/adapters/timers";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { SystemsMachine } from "../state/systems-machine-model";
import { SystemsStore } from "../state/systems.store";

/** Whether the screen can be shown, and for the Gateway host how to turn that on. */
@Component({
  selector: "app-systems-screen-card",
  imports: [CdsButton, IconDirective, InlineAlert, TranslatePipe],
  template: `
    <section class="systems-panel systems-screen" [attr.aria-label]="'systems.screen' | t">
      <header>
        <h2>{{ "systems.screen" | t }}</h2>
      </header>
      @let screen = store.screen();
      @if (screen?.kind === "setup") {
        <div class="systems-screen__setup" role="status">
          <div class="systems-screen__state">
            <span class="systems-screen__icon"><svg [appIcon]="monitor"></svg></span>
            <div>
              <strong>{{ screen.title }}</strong>
              <p>{{ screen.hint }}</p>
            </div>
          </div>
          @if (screen.detail) {
            <p>{{ screen.detail }}</p>
          }
          @if (store.hostDesktopError(); as error) {
            <app-inline-alert compact tone="danger" role="alert">{{ error }}</app-inline-alert>
          }
          @switch (screen.action) {
            @case ("enable") {
              <cds-button size="sm" [disabled]="enableDisabled()" (click)="enable()">{{
                (store.enablingHostDesktop()
                  ? "systems.desktopSetupEnabling"
                  : "systems.enableDesktopAccess"
                ) | t
              }}</cds-button>
              <p class="muted">{{ screen.actionHint }}</p>
            }
            @case ("check-again") {
              <cds-button
                size="sm"
                kind="tertiary"
                [disabled]="checkDisabled()"
                (click)="checkAgain()"
                >{{ "systems.desktopSetupCheckAgain" | t }}</cds-button
              >
            }
          }
        </div>
      } @else if (screen) {
        <div class="systems-screen__state">
          <span class="systems-screen__icon" [attr.data-ready]="screen.kind === 'ready' ? '' : null"
            ><svg [appIcon]="monitor"></svg
          ></span>
          <p>{{ screen.text }}</p>
        </div>
      }
    </section>
  `,
  styleUrls: ["./styles/shared.css", "./styles/panel.css", "./styles/machine-rail.css"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemsScreenCard {
  protected readonly store = inject(SystemsStore);
  protected readonly monitor = iconFor("monitor");
  protected readonly enableDisabled = computed(
    () =>
      this.store.enablingHostDesktop() ||
      this.store.hostDesktopBusy() ||
      !this.store.canEnableHostDesktop(),
  );
  protected readonly checkDisabled = computed(
    () => this.store.inventoryPending() || !this.store.connected(),
  );

  protected enable(): void {
    if (!this.enableDisabled()) void this.store.enableHostDesktop();
  }

  protected checkAgain(): void {
    if (!this.checkDisabled()) void this.store.refresh("manual");
  }
}

/** What agents can use the machine for, and how it is connected. */
@Component({
  selector: "app-systems-machine-facts",
  imports: [IconDirective, TranslatePipe],
  template: `
    <section class="systems-panel" [attr.aria-label]="'systems.canDo' | t">
      <header>
        <h2>{{ "systems.canDo" | t }}</h2>
      </header>
      @if (machine().abilities.length) {
        <ul class="systems-ability-grid">
          @for (ability of machine().abilities; track ability.id) {
            <li>
              <svg [appIcon]="iconFor(ability.icon)"></svg
              >{{ "systems.abilities." + ability.id | t }}
            </li>
          }
        </ul>
      } @else {
        <p class="systems-panel__empty">{{ "systems.noAbilities" | t }}</p>
      }
    </section>
    <section class="systems-panel" [attr.aria-label]="'systems.connection' | t">
      <header>
        <h2>{{ "systems.connection" | t }}</h2>
      </header>
      @let connection = machine().connection;
      <dl class="systems-facts">
        @if (connection.version; as version) {
          <dt>{{ "systems.version" | t }}</dt>
          <dd class="systems-num">{{ version }}</dd>
        }
        @if (connection.gatewayUptime; as uptime) {
          <dt>{{ "systems.gatewayUptime" | t }}</dt>
          <dd class="systems-num">{{ uptime }}</dd>
        }
        @if (connection.connected; as connected) {
          <dt>{{ connected.label }}</dt>
          <dd class="systems-num">{{ connected.ago }}</dd>
        }
        @if (paired(); as date) {
          <dt>{{ "systems.paired" | t }}</dt>
          <dd class="systems-num">{{ date }}</dd>
        }
        @if (connection.identifier; as identifier) {
          <dt>{{ "systems.identifier" | t }}</dt>
          <dd class="systems-num">
            <button
              type="button"
              class="systems-copy systems-focus"
              [title]="machine().id"
              (click)="copy()"
            >
              {{ identifier }}<svg [appIcon]="copied() ? check : copyIcon"></svg>
            </button>
            <span class="sr-only" role="status">{{ copied() ? ("common.copied" | t) : "" }}</span>
          </dd>
        }
      </dl>
    </section>
  `,
  styleUrls: ["./styles/shared.css", "./styles/panel.css", "./styles/machine-rail.css"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemsMachineFacts {
  readonly machine = input.required<SystemsMachine>();

  private readonly store = inject(SystemsStore);
  protected readonly iconFor = iconFor;
  protected readonly check = iconFor("check");
  protected readonly copyIcon = iconFor("copy");
  protected readonly copied = signal(false);
  protected readonly paired = computed(() => {
    const at = this.machine().connection.pairedAtMs;
    return at === undefined ? null : new Date(at).toLocaleDateString();
  });
  private readonly resetCopied = createTimeout(() => this.copied.set(false), 1500);

  protected async copy(): Promise<void> {
    this.copied.set(await this.store.copyIdentifier(this.machine().id));
    this.resetCopied.schedule();
  }
}
