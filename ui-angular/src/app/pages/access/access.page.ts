import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
} from "@angular/core";
import { registerAccessEnglish } from "@ui/i18n/locales/en-access.ts";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { projectOwner } from "@ui/lib/reactive/projection.ts";
import { accessParamsFromSearch } from "@ui/pages/access/access-location.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { ROUTE_PAGE, type RoutePageStatus } from "../../shell/outlet/route-page";
import { ACCESS_HOST, accessHost } from "./access-host.token";
import { People } from "./people/people";

registerEnglishCatalog(registerAccessEnglish);
registerEnglishCatalog(registerOpenClawIdDialogsEnglish);

/**
 * Remote access through OpenClaw ID. `?member=<id>&device=<key>` shows one member,
 * `?request=member:<id>` or `node:<id>` one request. Without OpenClaw ID there is no such page.
 */
@Component({
  selector: "app-access-page",
  imports: [People],
  template: `<app-access-people [params]="params()" />`,
  providers: [{ provide: ACCESS_HOST, useFactory: accessHost }],
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccessPage {
  readonly routeId = input.required<string>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly route = inject(ROUTE_PAGE);
  private readonly config = projectOwner(this.context.config, (owner) => owner.current);
  protected readonly params = computed(() => accessParamsFromSearch(this.route.location().search));

  constructor() {
    const lifetime = new AbortController();
    inject(DestroyRef).onDestroy(() => lifetime.abort());
    const loaded = signal<RoutePageStatus>({ kind: "pending" });
    const load = async (): Promise<void> => {
      try {
        await this.context.config.refresh({ ifNeeded: true, signal: lifetime.signal });
        loaded.set({ kind: "ready" });
      } catch (error) {
        if (!lifetime.signal.aborted) loaded.set({ kind: "error", error });
      }
    };
    this.route.connect({
      status: computed<RoutePageStatus>(() => {
        const status = loaded();
        return status.kind === "ready" && this.config.read().openclawIdEnabled !== true
          ? { kind: "not-found" }
          : status;
      }),
      reload: load,
    });
    void load();
  }
}
