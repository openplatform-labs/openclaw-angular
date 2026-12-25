import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { GatewayService } from "../core/gateway/gateway.service";
import { TranslatePipe } from "../core/i18n/translate.pipe";
import { formatLocation } from "../core/routing/route-location";
import { NavigationService } from "../core/routing/navigation.service";

/** Stands in for a page that has not been ported. */
@Component({
  selector: "app-route-placeholder",
  imports: [TranslatePipe],
  template: `
    <h1>{{ routeId() }}</h1>
    <p>{{ address() }}</p>
    <p>{{ "common.probe" | t }}: {{ gateway.phase() }}</p>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoutePlaceholder {
  readonly routeId = input.required<string>();
  protected readonly gateway = inject(GatewayService);
  private readonly navigation = inject(NavigationService);
  protected readonly address = computed(() => formatLocation(this.navigation.location()));
}
