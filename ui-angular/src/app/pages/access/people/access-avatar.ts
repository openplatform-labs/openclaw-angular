import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { personInitials } from "@ui/pages/access/people-format.ts";

/** Initials in the colour of the row, or a figure for somebody without a name. */
@Component({
  selector: "app-access-avatar",
  template: `
    @if (initials(); as initials) {
      {{ initials }}
    } @else if (!name()) {
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
      >
        <circle cx="12" cy="7" r="4" />
        <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      </svg>
    }
  `,
  styleUrl: "../styles/avatar.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "ocid-access__avatar",
    "[class.ocid-access__avatar--unknown]": "!name()",
    "aria-hidden": "true",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccessAvatar {
  readonly name = input<string | null | undefined>();
  protected readonly initials = computed(() => personInitials(this.name() ?? ""));
}
