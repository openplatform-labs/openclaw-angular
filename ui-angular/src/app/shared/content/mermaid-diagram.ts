import { computed, signal, untracked } from "@angular/core";
import type { MermaidTheme } from "@openclaw/mermaid-renderer";
import { pruneMapToMaxSize } from "@openclaw-src/infra/map-size.ts";
import { registerCodeBlocksEnglish } from "@ui/i18n/locales/en-code-blocks.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import { observeDocumentRootAttributes } from "@ui/lib/reactive/document-root-attributes.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { resolveThemeColor } from "@ui/lib/theme-color.ts";

registerEnglishCatalog(registerCodeBlocksEnglish);

export type { MermaidTheme };

/** The exports of @openclaw/mermaid-renderer that a diagram uses. The SVG it returns is sanitized. */
export type MermaidRenderer = {
  renderMermaidSvg(source: string, theme: MermaidTheme): Promise<string>;
  /** Thrown when the renderer failed, not the diagram source. */
  MermaidTransientError: abstract new (...args: never[]) => Error;
};

export type MermaidStatus = "rendering" | "ready" | "error" | "rendererError" | "imageError";

export type MermaidImage = { url: string; title: string; description: string };

const CACHE_LIMIT = 16;
const diagrams = new Map<string, Promise<string>>();

function currentTheme(): MermaidTheme {
  const root = document.documentElement;
  const styles = getComputedStyle(root);
  const darkMode = root.dataset["themeMode"] === "dark";
  return {
    background: resolveThemeColor(styles, "--card") || (darkMode ? "#181818" : "#ffffff"),
    foreground: resolveThemeColor(styles, "--text") || (darkMode ? "#eeeeee" : "#171717"),
    muted: resolveThemeColor(styles, "--muted") || "#888888",
    border: resolveThemeColor(styles, "--border-hover") || "#888888",
    accent: resolveThemeColor(styles, "--accent") || "#888888",
    fontFamily: styles.getPropertyValue("--font-body").trim() || "system-ui, sans-serif",
    darkMode,
  };
}

function cachedDiagram(
  key: string,
  source: string,
  theme: MermaidTheme,
  renderer: MermaidRenderer,
): Promise<string> {
  let result = diagrams.get(key);
  if (result) {
    diagrams.delete(key);
  } else {
    const rendering = renderer.renderMermaidSvg(source, theme);
    void rendering.catch(() => {
      if (diagrams.get(key) === rendering) {
        diagrams.delete(key);
      }
    });
    result = rendering;
  }
  diagrams.set(key, result);
  pruneMapToMaxSize(diagrams, CACHE_LIMIT);
  return result;
}

/**
 * State and actions of one diagram, from ui/src/components/markdown-mermaid.tsx without its view.
 * It follows the document theme until destroy().
 */
export class MermaidDiagram {
  readonly #source = signal("");
  readonly #status = signal<MermaidStatus>("rendering");
  readonly #image = signal<MermaidImage | undefined>(undefined);
  readonly #copied = signal<boolean | undefined>(undefined);
  readonly #sourceRequested = signal(false);
  readonly #expanded = signal(false);
  readonly #expansions = signal(0);

  readonly source = this.#source.asReadonly();
  readonly status = this.#status.asReadonly();
  /** Kept while a theme change renders again, and removed on a new source or a failure. */
  readonly image = this.#image.asReadonly();
  /** The result of the last copy; undefined until a copy of the current source finishes. */
  readonly copied = this.#copied.asReadonly();
  readonly title = computed(() => this.#image()?.title || t("chat.mermaid.title"));
  /** The text to show in a role="status" element, if any. */
  readonly message = computed(() => {
    const status = this.#status();
    return status === "ready" || (status === "rendering" && this.#image())
      ? undefined
      : t(`chat.mermaid.${status}`);
  });
  /** The source replaces the diagram on request, and whenever rendering failed. */
  readonly sourceVisible = computed(
    () => this.#sourceRequested() || !["ready", "rendering"].includes(this.#status()),
  );
  /** Whether to show the enlarged diagram. It returns with the next image after a new source. */
  readonly expanded = computed(() => this.#expanded() && this.#image() !== undefined);
  /** How often it was enlarged. Tells a view that it was closed and at once enlarged again. */
  readonly expansions = this.#expansions.asReadonly();

  readonly #host: HTMLElement;
  readonly #renderer: MermaidRenderer;
  readonly #stopTheme: () => void;
  #request = "";
  #copyAttempt = 0;
  #destroyed = false;

  constructor(host: HTMLElement, source: string, renderer: MermaidRenderer) {
    this.#host = host;
    this.#renderer = renderer;
    this.#source.set(source);
    this.#stopTheme = observeDocumentRootAttributes(
      document,
      ["data-theme", "data-theme-mode", "style"],
      () => this.#render(),
    );
    this.#render();
  }

  setSource(source: string): void {
    if (this.#destroyed || source === untracked(this.#source)) {
      return;
    }
    this.#source.set(source);
    this.#copied.set(undefined);
    this.#releaseImage();
    this.#render();
  }

  /** Loads the renderer again after it failed. */
  retry(): void {
    if (untracked(this.#status) === "rendererError") {
      this.#request = "";
      this.#render();
    }
  }

  showSource(visible: boolean): void {
    this.#sourceRequested.set(visible);
  }

  /** Has no effect while there is no diagram to enlarge. */
  expand(): void {
    if (untracked(this.#image) && !untracked(this.#expanded)) {
      this.#expanded.set(true);
      this.#expansions.update((count) => count + 1);
    }
  }

  closeExpanded(): void {
    this.#expanded.set(false);
  }

  /** Call from the image's error event. An address that was replaced meanwhile no longer counts. */
  imageFailed(url: string): void {
    if (untracked(this.#image)?.url === url) {
      this.#fail("imageError");
    }
  }

  async copySource(): Promise<void> {
    const attempt = ++this.#copyAttempt;
    const source = untracked(this.#source);
    const isCurrent = () =>
      !this.#destroyed &&
      this.#host.isConnected &&
      attempt === this.#copyAttempt &&
      untracked(this.#source) === source;
    const copied = await copyToClipboard(source, isCurrent);
    if (isCurrent()) {
      this.#copied.set(copied);
    }
  }

  destroy(): void {
    this.#destroyed = true;
    this.#stopTheme();
    this.#releaseImage();
  }

  #render(): void {
    const source = untracked(this.#source);
    const theme = currentTheme();
    const request = JSON.stringify([source, theme]);
    if (request === this.#request) {
      return;
    }
    this.#request = request;
    this.#status.set("rendering");
    const isCurrent = () => !this.#destroyed && this.#request === request;
    cachedDiagram(request, source, theme, this.#renderer).then(
      (svg) => {
        if (isCurrent()) {
          this.#accept(svg);
        }
      },
      (error: unknown) => {
        if (isCurrent()) {
          this.#fail(
            error instanceof this.#renderer.MermaidTransientError ? "rendererError" : "error",
          );
        }
      },
    );
  }

  #accept(svg: string): void {
    this.#releaseImage();
    const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
    const metadata = (name: string) =>
      [...root.children].find((child) => child.localName === name)?.textContent?.trim() ?? "";
    this.#image.set({
      url: URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })),
      title: metadata("title"),
      description: metadata("desc"),
    });
    this.#status.set("ready");
  }

  #fail(status: MermaidStatus): void {
    this.#releaseImage();
    this.#status.set(status);
  }

  #releaseImage(): void {
    const image = untracked(this.#image);
    if (image) {
      URL.revokeObjectURL(image.url);
      this.#image.set(undefined);
    }
  }
}
