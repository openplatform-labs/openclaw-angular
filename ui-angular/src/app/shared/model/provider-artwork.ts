import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { inferControlUiPublicAssetPath } from "@ui/app/public-assets.ts";
import { providerFallbackLetter } from "@ui/components/provider-icon-data.ts";

const publicIcon = (name: string) =>
  inferControlUiPublicAssetPath(`provider-icons/ProviderIcon-${name}.svg`);

/** The brand mark of a provider in its own colour, or else in the colour of the text around it. */
@Component({
  selector: "app-provider-asset",
  template: "",
  host: {
    "aria-hidden": "true",
    "[attr.data-provider-icon]": "icon()",
    "[style.--provider-icon-url]": "url()",
  },
  styles: `
    :host {
      display: block;
      width: 100%;
      height: 100%;
      background: currentColor;
      mask: var(--provider-icon-url) center / contain no-repeat;
    }

    :host([data-provider-icon="codex"]) {
      color: var(--brand-codex);
    }

    :host([data-provider-icon="claude"]) {
      color: var(--brand-claude);
    }

    :host([data-provider-icon="gemini"]) {
      color: var(--brand-google);
    }

    :host(
      :is(
        [data-provider-icon="llamacpp"],
        [data-provider-icon="lmstudio"],
        [data-provider-icon="ollama"],
        [data-provider-icon="opencode"],
        [data-provider-icon="opencodego"],
        [data-provider-icon="pi"]
      )
    ) {
      color: var(--text-strong);
    }

    /* The only mark of several colours. */
    :host([data-provider-icon="llmman"]) {
      background: var(--provider-icon-url) center / contain no-repeat;
      mask: none;
    }

    @media (forced-colors: active) {
      :host(:not([data-provider-icon="llmman"])) {
        background: CanvasText;
        forced-color-adjust: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProviderAsset {
  /** From `resolveProviderIconName()`. */
  readonly icon = input.required<string>();
  protected readonly url = computed(() => `url("${publicIcon(this.icon())}")`);
}

/** The first letter of a provider without artwork. */
@Component({
  selector: "app-provider-fallback-icon",
  template: "{{ letter() }}",
  host: {
    "aria-hidden": "true",
    "[style.width.px]": "size()",
    "[style.height.px]": "size()",
    "[style.font-size.px]": "size() * 0.45",
  },
  styles: `
    :host {
      display: inline-grid;
      flex: none;
      place-items: center;
      border: 1px solid color-mix(in srgb, currentColor 48%, transparent);
      border-radius: var(--radius-sm);
      color: var(--muted);
      font-weight: 700;
      line-height: 1;
      vertical-align: middle;
    }

    @media (forced-colors: active) {
      :host {
        border-color: CanvasText;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProviderFallbackIcon {
  readonly label = input.required<string>();
  readonly size = input(20);
  protected readonly letter = computed(() => providerFallbackLetter(this.label()));
}
