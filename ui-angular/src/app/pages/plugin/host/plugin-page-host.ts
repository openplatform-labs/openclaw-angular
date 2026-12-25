import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
} from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerLoginEnglish } from "@ui/i18n/locales/en-login.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { PluginPageOwner } from "@ui/pages/plugin/plugin-page-lifecycle.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { CUSTOM_UI_DISABLED, injectPlugins, PluginView } from "../../../shared/plugin-host";
import { Button } from "../../../shared/ui/button";
import { LoadingState } from "../../../shared/ui/loading-state";
import { UnavailablePage } from "../../../shared/ui/unavailable-page";
import { isLogbookTab, LogbookHost } from "../logbook/logbook-host";
import { isFramePath, PluginFrame } from "./plugin-frame";

registerEnglishCatalog(registerLoginEnglish);
registerEnglishCatalog(registerPluginManagementEnglish);

export type PluginPageMode =
  /** The plugin registered a view. */
  | "native"
  /** The application draws this one itself. */
  | "bundled"
  /** The plugin has a web page, and may show it. */
  | "frame"
  /** The gateway is still to admit the web page. */
  | "pending"
  | "insecure"
  /** Remote access cannot carry the frame. */
  | "remote"
  /** It is not known yet what the plugin has. */
  | "loading"
  | "disabled"
  | "unavailable";

/**
 * The tab of a plugin, from ui/src/pages/plugin/plugin-page.tsx: its native view, its web page in a
 * frame, or why there is neither. Admission of the web page, the renewal of its grant and what it
 * may ask of the application are in PluginPageOwner of ui/src.
 */
@Component({
  selector: "openclaw-plugin-page",
  imports: [
    Button,
    LoadingState,
    LogbookHost,
    PluginFrame,
    PluginView,
    TranslatePipe,
    UnavailablePage,
  ],
  template: `
    @let page = view();
    @switch (page.mode) {
      @case ("native") {
        <openclaw-plugin-view kind="pages" [contributionKey]="page.key" [props]="params()" />
      }
      @case ("bundled") {
        <app-logbook-host />
      }
      @case ("frame") {
        <app-plugin-frame
          [owner]="owner"
          [path]="page.path"
          [label]="page.label"
          [generation]="page.generation"
        />
      }
      @default {
        @if (problem(); as message) {
          <app-unavailable-page
            [heading]="page.label || label() || ('tabs.plugin' | t)"
            [problem]="message.title"
            [description]="message.text"
          >
            <a appButton data-app-route data-panel-action kind="tertiary" [href]="pluginsHref">{{
              "tabs.plugins" | t
            }}</a>
          </app-unavailable-page>
        } @else {
          <app-loading-state />
        }
      }
    }
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginPageHost {
  readonly pluginId = input("");
  readonly tabId = input("");
  readonly params = input<Readonly<Record<string, string>>>({});
  /** Names the page while the gateway offers no such tab. */
  readonly label = input("");

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly plugins = injectPlugins();
  private readonly revision = signal(0);
  protected readonly owner = this.createOwner();
  protected readonly pluginsHref = pathForRoute("plugins", this.context.basePath);

  protected readonly view = computed(() => {
    // The owner and the gateway change in place, and the owner reports both.
    this.revision();
    const { owner } = this;
    const info = owner.tabInfo();
    return {
      mode: this.mode(info),
      key: owner.tabKey(),
      label: info?.label ?? "",
      path: info?.path ?? "",
      generation: owner.pluginFrameGeneration,
    };
  });

  protected readonly problem = computed(() => {
    const { mode } = this.view();
    switch (mode) {
      case "insecure":
        return {
          title: t("login.failure.insecure.pluginTitle"),
          text: t("login.failure.insecure.stepHttps"),
        };
      case "remote":
        return {
          title: t("login.failure.remotePluginFrame.title"),
          text: t("login.failure.remotePluginFrame.summary"),
        };
      case "disabled":
        return {
          title: t("pluginUi.customPluginsDisabled"),
          text: t("pluginUi.customPluginsEnableHint"),
        };
      case "unavailable":
        return {
          title: t("pluginTabs.unavailableTitle"),
          text:
            (this.view().path ? undefined : this.errors()[0]?.message) ??
            t("pluginTabs.unavailableSubtitle"),
        };
      default:
        return undefined;
    }
  });
  private readonly errors = computed(
    () => this.plugins()?.errors.filter(({ pluginId }) => pluginId === this.pluginId()) ?? [],
  );

  constructor() {
    const { owner } = this;
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const stop = this.context.gateway.subscribe(owner.update);
    effect(() => {
      // The element of ui/src has these two as properties, and its browser tests read them.
      Object.assign(element, { pluginId: this.pluginId(), tabId: this.tabId() });
      untracked(owner.update);
    });
    inject(DestroyRef).onDestroy(() => {
      stop();
      owner.dispose();
    });
  }

  private createOwner(): PluginPageOwner {
    const { pluginId, tabId } = this;
    return new PluginPageOwner(
      {
        get pluginId() {
          return pluginId();
        },
        get tabId() {
          return tabId();
        },
      },
      this.context,
      inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
      () => this.revision.update((value) => value + 1),
    );
  }

  private mode(info: ReturnType<PluginPageOwner["tabInfo"]>): PluginPageMode {
    const { owner } = this;
    const key = owner.tabKey();
    const plugins = this.plugins();
    if (plugins?.registrations("pages").some((entry) => entry.key === key)) {
      return "native";
    }
    if (isLogbookTab(info)) {
      return "bundled";
    }
    if (!info?.path) {
      if (
        this.context.gateway.snapshot.phase !== "connected" ||
        plugins?.isLoading(this.pluginId())
      ) {
        return "loading";
      }
      return this.errors().some(({ code }) => code === CUSTOM_UI_DISABLED)
        ? "disabled"
        : "unavailable";
    }
    if (owner.loaderUncarriedFrame(info)) {
      return "remote";
    }
    if (!isFramePath(info.path)) {
      return "unavailable";
    }
    if (info.requiresGatewayAuth !== true) {
      return "frame";
    }
    if (!window.isSecureContext) {
      return "insecure";
    }
    const authKey = owner.externalTabAuthKey(info, false);
    if (owner.externalAuthUnavailableKey === authKey) {
      return "unavailable";
    }
    return owner.externalAuthReadyKey === authKey ? "frame" : "pending";
  }
}
