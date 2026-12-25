import { computed, DestroyRef, inject, signal } from "@angular/core";
import { isGatewayProtocolResponseError } from "@openclaw/gateway-client/browser";
import type { AgentsAvatarGenerateResult } from "@openclaw/gateway-protocol";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import {
  imageToAvatarDataUrl,
  svgToAvatarDataUrl,
  type AvatarDataUrlResult,
} from "@ui/pages/agents/avatar-image.ts";

registerEnglishCatalog(registerSettingsEnglish);

export type AvatarPickerMode = "bot" | "generate" | "upload";
export type AvatarCandidate = { name: string; description: string; dataUrl: string };

export type AvatarPickerInput = {
  disabled: () => boolean;
  /** Draws a character of `@ui/components/lobster-pet-palettes.ts`; the view owns the artwork. */
  loadPreset: (paletteId: string) => Promise<HTMLImageElement | null>;
  generate: (prompt: string) => Promise<AgentsAvatarGenerateResult>;
  select: (dataUrl: string) => void;
  upload: (file: File) => void;
  /** Takes a generated picture at once, as the dialog that creates an agent does. */
  selectGenerated?: boolean;
  /** The picture taken from here no longer applies. */
  onReset?: () => void;
};

/** Chooses, generates or uploads the picture of an agent. Call it in an injection context. */
export function createAvatarPicker(input: AvatarPickerInput) {
  const mode = signal<AvatarPickerMode>("bot");
  const prompt = signal("");
  const selected = signal<string | null>(null);
  const candidate = signal<AvatarCandidate | null>(null);
  const operation = signal<object | null>(null);
  const error = signal<string | null>(null);
  const busy = computed(() => operation() !== null);

  const retire = () => {
    operation.set(null);
    error.set(null);
    candidate.set(null);
  };
  inject(DestroyRef).onDestroy(retire);

  async function run<T>(prepare: () => Promise<T>, publish: (value: T) => void): Promise<void> {
    retire();
    const current = {};
    operation.set(current);
    try {
      const value = await prepare();
      if (operation() === current && !input.disabled()) {
        publish(value);
      }
    } catch (cause) {
      if (operation() === current) {
        const message = formatUiError(cause);
        if (!isGatewayProtocolResponseError(cause)) {
          error.set(message);
        } else if (!input.disabled()) {
          showToast({ severity: "error", message });
        }
      }
    } finally {
      if (operation() === current) {
        operation.set(null);
      }
    }
  }

  return {
    mode: mode.asReadonly(),
    prompt: prompt.asReadonly(),
    /** The character that was taken, until another picture replaces it. */
    selected: selected.asReadonly(),
    /** A generated picture that was not taken yet, or the taken one with `selectGenerated`. */
    candidate: candidate.asReadonly(),
    busy,
    error: error.asReadonly(),
    canGenerate: computed(() => !input.disabled() && !busy() && prompt().trim() !== ""),
    changeMode(next: AvatarPickerMode): void {
      retire();
      mode.set(next);
    },
    setPrompt(value: string): void {
      if (candidate() && input.selectGenerated) {
        candidate.set(null);
        input.onReset?.();
      }
      prompt.set(value);
    },
    async selectPreset(paletteId: string): Promise<void> {
      if (input.disabled() || busy()) {
        return;
      }
      await run(
        async () => {
          const image = await input.loadPreset(paletteId);
          return requireImage(
            image
              ? imageToAvatarDataUrl(image, image.naturalWidth, image.naturalHeight)
              : { ok: false, reason: "unusable" },
          );
        },
        (dataUrl) => {
          input.select(dataUrl);
          selected.set(paletteId);
        },
      );
    },
    async generate(): Promise<void> {
      const submitted = prompt().trim();
      if (!submitted || input.disabled() || busy()) {
        return;
      }
      await run(
        async () => {
          const { name, description, svg } = await input.generate(submitted);
          return { name, description, dataUrl: requireImage(await svgToAvatarDataUrl(svg)) };
        },
        (generated) => {
          if (input.selectGenerated) {
            input.select(generated.dataUrl);
            selected.set(null);
          }
          candidate.set(generated);
        },
      );
    },
    discard(): void {
      candidate.set(null);
    },
    take(): void {
      const picture = candidate();
      if (picture && !input.disabled()) {
        input.select(picture.dataUrl);
        selected.set(null);
        candidate.set(null);
      }
    },
    upload(file: File): void {
      if (!input.disabled()) {
        retire();
        selected.set(null);
        input.upload(file);
      }
    },
    reset(): void {
      retire();
      prompt.set("");
      selected.set(null);
      input.onReset?.();
    },
  };
}

export type AvatarPicker = ReturnType<typeof createAvatarPicker>;

function requireImage(result: AvatarDataUrlResult): string {
  if (!result.ok) {
    throw new Error(
      t(
        result.reason === "too-detailed"
          ? "agents.identity.imageTooDetailed"
          : "agents.identity.imageUnusable",
      ),
    );
  }
  return result.dataUrl;
}
