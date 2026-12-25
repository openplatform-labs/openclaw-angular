import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type TemplateRef,
  ViewEncapsulation,
} from "@angular/core";
import type { ArtifactSummary } from "@openclaw/gateway-protocol/schema/artifacts";
import { iconData } from "@ui/components/icon-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { MiddleTruncated } from "../../../shared/ui/middle-truncated";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import { AttachmentFileIcon } from "../../media/attachments/attachment-file-icon";
import { type ChatOutputsInput, createChatOutputs } from "./chat-outputs";

export type OutputIcon = TemplateRef<{ $implicit: ArtifactSummary }>;

/** What the agent made in this session. Desktop and phone differ in the look and in the headings. */
@Component({
  selector: "app-chat-outputs",
  imports: [
    AttachmentFileIcon,
    IconDirective,
    MiddleTruncated,
    NgTemplateOutlet,
    PanelEmptyState,
    TextOverflowDirective,
    TranslatePipe,
  ],
  template: `
    @if (view.visible()) {
      <div
        class="chat-outputs"
        [class.chat-outputs--desktop]="!mobile()"
        [class.chat-outputs--mobile]="mobile()"
      >
        @if (mobile()) {
          @if (view.dashboard()) {
            <section class="chat-outputs__section" [attr.aria-label]="view.labels().dashboards">
              <h3>{{ view.labels().dashboards }}</h3>
              <div class="chat-outputs__group">
                <ng-container [ngTemplateOutlet]="dashboard" />
              </div>
            </section>
          }
          @if (view.files().length) {
            <section class="chat-outputs__section" [attr.aria-label]="view.labels().files">
              <h3>{{ view.labels().files }}</h3>
              <div class="chat-outputs__group"><ng-container [ngTemplateOutlet]="files" /></div>
            </section>
          }
          @if (view.empty(); as empty) {
            <app-panel-empty-state
              presentation="mobile"
              [icon]="icons.file"
              [heading]="empty.heading"
              [description]="empty.description"
            />
          }
        } @else {
          <ng-container [ngTemplateOutlet]="dashboard" />
          <ng-container [ngTemplateOutlet]="files" />
          @if (view.viewAll(); as all) {
            <button
              type="button"
              class="chat-outputs__row chat-outputs__view-all"
              (click)="all.open()"
            >
              <span class="chat-outputs__icon">
                @if (viewAllIcon(); as icon) {
                  <ng-container [ngTemplateOutlet]="icon" />
                } @else {
                  <svg [appIcon]="icons.all"></svg>
                }
              </span>
              <span>{{ all.label }}</span>
            </button>
          }
        }
        @for (status of statuses(); track status.id) {
          <div class="chat-outputs__status" role="status">
            <span>{{ status.message }}</span>
            @if (status.kind === "failed" && status.retry; as retry) {
              <button
                type="button"
                [attr.aria-label]="
                  'chat.attachments.retryFor'
                    | t: { action: ('common.retry' | t), name: status.name }
                "
                (click)="retry()"
              >
                {{ "common.retry" | t }}
              </button>
            }
          </div>
        }
      </div>
    }

    <ng-template #dashboard>
      @if (view.dashboard(); as board) {
        <button
          type="button"
          class="chat-outputs__row chat-outputs__row--dashboard"
          (click)="board.open()"
        >
          <span class="chat-outputs__icon">
            <svg [appIcon]="mobile() ? icons.grid : icons.dashboard"></svg>
          </span>
          <span class="chat-outputs__name" appTextOverflow>{{ board.title }}</span>
          @if (mobile()) {
            <svg class="chat-outputs__chevron" [appIcon]="icons.next"></svg>
          }
        </button>
      }
    </ng-template>
    <ng-template #files>
      @for (file of view.files(); track file.artifact.id) {
        <button
          type="button"
          class="chat-outputs__row"
          [attr.aria-label]="file.name"
          (click)="file.open()"
        >
          <span class="chat-outputs__icon">
            @if (artifactIcon(); as icon) {
              <ng-container
                [ngTemplateOutlet]="icon"
                [ngTemplateOutletContext]="{ $implicit: file.artifact }"
              />
            } @else {
              <app-attachment-file-icon
                mode="preview-with-favicon"
                [filename]="file.name"
                [mimeType]="file.artifact.mimeType"
              />
            }
          </span>
          <app-middle-truncated
            class="chat-outputs__file"
            [head]="file.parts.head"
            [tail]="file.parts.tail"
          />
          @if (mobile()) {
            <svg class="chat-outputs__chevron" [appIcon]="icons.next"></svg>
          }
        </button>
      }
    </ng-template>
  `,
  styleUrl: "./styles/chat-outputs.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatOutputsView {
  readonly outputs = input.required<ChatOutputsInput>();
  readonly presentation = input.required<"desktop" | "mobile">();
  /** In place of the picture of the file type. */
  readonly artifactIcon = input<OutputIcon>();
  readonly viewAllIcon = input<TemplateRef<unknown>>();

  protected readonly icons = {
    all: iconData.folder,
    dashboard: iconData.layoutDashboard,
    file: iconData.fileText,
    grid: iconData.layoutGrid,
    next: iconData.chevronRight,
  };
  protected readonly mobile = computed(() => this.presentation() === "mobile");
  protected readonly view = createChatOutputs(this.outputs, { presentation: this.presentation });
  protected readonly statuses = computed(() => {
    const { dashboards, files } = this.view.labels();
    return [
      { id: "files", name: files, status: this.view.filesStatus() },
      { id: "dashboard", name: dashboards, status: this.view.dashboardStatus() },
    ].flatMap(({ id, name, status }) => (status ? [{ id, name, ...status }] : []));
  });
}

/** The outputs in the details of the desktop: `<app-chat-outputs-desktop [outputs]="outputs()" />`. */
@Component({
  selector: "app-chat-outputs-desktop",
  imports: [ChatOutputsView],
  template: `
    <app-chat-outputs
      presentation="desktop"
      [outputs]="outputs()"
      [artifactIcon]="artifactIcon()"
      [viewAllIcon]="viewAllIcon()"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatOutputsDesktop {
  readonly outputs = input.required<ChatOutputsInput>();
  readonly artifactIcon = input<OutputIcon>();
  readonly viewAllIcon = input<TemplateRef<unknown>>();
}

/** The outputs in the sheet of the phone layout. */
@Component({
  selector: "app-chat-outputs-mobile",
  imports: [ChatOutputsView],
  template: `
    <app-chat-outputs presentation="mobile" [outputs]="outputs()" [artifactIcon]="artifactIcon()" />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatOutputsMobile {
  readonly outputs = input.required<ChatOutputsInput>();
  readonly artifactIcon = input<OutputIcon>();
}
