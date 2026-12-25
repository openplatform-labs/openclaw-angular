import { ChangeDetectionStrategy, Component, computed, signal } from "@angular/core";
import add from "@carbon/icons/es/add/16.js";
import warning from "@carbon/icons/es/warning--alt--filled/20.js";
import { iconData } from "@ui/components/icon-data.ts";
import { CdsButton } from "../app/shared/carbon/elements/button";
import { CdsCheckbox } from "../app/shared/carbon/elements/checkbox";
import {
  CdsModal,
  CdsModalBody,
  CdsModalCloseButton,
  CdsModalFooter,
  CdsModalFooterButton,
  CdsModalHeader,
  CdsModalHeading,
} from "../app/shared/carbon/elements/modal";
import { CdsTextInput } from "../app/shared/carbon/elements/text-input";
import { IconDirective } from "../app/shared/carbon/icon.directive";
import { GalleryState } from "./gallery-state";

/** Shows the theme bridge and the typed Carbon elements described in docs/carbon-usage.md. */
@Component({
  selector: "gallery-foundation",
  imports: [
    CdsButton,
    CdsCheckbox,
    CdsModal,
    CdsModalBody,
    CdsModalCloseButton,
    CdsModalFooter,
    CdsModalFooterButton,
    CdsModalHeader,
    CdsModalHeading,
    CdsTextInput,
    GalleryState,
    IconDirective,
  ],
  template: `
    <gallery-state label="Surfaces and text">
      <div class="grid">
        @for (surface of surfaces; track surface) {
          <div class="surface" [style.background]="'var(' + surface + ')'">
            <code>{{ surface }}</code>
            <strong>Strong text</strong>
            <span>Text</span>
            <span class="muted">Muted text</span>
            <a href="#link" (click)="$event.preventDefault()">Link</a>
          </div>
        }
      </div>
    </gallery-state>

    <gallery-state label="Accents and statuses">
      <div class="row">
        @for (color of colors; track color) {
          <span class="swatch" [style.background]="'var(' + color + ')'"></span>
          <code>{{ color }}</code>
        }
      </div>
    </gallery-state>

    <gallery-state label="Buttons">
      <div class="row">
        @for (kind of kinds; track kind) {
          <cds-button size="md" [kind]="kind">{{ kind }}</cds-button>
        }
        <cds-button size="md" disabled>disabled</cds-button>
        <cds-button size="md">With icon <svg slot="icon" [appIcon]="add"></svg></cds-button>
        <cds-button size="md" kind="ghost" tooltipText="Add" (click)="added.set(added() + 1)">
          <svg slot="icon" [appIcon]="add"></svg>
        </cds-button>
        <span data-added>{{ added() }}</span>
        <button type="button" class="plain">Native button</button>
      </div>
    </gallery-state>

    <gallery-state label="Icons">
      <div class="row icons">
        <svg [appIcon]="add"></svg>
        <svg [appIcon]="warning" iconLabel="Warning"></svg>
        @for (name of originalIcons; track name) {
          <svg [appIcon]="icons[name]"></svg>
        }
      </div>
    </gallery-state>

    <gallery-state label="Form values in signals">
      <form (submit)="$event.preventDefault()">
        <cds-text-input
          label="Name"
          helperText="At least three characters"
          [(value)]="name"
          [invalid]="nameIsShort()"
          invalidText="Use at least three characters."
          (focusout)="touched.set(true)"
        />
        <cds-text-input label="Read only" value="Cannot be changed" readonly />
        <cds-text-input label="Disabled" placeholder="Placeholder" disabled />
        <cds-checkbox labelText="Accept" [(checked)]="accepted" />
        <cds-checkbox labelText="Some of them" [indeterminate]="true" />
        <output data-form>{{ name() }} / {{ accepted() }}</output>
      </form>
    </gallery-state>

    <gallery-state label="Modal">
      <cds-button data-open-modal size="md" (click)="open.set(true)">Open the modal</cds-button>
      <output data-modal> {{ open() ? "open" : "closed" }}</output>
      <cds-modal
        size="sm"
        aria-label="Rename the session"
        [(open)]="open"
        (cds-modal-beingclosed)="busy() ? $event.preventDefault() : null"
      >
        <cds-modal-header>
          <cds-modal-close-button closeButtonLabel="Close" />
          <cds-modal-heading>Rename the session</cds-modal-heading>
        </cds-modal-header>
        <cds-modal-body>
          <cds-text-input label="New name" data-modal-primary-focus [(value)]="name" />
          <br />
          <cds-checkbox labelText="Block closing" [(checked)]="busy" />
        </cds-modal-body>
        <cds-modal-footer>
          <cds-modal-footer-button kind="secondary" data-modal-close>
            Cancel
          </cds-modal-footer-button>
          <cds-modal-footer-button [disabled]="busy()" (click)="open.set(false)">
            Rename
          </cds-modal-footer-button>
        </cds-modal-footer>
      </cds-modal>
    </gallery-state>
  `,
  styles: `
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: var(--space-3);
    }

    .surface {
      display: grid;
      gap: var(--space-1);
      padding: var(--space-3);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
    }

    strong {
      color: var(--text-strong);
    }

    code {
      font-family: var(--mono);
    }

    .muted {
      color: var(--muted);
    }

    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-3);
    }

    .swatch {
      width: 24px;
      height: 24px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
    }

    .icons svg {
      width: 20px;
      height: 20px;
    }

    form {
      display: grid;
      max-width: 420px;
      gap: var(--space-4);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class FoundationSection {
  protected readonly add = add;
  protected readonly warning = warning;
  protected readonly icons = iconData;
  protected readonly originalIcons = ["share", "workflow", "github", "repeat", "layers"] as const;
  protected readonly surfaces = [
    "--bg-content",
    "--bg-elevated",
    "--card",
    "--popover",
    "--secondary",
    "--bg-hover",
  ];
  protected readonly colors = [
    "--accent",
    "--primary",
    "--link",
    "--ok",
    "--warn",
    "--danger",
    "--info",
  ];
  protected readonly kinds = ["primary", "secondary", "tertiary", "ghost", "danger"] as const;

  protected readonly added = signal(0);
  protected readonly name = signal("Deep Sea");
  protected readonly touched = signal(false);
  protected readonly nameIsShort = computed(() => this.touched() && this.name().length < 3);
  protected readonly accepted = signal(true);
  protected readonly open = signal(false);
  protected readonly busy = signal(false);
}
