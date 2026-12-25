import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { resolveCloudProfileIconData } from "@ui/components/cloud-profile-icon-data.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import type {
  PlacementDestination,
  PlacementDestinationGroup,
  PlacementMachineSetting,
  SessionPlacementChoice,
} from "../../../../pages/sessions/state/operations/placement-choice";
import { IconDirective } from "../../../carbon/icon.directive";
import { RadioMark } from "../../../ui/radio-mark";
import { CloudProfileIcon } from "../cloud-profile-icon";
import { PlacementMachineSettings } from "./placement-machine-settings";

const RESIZE = { duration: 300, easing: "ease-in-out" };
const FADE = { duration: 100, easing: "ease-in-out" };

/** Devices or servers: a short list that a click makes longer. */
@Component({
  selector: "app-placement-group",
  imports: [CloudProfileIcon, IconDirective, PlacementMachineSettings, RadioMark, TranslatePipe],
  template: `
    @let rows = group().rows();
    @if (rows.length > 0) {
      <section class="session-move__group" [attr.aria-label]="group().label()">
        <h3>{{ group().label() }}</h3>
        <div #list class="session-move__list">
          @for (row of rows; track row.key) {
            @let visible = group().visibleRows().includes(row);
            @let selected = choice().selectedKey() === row.key;
            @let settings = selected ? settingsOf(row) : [];
            <div
              class="session-move__entry"
              [class.is-selected]="selected"
              [class.has-configuration]="settings.length > 0"
              [hidden]="!visible"
              [inert]="!visible"
            >
              <button
                type="button"
                role="radio"
                class="session-move__destination"
                [attr.aria-checked]="selected"
                [attr.data-value]="row.key"
                [attr.title]="row.disabledReason ?? null"
                [tabIndex]="choice().focusKey() === row.key ? 0 : -1"
                [disabled]="!!row.disabledReason"
                (click)="select($event, row)"
              >
                <span class="session-move__icon">
                  @if (row.profile; as profile) {
                    <app-cloud-profile-icon [profile]="profile" [size]="20" />
                  } @else {
                    <svg
                      [appIcon]="row.target.kind === 'device' ? icons.monitor : icons.server"
                    ></svg>
                  }
                </span>
                <span class="session-move__identity">
                  <span class="session-move__name">{{ row.label }}</span>
                  @if (row.subtitle) {
                    <span class="session-move__support">{{ row.subtitle }}</span>
                  }
                  @if (row.support) {
                    <span class="session-move__support">{{ row.support }}</span>
                  }
                </span>
                @if (row.profile; as profile) {
                  <span class="session-move__badge">{{ providerOf(profile) }}</span>
                }
                <app-radio-mark [checked]="selected" [disabled]="!!row.disabledReason" />
              </button>
              @if (settings.length > 0) {
                <app-placement-machine-settings
                  [settings]="settings"
                  (settingChange)="choice().selectMachineSetting($event.kind, $event.id)"
                />
              }
            </div>
          }
        </div>
        @if (group().canExpand()) {
          <button
            type="button"
            class="session-move__disclosure"
            [attr.aria-expanded]="group().expanded()"
            (click)="toggle($event)"
          >
            {{ (group().expanded() ? "sessionsView.moveShowLess" : "sessionsView.moveShowMore") | t }}
            <svg [appIcon]="group().expanded() ? icons.chevronUp : icons.chevronDown"></svg>
          </button>
        }
      </section>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlacementGroup {
  readonly choice = input.required<SessionPlacementChoice>();
  readonly group = input.required<PlacementDestinationGroup>();

  protected readonly icons = iconData;
  private readonly injector = inject(Injector);
  private readonly list = viewChild<ElementRef<HTMLElement>>("list");
  private animation: Animation | undefined;
  private changes = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.changes += 1;
      this.animation?.cancel();
    });
  }

  protected settingsOf(row: PlacementDestination): readonly PlacementMachineSetting[] {
    return row.profile ? this.choice().machineSettings() : [];
  }

  protected providerOf(profile: NonNullable<PlacementDestination["profile"]>): string {
    return resolveCloudProfileIconData(profile).label;
  }

  protected select(event: MouseEvent, row: PlacementDestination): void {
    const button = event.currentTarget;
    this.resize(event, button instanceof HTMLElement ? button : undefined);
    this.choice().select(row.key);
  }

  protected toggle(event: MouseEvent): void {
    this.resize(event);
    this.group().toggle();
  }

  /** Follows the list to its next height after the mouse, and never after a key. */
  private resize(event: MouseEvent, focus?: HTMLElement): void {
    const list = this.list()?.nativeElement;
    if (!list) {
      return;
    }
    const change = (this.changes += 1);
    const { height } = list.getBoundingClientRect();
    this.animation?.cancel();
    this.animation = undefined;
    afterNextRender(
      () => {
        if (change !== this.changes || !list.isConnected) {
          return;
        }
        focus?.focus({ preventScroll: true });
        if (event.detail === 0 || typeof list.animate !== "function") {
          return;
        }
        const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
        this.animation = calm
          ? list.animate([{ opacity: 0.6 }, { opacity: 1 }], FADE)
          : list.animate(
              [{ height: `${height}px` }, { height: `${list.scrollHeight}px` }],
              RESIZE,
            );
      },
      { injector: this.injector },
    );
  }
}
