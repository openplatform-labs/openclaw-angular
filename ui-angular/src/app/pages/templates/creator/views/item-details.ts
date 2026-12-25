import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerTemplateCreatorEnglish } from "@ui/i18n/locales/en-template-creator.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { FilePreviewDocument } from "../../../../shared/content-views/file-preview-document";
import { RetryAction } from "../../../../shared/settings-kit/links";
import { TemplateDetailGroup } from "../../parts/detail-group";
import type { TemplateItemDetails } from "../template-item-details";

registerEnglishCatalog(registerTemplateCreatorEnglish);

/** One file, package, server or automation of a template, before it is published or imported. */
@Component({
  selector: "app-template-item-details",
  imports: [FilePreviewDocument, RetryAction, TemplateDetailGroup, TranslatePipe],
  template: `
    @let item = details();
    @switch (item.kind) {
      @case ("file") {
        <app-template-detail-group>
          @if (item.content !== null) {
            <app-file-preview-document [path]="item.path" [content]="item.content" />
          } @else {
            <p role="status">{{ item.note }}</p>
          }
        </app-template-detail-group>
      }
      @case ("package") {
        @if (item.message) {
          <div class="message" role="status">
            {{ item.message }}
            @if (item.status === "error") {
              <app-retry-action (retry)="retry.emit()" />
            }
          </div>
        }
        @if (item.description) {
          <app-template-detail-group [heading]="'templatesDraft.description' | t">
            <p>{{ item.description }}</p>
          </app-template-detail-group>
        }
        @if (item.skill; as skill) {
          <app-template-detail-group [heading]="skill.title">
            @if (skill.content !== null) {
              <app-file-preview-document path="SKILL.md" [content]="skill.content" />
            } @else {
              <p role="status">{{ skill.note }}</p>
            }
          </app-template-detail-group>
        }
      }
      @case ("automation") {
        <app-template-detail-group [heading]="'templatesDraft.schedule' | t">
          <p>{{ item.schedule }}</p>
        </app-template-detail-group>
        <app-template-detail-group [heading]="'templatesDraft.message' | t">
          <strong>{{ item.name }}</strong>
          <p>{{ item.installation }}</p>
          <p class="prompt">{{ item.message }}</p>
        </app-template-detail-group>
      }
      @case ("text") {
        <app-template-detail-group>
          <p>{{ item.text }}</p>
        </app-template-detail-group>
      }
    }
    @if (properties(); as properties) {
      <app-template-detail-group [heading]="properties.heading | t">
        <dl>
          @for (row of properties.rows; track $index) {
            <div>
              <dt>{{ row.label }}</dt>
              <dd>{{ row.value }}</dd>
            </div>
          }
        </dl>
      </app-template-detail-group>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 20px;
    }

    .message {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }

    p {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .prompt {
      margin-top: 12px;
      white-space: pre-wrap;
    }

    dl {
      margin: 0;
    }

    dl > div {
      display: grid;
      grid-template-columns: minmax(0, 108px) minmax(0, 1fr);
      gap: 16px;
      padding: 10px 0;
    }

    dt {
      color: var(--muted);
      font-size: 13px;
    }

    dd {
      margin: 0;
      font-size: 14px;
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateItemDetailsView {
  readonly details = input.required<TemplateItemDetails>();
  readonly retry = output();

  protected readonly properties = computed(() => {
    const item = this.details();
    if (item.kind === "connection") {
      return { heading: "templatesDraft.connectionDetails", rows: item.properties };
    }
    return item.kind === "package" && item.properties
      ? { heading: "templatesDraft.packageDetails", rows: item.properties }
      : null;
  });
}
