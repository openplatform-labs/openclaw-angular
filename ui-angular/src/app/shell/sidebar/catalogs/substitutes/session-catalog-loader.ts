import { lazyModule } from "../../session-data/lazy-module";

/**
 * Substitute for ui/src/components/app-sidebar-session-catalog-loader.ts. It loads the catalog
 * functions without the catalog view, which imports what it needs itself.
 */
export const loadSidebarSessionCatalog = lazyModule(() => import("./session-catalog-runtime"));
