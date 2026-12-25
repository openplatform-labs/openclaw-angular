import { expect, it } from "vitest";
import acpx from "@ui/../../extensions/acpx/control-ui.session-source.json";
import anthropic from "@ui/../../extensions/anthropic/control-ui.session-source.json";
import codex from "@ui/../../extensions/codex/control-ui.session-source.json";
import opencode from "@ui/../../extensions/opencode/control-ui.session-source.json";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { t } from "@ui/i18n/index.ts";
import { sessionSourcePresentations } from "./session-source-presentation";

it("matches the manifests the plugins ship, in their order", () => {
  expect(sessionSourcePresentations).toEqual([anthropic, codex, opencode, acpx]);
  expect(sessionSourcePresentations.map(({ order }) => order)).toEqual([10, 20, 30, 40]);
});

it("has an English label for every source", () => {
  registerSettingsEnglish();
  for (const { labelKey } of sessionSourcePresentations) {
    expect(t(labelKey)).not.toBe(labelKey);
  }
});
