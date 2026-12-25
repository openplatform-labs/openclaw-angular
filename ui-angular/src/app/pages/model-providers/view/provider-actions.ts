import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  viewChild,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import type { ProviderRow } from "../state/provider-row";

/** Remove, test, connect and set a key: what can be done with a provider. */
@Component({
  selector: "app-provider-actions",
  imports: [Button, TranslatePipe],
  template: `
    @for (removal of row().removals(); track removal.configKey) {
      <button
        appButton
        kind="ghost"
        type="button"
        class="danger"
        [class.provider-row__remove]="removal.configKey === null"
        [disabled]="removal.disabled"
        [attr.title]="removal.title || null"
        [attr.aria-label]="removal.name"
        (click)="row().remove(removal.configKey)"
      >
        {{ removal.label }}
      </button>
    }
    @if (row().probeAction(); as probe) {
      <button
        appButton
        kind="tertiary"
        type="button"
        [disabled]="probe.disabled"
        [attr.title]="probe.title || null"
        [attr.aria-label]="probe.name"
        (click)="row().runProbe()"
      >
        <span class="label"
          ><span>{{ probe.label }}</span
          ><span aria-hidden="true">{{ "modelProviders.probe.test" | t }}</span></span
        >
      </button>
    }
    @if (row().connectAction(); as connect) {
      <button
        appButton
        kind="tertiary"
        type="button"
        [attr.data-models-connect-provider]="provider()"
        [disabled]="connect.disabled"
        [attr.aria-label]="connect.name"
        (click)="row().connect()"
      >
        {{ connect.label }}
      </button>
    }
    @if (row().keyAction(); as key) {
      @if (!key.inRow) {
        <button
          #keyButton
          appButton
          kind="tertiary"
          type="button"
          [disabled]="key.disabled"
          [attr.title]="key.title || null"
          [attr.aria-label]="key.name"
          (click)="row().openKeyEditor()"
        >
          {{ key.label }}
        </button>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
      justify-content: flex-end;
    }

    .danger {
      color: var(--cds-text-error);

      &:hover:not(:disabled) {
        color: var(--cds-text-error);
      }
    }

    .provider-row__remove {
      margin-inline: calc(-1rem) auto;
    }

    /* The longer text keeps its room, so the buttons beside it stay where they are. */
    .label {
      display: inline-grid;

      > * {
        grid-area: 1 / 1;
      }

      > [aria-hidden] {
        visibility: hidden;
      }
    }

    /* Removing stands alone in the last line. */
    @media (max-width: 640px) {
      :host:has(.provider-row__remove)::after {
        flex: 1 0 100%;
        content: "";
      }

      .provider-row__remove {
        order: 1;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProviderActions {
  readonly row = input.required<ProviderRow>();
  readonly provider = input.required<string>();

  private readonly injector = inject(Injector);
  private readonly keyButton = viewChild<string, ElementRef<HTMLButtonElement>>("keyButton", {
    read: ElementRef,
  });

  /** The button comes back when the key form closed. */
  focusKeyAction(): void {
    afterNextRender(() => this.keyButton()?.nativeElement.focus(), { injector: this.injector });
  }
}
