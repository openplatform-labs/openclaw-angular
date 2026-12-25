import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor, type IconName } from "../../../shared/ui/icons";

/** The picture of an app, or an icon when there is none or it does not load. */
@Component({
  selector: "app-plugin-preview-icon",
  imports: [IconDirective],
  template: `
    @if (iconUrl() && iconUrl() !== failed()) {
      <img alt="" [src]="iconUrl()" (error)="failed.set(iconUrl())" />
    } @else {
      <svg [appIcon]="fallback()"></svg>
    }
  `,
  styles: `
    :host {
      display: grid;
      place-items: center;
      width: 100%;
      height: 100%;
    }

    img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }

    svg {
      width: var(--plugin-preview-icon-size, 16px);
      height: var(--plugin-preview-icon-size, 16px);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginPreviewIcon {
  readonly icon = input.required<IconName>();
  readonly iconUrl = input<string>();
  protected readonly failed = signal<string | undefined>(undefined);
  protected readonly fallback = computed(() => iconFor(this.icon()));
}

/** Picture, name, publisher and description at the top of a dialog about one content. */
@Component({
  selector: "app-plugin-preview-identity",
  imports: [PluginPreviewIcon],
  template: `
    <span class="plugin-preview-identity__icon" aria-hidden="true">
      <app-plugin-preview-icon [icon]="icon()" [iconUrl]="iconUrl()" />
    </span>
    <div class="plugin-preview-identity__text">
      <div class="plugin-preview-identity__title">
        <h2 class="oc-dialog__title">{{ title() }}</h2>
        @if (publisher()) {
          <span class="plugin-card-author">{{ "@" + publisher() }}</span>
        }
      </div>
      @if (description()?.trim()) {
        <p class="plugin-skill-dialog__description">{{ description() }}</p>
      }
    </div>
  `,
  styleUrl: "./styles/dialogs.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "plugin-preview-identity" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginPreviewIdentity {
  readonly icon = input.required<IconName>();
  readonly iconUrl = input<string>();
  readonly title = input.required<string>();
  readonly publisher = input<string>();
  readonly description = input<string>();
}
