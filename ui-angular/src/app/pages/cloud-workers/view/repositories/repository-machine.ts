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
  linkedSignal,
  viewChild,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../../shared/carbon/elements/button";
import { SettingsRow } from "../../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../../shared/settings-kit/settings-section";
import { SettingsSelect } from "../../../../shared/settings-kit/settings-select";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import type { CloudEnvironmentSheet } from "../../state/cloud-environment-rows";
import { CloudEnvironmentsState } from "../../state/cloud-environments-state.service";
import { focusWhenDrawn } from "../focus";

/** The cloud device that a repository gets, and a choice of another one. */
@Component({
  selector: "app-cloud-repository-machine",
  imports: [CdsButton, InlineAlert, SettingsRow, SettingsSection, SettingsSelect, TranslatePipe],
  template: `
    <app-settings-section [heading]="'cloudWorkersPage.environments.machine' | t">
      <app-settings-row info stacked="narrow">
        <span data-row-label class="facts" [title]="sheet().profileId ?? ''">{{
          machine.facts() || "—"
        }}</span>
        @if (machine.editing()) {
          <app-settings-select
            [label]="'cloudWorkersPage.repositoryProfile' | t"
            [options]="options()"
            [value]="choice()"
            [disabled]="!machine.editable()"
            (valueChange)="select($event)"
          />
          <cds-button size="sm" kind="ghost" [disabled]="machine.busy()" (click)="close()">{{
            "common.cancel" | t
          }}</cds-button>
        } @else {
          <span [title]="machine.unavailable() ?? ''">
            <cds-button
              #change
              size="sm"
              kind="tertiary"
              [disabled]="!machine.editable()"
              (click)="open()"
              >{{ "cloudWorkersPage.environments.change" | t }}</cds-button
            >
            @if (machine.unavailable(); as reason) {
              <span class="sr-only">{{ reason }}</span>
            }
          </span>
        }
      </app-settings-row>
      @if (machine.error(); as error) {
        <app-inline-alert data-section-footer tone="warning" role="alert">{{
          error
        }}</app-inline-alert>
      }
    </app-settings-section>
  `,
  styles: `
    .facts {
      font-weight: 400;
    }
  `,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RepositoryMachine {
  readonly sheet = input.required<CloudEnvironmentSheet>();

  protected readonly machine = inject(CloudEnvironmentsState).machine;
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly picker = viewChild(SettingsSelect);
  private readonly change = viewChild<string, ElementRef<HTMLElement>>("change", {
    read: ElementRef,
  });

  protected readonly options = computed(() => [
    { value: "", label: t("cloudWorkersPage.selectProfile"), disabled: true },
    ...this.machine.profiles().map(({ id }) => ({ value: id, label: id })),
  ]);
  private readonly stored = computed(() => this.sheet().defaultProfileId ?? "");
  /** The stored profile, or while it is being saved the chosen one. */
  protected readonly choice = linkedSignal(this.stored);

  protected open(): void {
    this.machine.open();
    if (this.machine.editing()) {
      this.afterRender(() => this.picker()?.focus());
    }
  }

  protected close(): void {
    this.machine.close();
    this.afterRender(() => void focusWhenDrawn(this.change()?.nativeElement));
  }

  protected async select(profileId: string): Promise<void> {
    if (profileId === "" || !this.machine.editable()) {
      return;
    }
    this.choice.set(profileId);
    await this.machine.select(profileId);
    if (this.destroyRef.destroyed) {
      return;
    }
    this.choice.set(this.stored());
    if (!this.machine.editing()) {
      this.afterRender(() => {
        // Only when the list took the focus with it.
        if (document.activeElement === document.body) {
          void focusWhenDrawn(this.change()?.nativeElement);
        }
      });
    }
  }

  private afterRender(action: () => void): void {
    afterNextRender({ read: action }, { injector: this.injector });
  }
}
