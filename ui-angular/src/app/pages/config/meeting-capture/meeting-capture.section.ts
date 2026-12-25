import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  viewChild,
} from "@angular/core";
import add from "@carbon/icons/es/add/16.js";
import edit from "@carbon/icons/es/edit/16.js";
import renew from "@carbon/icons/es/renew/16.js";
import trashCan from "@carbon/icons/es/trash-can/16.js";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { normalizeOptionalString } from "@openclaw/normalization-core/string-coerce";
import { TRANSCRIPT_SOURCE_LOCATOR_FIELDS } from "@openclaw-src/plugins/manifest-contract-keys.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { COMMUNICATION_SETTINGS_TARGET_IDS } from "@ui/pages/config/settings-targets.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { SettingsNavRow } from "../../../shared/settings-kit/settings-nav-row";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import {
  SettingsEmpty,
  SettingsStatus,
  SettingsValue,
} from "../../../shared/settings-kit/settings-status";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { Button } from "../../../shared/ui/button";
import { ConfigEditorForm } from "../editor/config-editor-form";
import { ConfigPageService } from "../shell/config-page.service";
import { createMeetingCapture } from "./meeting-capture-state";
import { CaptureSourceForm } from "./source-form";

const joined = (parts: readonly unknown[]) =>
  parts.filter((part) => typeof part === "string" && part).join(" · ");

/** Meeting capture, in place of the generated form of `transcripts`. */
@Component({
  selector: "openclaw-meeting-capture-settings",
  imports: [
    Button,
    CaptureSourceForm,
    ConfigEditorForm,
    SettingsDisclosure,
    SettingsEmpty,
    SettingsNavRow,
    SettingsPage,
    SettingsRow,
    SettingsSection,
    SettingsStatus,
    SettingsToggleRow,
    SettingsValue,
    TranslatePipe,
  ],
  templateUrl: "./meeting-capture.section.html",
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingCaptureSection {
  protected readonly page = inject(ConfigPageService);
  protected readonly targetId = COMMUNICATION_SETTINGS_TARGET_IDS.meetingCapture;
  protected readonly icons = { add, edit, renew, trashCan };
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly injector = inject(Injector);
  private readonly sourceForm = viewChild(CaptureSourceForm);
  /** Takes the focus back when the form closes. */
  private opener: HTMLElement | undefined;

  protected readonly capture = createMeetingCapture(this.context, () =>
    this.page.state.mutationDisabled(),
  );
  /** A list, so that another source gets a form of its own. */
  protected readonly drafts = computed(() => {
    const draft = this.capture.draft();
    return draft ? [draft] : [];
  });

  protected readonly observed = computed(() => {
    const status = this.capture.status();
    const state = status ? (status.enabled ? "enabled" : "disabled") : "unknown";
    return t(`meetingCapture.states.${state}`);
  });
  protected readonly latest = computed(() => {
    const status = this.capture.status();
    const saved = status?.latestTranscript;
    return {
      title: saved?.title ?? t(status ? "meetingCapture.noSaved" : "transcripts.unknown"),
      count: saved
        ? t("transcripts.savedCount", { count: String(saved.utteranceCount) })
        : t("transcripts.unknown"),
      utterance: saved && {
        time: saved.lastUtteranceAt
          ? new Date(saved.lastUtteranceAt).toLocaleString()
          : t("transcripts.unknown"),
      },
    };
  });
  protected readonly sources = computed(() =>
    this.capture.sources().map((raw) => {
      const source = asNullableRecord(raw);
      const id = source?.["providerId"];
      const title = source?.["title"];
      const provider = typeof id === "string" ? this.capture.providerOf(id) : undefined;
      return {
        title:
          typeof title === "string"
            ? title
            : (normalizeOptionalString(id) ?? t("transcripts.unknown")),
        description: joined([
          provider?.name,
          ...TRANSCRIPT_SOURCE_LOCATOR_FIELDS.map((key) => source?.[key]),
        ]),
      };
    }),
  );
  protected readonly applied = computed(() =>
    (this.capture.status()?.configuredSources ?? []).map(
      ({ source, startDiagnostic, state, title }) => ({
        title: title ?? source.providerId,
        description: joined([
          ...TRANSCRIPT_SOURCE_LOCATOR_FIELDS.map((key) => source[key]),
          startDiagnostic && t(`meetingCapture.startDiagnostics.${startDiagnostic}`),
        ]),
        state: t(`meetingCapture.states.${state}`),
      }),
    ),
  );
  protected readonly omitted = computed(() =>
    Object.values(this.capture.status()?.omitted ?? {}).reduce((sum, count) => sum + count, 0),
  );

  protected openLibrary(): void {
    this.context.navigate("meetings");
  }

  protected edit(index: number | null, { currentTarget }: Event): void {
    if (this.capture.draft()?.index !== index && currentTarget instanceof HTMLElement) {
      this.opener = currentTarget;
    }
    this.capture.edit(index);
    afterNextRender(() => this.sourceForm()?.focus(), { injector: this.injector });
  }

  protected close(): void {
    this.opener?.focus();
    this.capture.closeDraft();
  }
}
