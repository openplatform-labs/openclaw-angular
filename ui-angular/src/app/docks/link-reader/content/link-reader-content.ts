import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { ControlUiLinkReaderDocument } from "@openclaw-src/shared/control-ui-link-reader.js";
import type { ReaderReadyView, ReaderSection } from "@ui/components/link-reader-panel-view.ts";
import { linkReaderAuthorHref } from "@ui/components/link-reader-response.ts";
import type { LinkReaderTarget } from "@ui/components/link-reader-target.ts";
import { registerLinkReaderEnglish } from "@ui/i18n/locales/en-link-reader.ts";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Popover, PopoverBody, PopoverTrigger } from "../../../shared/floating/popover";
import { createReturningFocus } from "../../../shared/panel/returning-focus";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { ReaderExternalAction } from "./external-action";
import { ReaderAvatar } from "./reader-avatar";
import { ReaderChecks } from "./reader-checks";
import { ReaderComment } from "./reader-comment";
import { ReaderDate } from "./reader-date";
import { ReaderFile } from "./reader-file";
import { type LoadImage, ReaderMarkdown } from "./reader-markdown";
import { ReaderSection as ReaderListSection } from "./reader-section";

registerEnglishCatalog(registerLinkReaderEnglish);

type SectionKey = "overview" | ReaderSection;

/** In the order of the page. */
const SECTIONS = ["checks", "overview", "files", "discussion"] as const;
/** The values of data-reader-section. */
const SECTION_NAMES = {
  checks: "checks",
  overview: "overview",
  files: "files",
  discussion: "comments",
} as const satisfies Record<SectionKey, string>;
const CHECK_STATES = {
  failure: "linkReader.checkFailure",
  pending: "linkReader.checkPending",
  success: "linkReader.checkSuccess",
  neutral: undefined,
  unavailable: undefined,
} as const;
const SHOWN_CO_AUTHORS = 3;

type SectionLink = {
  readonly section: SectionKey;
  readonly label: string;
  readonly count?: number;
  readonly status?: string;
  readonly statusLabel?: string;
};

/** The page of a pull request, an issue or what else a reader gives, in the scroller `.lr-content`. */
@Component({
  selector: "app-link-reader-content",
  imports: [
    Button,
    IconButton,
    InlineAlert,
    NgTemplateOutlet,
    Popover,
    PopoverBody,
    PopoverTrigger,
    ReaderAvatar,
    ReaderChecks,
    ReaderComment,
    ReaderDate,
    ReaderExternalAction,
    ReaderFile,
    ReaderListSection,
    ReaderMarkdown,
    TranslatePipe,
  ],
  templateUrl: "./link-reader-content.html",
  styleUrls: [
    "./styles/document.css",
    "./styles/section.css",
    "./styles/checks.css",
    "./styles/files.css",
    "./styles/comments.css",
    "./styles/markdown.css",
    "./styles/fold.css",
    "./styles/forced-colors.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinkReaderContent {
  readonly detail = input.required<ControlUiLinkReaderDocument>();
  readonly target = input.required<LinkReaderTarget>();
  readonly loadImage = input<LoadImage>();
  /** The sections that load later, with their state. */
  readonly sections = input<ReaderReadyView["sections"]>();
  readonly refreshing = input(false);
  readonly refreshDisabled = input(false);
  readonly notice = input<string>();
  readonly refresh = output();
  readonly loadSection = output<ReaderSection>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly refreshIcon = iconFor("refresh");
  protected readonly checksExpanded = signal(false);
  protected readonly current = signal<SectionKey>("overview");

  protected readonly message = computed(() => (this.refreshing() ? undefined : this.notice()));
  protected readonly announcement = computed(() =>
    this.refreshing() ? t("linkReader.refreshingSaved") : this.message(),
  );
  protected readonly subtitle = computed(
    () => this.detail().subtitle ?? this.target().reader.label,
  );
  /** " #42" or the commit at the end of the subtitle, which stays readable when that is cut. */
  protected readonly reference = computed(
    () => / (?:#\d+|· [\da-f]{12})$/i.exec(this.subtitle())?.[0] ?? "",
  );
  protected readonly place = computed(() =>
    this.subtitle().slice(0, this.subtitle().length - this.reference().length),
  );
  protected readonly authorHref = computed(() =>
    linkReaderAuthorHref(this.detail().authorUrl, this.detail().url),
  );
  private readonly coAuthorCount = computed(() =>
    Math.max(this.detail().coAuthors?.length ?? 0, this.detail().coAuthorCount ?? 0),
  );
  protected readonly coAuthors = computed(
    () => this.detail().coAuthors?.slice(0, SHOWN_CO_AUTHORS) ?? [],
  );
  protected readonly hiddenCoAuthors = computed(
    () => this.coAuthorCount() - this.coAuthors().length,
  );
  protected readonly coAuthorNames = computed(() => {
    const named = this.detail().coAuthors ?? [];
    const unnamed = this.coAuthorCount() - named.length;
    const names = named.map((author) => author.name).join(", ");
    return `${names}${unnamed ? ` +${unnamed}` : ""}`.trim();
  });
  protected readonly facts = computed(
    () => this.detail().metadata?.filter((item) => !item.tone) ?? [],
  );
  protected readonly totals = computed(() =>
    (this.detail().metadata ?? [])
      .filter((item) => item.tone)
      // "+12" is clear without its label.
      .map((item) => ({ ...item, short: /^[+−-]\d/.test(item.value) })),
  );
  /** Said once for the whole page, unless a part already says what is missing. */
  protected readonly partial = computed(() => {
    const { partial, bodyTruncated, filesTruncated, commentsTruncated, checks, files, comments } =
      this.detail();
    return (
      partial === true &&
      !bodyTruncated &&
      !filesTruncated &&
      !commentsTruncated &&
      !checks?.truncated &&
      !files?.some((file) => file.patchTruncated) &&
      !comments?.some((comment) => comment.bodyTruncated || comment.context?.diffTruncated)
    );
  });
  protected readonly checksFailed = computed(() => this.sections()?.checks === "error");
  protected readonly links = computed(() => {
    const detail = this.detail();
    const sections = this.sections();
    const links: SectionLink[] = [{ section: "overview", label: t("linkReader.overview") }];
    if (detail.checks || sections?.checks) {
      const state = detail.checks?.state;
      const label = state && CHECK_STATES[state];
      links.push({
        section: "checks",
        label: t("linkReader.checks"),
        status: state ?? "loading",
        statusLabel: label && t(label),
      });
    }
    if (detail.files || sections?.files) {
      links.push({
        section: "files",
        label: t("linkReader.filesShort"),
        count: detail.filesTotal ?? detail.files?.length,
      });
    }
    if (detail.comments || sections?.discussion) {
      links.push({
        section: "discussion",
        label: t("linkReader.discussion"),
        count: detail.commentsTotal ?? detail.comments?.length,
      });
    }
    return links;
  });

  private readonly keepFocus = createReturningFocus(
    () => !this.refreshing() && !this.refreshDisabled(),
    ".lr-content",
  );
  private readonly navigation = viewChild<ElementRef<HTMLElement>>("navigation");

  constructor() {
    const destroyRef = inject(DestroyRef);
    const owner = {};
    // In a narrow panel the bar is wider than its place. A count that arrives makes it wider still.
    afterRenderEffect(() => {
      this.current();
      this.links();
      const bar = this.navigation()?.nativeElement;
      const link = bar?.querySelector("[aria-current]");
      if (bar && link) {
        const { left, right } = link.getBoundingClientRect();
        const frame = bar.getBoundingClientRect();
        bar.scrollLeft += Math.min(0, left - frame.left) + Math.max(0, right - frame.right);
      }
    });
    afterNextRender(() => {
      const port = this.element.closest<HTMLElement>(".lr-content");
      if (port) {
        const measure = () => {
          const section = this.sectionAt(port);
          return () => this.current.set(section);
        };
        const stop = listen(port, "scroll", () => scheduleLayout(owner, measure), {
          passive: true,
        });
        destroyRef.onDestroy(() => {
          stop();
          cancelLayout(owner);
        });
      }
    });
  }

  /** The button is disabled meanwhile, and gets the focus back. */
  protected refreshItem(event: Event): void {
    this.keepFocus(event);
    this.refresh.emit();
  }

  protected goTo(section: SectionKey): void {
    if (section !== "overview") {
      this.loadSection.emit(section);
    }
    if (section === "checks") {
      this.checksExpanded.set(true);
    }
    const destination = this.sectionElement(section);
    destination?.focus({ preventScroll: true });
    destination?.scrollIntoView({ block: "start" });
  }

  private sectionElement(section: SectionKey): HTMLElement | null {
    return this.element.querySelector(`[data-reader-section="${SECTION_NAMES[section]}"]`);
  }

  /** The section below the navigation, which stays at the top. */
  private sectionAt(port: HTMLElement): SectionKey {
    const navigation = untracked(this.navigation)?.nativeElement;
    const line = (navigation?.getBoundingClientRect().bottom ?? 0) + 24;
    let current: SectionKey = "overview";
    for (const section of SECTIONS) {
      // Folded checks are above the text, but are not what is read.
      if (section === "checks" && !untracked(this.checksExpanded)) {
        continue;
      }
      const element = this.sectionElement(section);
      if (element && element.getBoundingClientRect().top <= line) {
        current = section;
      }
    }
    if (port.scrollTop > 0 && port.scrollTop + port.clientHeight >= port.scrollHeight - 2) {
      return (
        (["discussion", "files"] as const).find((section) => this.sectionElement(section)) ??
        current
      );
    }
    return current;
  }
}
