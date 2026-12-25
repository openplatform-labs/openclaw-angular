import {
  DestroyRef,
  inject,
  provideEnvironmentInitializer,
  type EnvironmentProviders,
} from "@angular/core";
import type { ExpandedMarkdownTable } from "./markdown-table-dialog";
import type { MermaidDiagram, MermaidRenderer } from "./mermaid-diagram";

/** Removes what the view added. */
export type ReleaseView = () => void;

/** The parts of rendered markdown that need a component. */
export type MarkdownViews = {
  /** Opens a table in a modal dialog. */
  tableDialog: (table: ExpandedMarkdownTable) => ReleaseView;
  /** Shows a diagram and its controls inside `host`. Pass @openclaw/mermaid-renderer as renderer. */
  mermaid: {
    renderer: MermaidRenderer;
    mount: (host: HTMLElement, diagram: MermaidDiagram) => ReleaseView;
  };
  /** Shows a template's icon inside `host`, in front of the link text. */
  templateArtwork: (host: HTMLElement, packageName: string) => ReleaseView;
};

export type MarkdownViewLoaders = {
  [Name in keyof MarkdownViews]?: () => Promise<MarkdownViews[Name]>;
};

let loaders: MarkdownViewLoaders = {};

/**
 * Supplies the components for rendered markdown. `create` runs in an injection context. Without
 * a view, expanding a table reports an error and a diagram shows its source with an error.
 */
export function provideMarkdownViews(create: () => MarkdownViewLoaders): EnvironmentProviders {
  return provideEnvironmentInitializer(() => {
    const provided = create();
    loaders = provided;
    inject(DestroyRef).onDestroy(() => {
      if (loaders === provided) {
        loaders = {};
      }
    });
  });
}

/** Rejects when the view is missing or cannot be loaded. The caller has to show that. */
export async function loadMarkdownView<Name extends keyof MarkdownViews>(
  name: Name,
): Promise<MarkdownViews[Name]> {
  const load: MarkdownViewLoaders[Name] = loaders[name];
  if (!load) {
    throw new Error(`No markdown view is registered for "${name}".`);
  }
  return load();
}
