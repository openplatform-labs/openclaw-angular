import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type OnInit,
  type Type,
} from "@angular/core";
import { LazyPart } from "../../../shell/outlet/lazy-part";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import { CONFIG_SECTIONS, type ConfigSectionName } from "./config-sections";

@Component({
  selector: "app-lazy-config-section",
  imports: [LazyViewError, NgComponentOutlet, SettingsPage, SettingsSection, SettingsSkeleton],
  template: `
    @let state = part.state();
    @if (state.status === "ready") {
      <ng-container [ngComponentOutlet]="state.value" [ngComponentOutletInputs]="inputs()" />
    } @else if (state.status === "error") {
      <app-lazy-view-error
        inline
        [error]="state.error"
        [stale]="state.stale"
        [busy]="state.retrying"
        (retry)="part.retry()"
      />
    } @else {
      <app-settings-page [wide]="wide()">
        <app-settings-section><app-settings-skeleton /></app-settings-section>
      </app-settings-page>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class LazyConfigSection implements OnInit {
  readonly load = input.required<() => Promise<Type<unknown>>>();
  readonly inputs = input.required<Record<string, unknown>>();
  readonly wide = input.required<boolean>();

  protected readonly part = new LazyPart({ load: () => this.load()() });

  ngOnInit(): void {
    this.part.open();
  }
}

/**
 * Loads and shows one part of a settings page, with the retry when its code did not arrive:
 *
 *     <app-config-section name="appearance" />
 */
@Component({
  selector: "app-config-section",
  imports: [LazyConfigSection],
  template: `
    @for (section of sections(); track section.name) {
      <app-lazy-config-section [load]="section.load" [inputs]="inputs()" [wide]="wide()" />
    }
  `,
  host: { "[style.display]": "'contents'", "[attr.data-config-section]": "name()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigSectionOutlet {
  readonly name = input.required<ConfigSectionName>();
  readonly inputs = input<Record<string, unknown>>({});
  /** The section is a wide settings page. */
  readonly wide = input(false);

  /** A list, so that another name builds the part anew. */
  protected readonly sections = computed(() => [
    { name: this.name(), load: CONFIG_SECTIONS[this.name()] },
  ]);
}
