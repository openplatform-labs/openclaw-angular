import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import type { ProviderProfiles } from "../state/provider-profiles";
import { keepMovedFocus } from "./moved-focus";

/** The limits of several accounts side by side. A column can be moved to change the order. */
@Component({
  selector: "section[appAccountUsageChart]",
  imports: [CdsTag, SettingsStatus, TranslatePipe],
  templateUrl: "./account-usage-chart.html",
  styleUrl: "./account-usage-chart.css",
  host: {
    class: "model-providers__usage-bars",
    "[attr.data-sorting]": "columns().grabbed() === null ? null : ''",
    "(keydown.escape)": "selected.set(null)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountUsageChart {
  readonly chart = input.required<NonNullable<ReturnType<ProviderProfiles["chart"]>>>();
  readonly profiles = input.required<ProviderProfiles>();

  protected readonly columns = computed(() => this.profiles().columns);
  protected readonly selected = signal<{ id: string; label: string } | null>(null);
  protected readonly detail = computed(() => {
    const selected = this.selected();
    return this.chart()
      .tracks.find(({ label }) => label === selected?.label)
      ?.segments.find(({ id }) => id === selected?.id)?.detail;
  });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected translate(index: number): string | null {
    const columns = this.columns();
    return columns.grabbed() === null ? null : `${columns.offset(index)}px`;
  }

  protected start(event: PointerEvent, index: number): void {
    this.columns().start(event, index, this.host.nativeElement);
  }

  protected moveByKey(event: KeyboardEvent, index: number): void {
    this.columns().moveByKey(event, index);
    keepMovedFocus(event.currentTarget, this.injector);
  }

  protected toggleAccount(event: MouseEvent, id: string): void {
    if (this.columns().acceptsClick(event)) {
      this.profiles().toggleAccount(id);
    }
  }

  protected toggleDetail(event: MouseEvent, id: string, label: string): void {
    if (this.columns().acceptsClick(event)) {
      this.selected.update((current) =>
        current?.id === id && current.label === label ? null : { id, label },
      );
    }
  }

  protected isSelected(id: string, label: string): boolean {
    const selected = this.selected();
    return selected?.id === id && selected.label === label;
  }
}
