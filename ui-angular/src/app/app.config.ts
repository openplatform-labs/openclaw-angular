import { APP_BASE_HREF } from "@angular/common";
import {
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
  type ApplicationConfig,
} from "@angular/core";
import {
  provideRouter,
  RouteReuseStrategy,
  UrlSerializer,
  withComponentInputBinding,
  withDisabledInitialNavigation,
} from "@angular/router";
import { routes } from "./app.routes";
import { provideUiDialogs } from "./core/dialogs/ui-dialogs";
import { CONTROL_UI_BASE_PATH } from "./core/routing/base-path";
import { PageReuseStrategy } from "./core/routing/page-reuse.strategy";
import { connectPluginTabRoutes } from "./core/routing/plugin-tab-routes";
import { RawUrlSerializer } from "./core/routing/raw-url-serializer";
import { provideApplicationContext } from "./core/runtime/application-context.providers";
import { ROLE_MAKE_PERMANENT_DIALOG } from "./chat/questions-approvals/questions/views/role-make-permanent";
import { lazyRoleMakePermanentDialog } from "./pages/roles/dialogs/lazy-make-permanent";
import { provideContentViews } from "./shared/content-views/provide-content-views";
import { TitleTooltips } from "./shared/floating/title-tooltips";
import { providePersonReferences } from "./shared/identity/person-reference-element";
import { ShellRootService } from "./shell/root/shell-root.service";
import { provideNativeLinkMenu } from "./shell/sidebar/frame/native-link-menu";
import { provideUpdateConfirmation } from "./shell/updates/update-confirmation";

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    // The start opens the first page, once it knows which one.
    provideRouter(routes, withComponentInputBinding(), withDisabledInitialNavigation()),
    { provide: UrlSerializer, useClass: RawUrlSerializer },
    { provide: RouteReuseStrategy, useClass: PageReuseStrategy },
    {
      provide: APP_BASE_HREF,
      useFactory: () => `${inject(CONTROL_UI_BASE_PATH)}/`,
    },
    provideUiDialogs(),
    provideUpdateConfirmation(),
    provideContentViews(),
    providePersonReferences(),
    provideNativeLinkMenu(),
    { provide: ROLE_MAKE_PERMANENT_DIALOG, useFactory: lazyRoleMakePermanentDialog },
    provideAppInitializer(() => {
      inject(TitleTooltips).start();
      connectPluginTabRoutes();
      void inject(ShellRootService).start();
    }),
    provideApplicationContext(),
  ],
};
