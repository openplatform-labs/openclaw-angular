import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";

const pad = (value: number) => String(value).padStart(2, "0");
const toTime = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

function toMinutes(time: string): number | null {
  const match = /^(\d{2}):(\d{2})$/u.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/**
 * A time of the day, in minutes since midnight. It counts once the field is left or Enter is pressed,
 * because browsers report every digit as a change. An empty field goes back to the last time.
 */
@Component({
  selector: "app-time-field",
  template: `
    <input
      #field
      type="time"
      class="settings-input"
      [attr.aria-label]="label()"
      [disabled]="disabled()"
      [readOnly]="saving()"
      [value]="time()"
      (keydown.enter)="commit(field)"
      (blur)="commit(field)"
    />
  `,
  styleUrl: "../../../shared/config-form/styles/field.css",
  host: { "[style.display]": "'contents'" },
  styles: `
    /* Its own width has room for AM and PM, where the language has them. */
    .settings-input {
      flex: 0 1 auto;
      width: auto;

      @media (pointer: coarse), (max-width: 640px) {
        --cfg-field-height: 40px;
      }

      @media (max-width: 640px) {
        flex: 1 1 0;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimeField {
  readonly label = input.required<string>();
  readonly minutes = input.required<number>();
  readonly disabled = input(false);
  /** Keeps the focus, and takes no other time for the moment. */
  readonly saving = input(false);
  readonly minutesChange = output<number>();

  protected readonly time = computed(() => toTime(this.minutes()));

  protected commit(field: HTMLInputElement): void {
    const minutes = toMinutes(field.value);
    if (minutes === null) {
      field.value = this.time();
    } else if (minutes !== this.minutes() && !this.saving()) {
      this.minutesChange.emit(minutes);
    }
  }
}
