import {
  EnvironmentInjector,
  inject,
  runInInjectionContext,
  type EnvironmentProviders,
} from "@angular/core";
import { provideMarkdownViews } from "../content/markdown-views";
import type { MermaidRenderer } from "../content/mermaid-diagram";

export type ContentViewsOptions = {
  /** Loads what draws the diagrams, instead of packages/mermaid-renderer. For tests. */
  readonly mermaidRenderer?: () => Promise<MermaidRenderer>;
};

/**
 * Registers the parts of rendered markdown that are components: the dialog of a table, diagrams
 * and the icons of templates. Add it to the providers of the app once. Each part loads on first use.
 */
export function provideContentViews({
  mermaidRenderer = () => import("@openclaw/mermaid-renderer"),
}: ContentViewsOptions = {}): EnvironmentProviders {
  return provideMarkdownViews(() => {
    const injector = inject(EnvironmentInjector);
    const create = <T>(view: () => T): T => runInInjectionContext(injector, view);
    return {
      tableDialog: async () => {
        const { createTableDialogView } = await import("./table-dialog");
        return create(() => createTableDialogView());
      },
      mermaid: async () => {
        const [{ createMermaidView }, renderer] = await Promise.all([
          import("./mermaid-view"),
          mermaidRenderer(),
        ]);
        return create(() => createMermaidView(renderer));
      },
      templateArtwork: async () => {
        const { createTemplateArtworkView } = await import("./template-artwork-view");
        return create(() => createTemplateArtworkView());
      },
    };
  });
}
