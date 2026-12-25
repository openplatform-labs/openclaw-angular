import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor, type IconName } from "../../../shared/ui/icons";
import type { createHostedReasonScroll } from "../places/picker-navigation";
import { DeviceUpdateAction } from "./device-update-action";
import type { SessionMenuItemData } from "./session-menu-item-data";
import { UpdateCommands } from "./update-commands";

type Row = { readonly icon: IconName; readonly text: string; readonly capacity?: boolean };

/** Connects the text that the search field scrolls. */
@Directive({ selector: "[appHostedReason]" })
export class HostedReason {
  readonly guidance = input.required<ReturnType<typeof createHostedReasonScroll>>({
    alias: "appHostedReason",
  });

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => destroyRef.onDestroy(this.guidance().attachReason(element)));
  }
}

/** The card beside a row: the facts of an environment, or why it cannot be used. */
@Component({
  selector: "app-environment-card",
  imports: [DeviceUpdateAction, HostedReason, IconDirective, TranslatePipe, UpdateCommands],
  template: `
    @if (hints(); as hints) {
      <span hidden>{{ hints }}, </span>
    }
    @if (reason(); as reason) {
      @if (guidance(); as guidance) {
        <span class="new-session-page__hosted-reason" [appHostedReason]="guidance">{{
          reason
        }}</span>
      } @else {
        <span>
          @switch (item().remediation) {
            @case ("enable-session-hosting") {
              <div>{{ "newSession.sessionHostingAction" | t }}</div>
              <code class="new-session-page__command"
                >openclaw config set nodeHost.workerRuns.enabled true</code
              >
              <code class="new-session-page__command">openclaw node install --force</code>
            }
            @case ("update-device") {
              @if (!item().updateStatus && !item().onUpdate) {
                <app-update-commands />
              }
            }
            @default {
              {{ reason }}
            }
          }
        </span>
      }
    } @else {
      <strong>{{ item().label }}</strong>
      @for (row of rows(); track $index) {
        <div class="new-session-page__card-row">
          <span class="new-session-page__card-icon" aria-hidden="true">
            <svg [appIcon]="iconFor(row.icon)"></svg>
          </span>
          <span [class.new-session-page__capacity-caption]="row.capacity">{{ row.text }}</span>
        </div>
      }
    }
    @if (item().onUpdate || item().updateStatus) {
      <app-device-update-action [item]="item()" />
    }
  `,
  styleUrl: "./styles/environment-card.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "new-session-page__environment-card" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnvironmentCard {
  readonly item = input.required<SessionMenuItemData>();
  /** For screen readers, in front of everything else. */
  readonly hints = input("");
  /** Why it cannot be used. */
  readonly reason = input<string>();
  /** For a hosted environment, whose reason can be long. */
  readonly guidance = input<ReturnType<typeof createHostedReasonScroll>>();

  protected readonly iconFor = iconFor;
  protected readonly rows = computed((): readonly Row[] => {
    const item = this.item();
    const details = new Set([
      item.description,
      item.provider && !item.disabled ? undefined : item.title,
    ]);
    const rows: readonly { icon: IconName; text: string | undefined; capacity?: boolean }[] = [
      { icon: "info", text: item.summary },
      { icon: "layers", text: item.platform },
      { icon: "info", text: item.sub },
      { icon: "info", text: item.capabilityLabels?.join(", ") },
      {
        icon: item.trust === "persistent" ? "repeat" : "clock",
        text: item.trust && this.trustText(item.trust),
      },
      { icon: "server", text: item.provider },
      { icon: "info", text: item.hardware },
      ...[...details].map((text) => ({ icon: "info" as const, text })),
      { icon: "activity", text: item.capacityLabel, capacity: true },
    ];
    return rows.filter((row): row is Row => Boolean(row.text));
  });

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    // An update holds the size of the card. The next opening measures it again.
    afterNextRender(() => {
      const surface = element.closest<HTMLElement>('[role="tooltip"]');
      if (surface) {
        destroyRef.onDestroy(
          listen(surface, "overlay-show", () => {
            element.style.removeProperty("min-width");
            element.style.removeProperty("min-height");
          }),
        );
      }
    });
  }

  private trustText(trust: NonNullable<SessionMenuItemData["trust"]>): string {
    return t(
      trust === "persistent"
        ? "newSession.persistentEnvironmentHint"
        : "newSession.disposableEnvironmentHint",
    );
  }
}
