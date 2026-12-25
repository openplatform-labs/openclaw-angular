import { ChangeDetectionStrategy, Component, computed, forwardRef, input } from "@angular/core";
import { resolveStructuredDraftInitialValue } from "@ui/components/config-form-structured-draft.ts";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import {
  hasConfigSearchCriteria,
  matchesNodeSearch,
  resolveConfigFieldMeta,
} from "@ui/components/config-form.search.ts";
import { schemaType } from "@ui/components/config-form.shared.ts";
import { getLocale } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { ConfigArray } from "./config-array";
import { ConfigBoolean } from "./config-boolean";
import { ConfigSegmented, ConfigSelect } from "./config-choice";
import { ConfigFieldRow } from "./config-field-row";
import { ConfigJsonRow } from "./config-json-input";
import { ConfigObject } from "./config-object";
import { ConfigScalarInput } from "./config-scalar-input";
import { ConfigStructuredDraft } from "./config-structured-draft";
import { isUnsupportedPath, resolveNode } from "./resolve-node";

/**
 * Edits the value at one path of a configuration with the control that its schema asks for:
 *
 *     <app-config-node [params]="{ schema, value, path: ['gateway', 'port'], hints, onPatch, … }" />
 *
 * `onPatch(path, value)` gets every accepted change. It returns false to refuse one, and the control
 * goes back to what it showed. The element takes no box of its own: put it into a settings group.
 */
@Component({
  selector: "app-config-node",
  imports: [
    forwardRef(() => ConfigArray),
    ConfigBoolean,
    ConfigFieldRow,
    ConfigJsonRow,
    forwardRef(() => ConfigObject),
    ConfigScalarInput,
    ConfigSegmented,
    ConfigSelect,
    forwardRef(() => ConfigStructuredDraft),
    TranslatePipe,
  ],
  template: `
    @if (isUnsupported()) {
      <app-config-field-row
        [field]="bareField()"
        [unsupported]="'configForm.unsupportedNode' | t"
        [onOpenRaw]="params().onOpenRaw"
      />
    } @else if (matches()) {
      @if (initialDraft(); as initialValue) {
        <openclaw-config-form-structured-draft
          [identity]="draftIdentity()"
          [sourceIdentity]="params().sourceIdentity ?? params().value"
          [initialValue]="initialValue"
          [params]="resolved()"
        />
      } @else {
        @let current = node();
        @switch (current.kind) {
          @case ("segmented") {
            <app-config-segmented [params]="resolved()" [options]="current.options" />
          }
          @case ("select") {
            <app-config-select [params]="resolved()" [options]="current.options" />
          }
          @case ("object") {
            <app-config-object [params]="resolved()" />
          }
          @case ("array") {
            <app-config-array [params]="resolved()" />
          }
          @case ("boolean") {
            <app-config-boolean [params]="resolved()" />
          }
          @case ("number") {
            <app-config-scalar-input kind="number" stepped [params]="resolved()" />
          }
          @case ("text") {
            <app-config-scalar-input [kind]="current.inputType" [params]="resolved()" />
          }
          @case ("json") {
            <app-config-json-row [params]="resolved()" />
          }
          @case ("unsupported") {
            <app-config-field-row
              [field]="bareField()"
              [unsupported]="'configForm.unsupportedType' | t: { type: type() }"
              [onOpenRaw]="params().onOpenRaw"
            />
          }
        }
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigNode {
  readonly params = input.required<ConfigNodeRenderParams>();

  protected readonly node = computed(() => {
    getLocale();
    return resolveNode(this.params().schema, this.params());
  });
  protected readonly resolved = computed((): ConfigNodeRenderParams => {
    const { schema, shorthandObject } = this.node();
    return { ...this.params(), schema, shorthandObject };
  });
  protected readonly isUnsupported = computed(() =>
    isUnsupportedPath(this.params().unsupported, this.params().path),
  );
  protected readonly matches = computed(() => {
    const params = this.resolved();
    const { searchCriteria: criteria } = params;
    return (
      !criteria || !hasConfigSearchCriteria(criteria) || matchesNodeSearch({ ...params, criteria })
    );
  });
  private readonly draftInputs = computed(
    () => {
      const { isRequired, schema, structuredDraftOwner, value } = this.resolved();
      return { isRequired, schema, structuredDraftOwner, value };
    },
    {
      equal: (previous, next) =>
        previous.schema === next.schema &&
        Object.is(previous.value, next.value) &&
        previous.isRequired === next.isRequired &&
        previous.structuredDraftOwner === next.structuredDraftOwner,
    },
  );
  protected readonly initialDraft = computed(() =>
    resolveStructuredDraftInitialValue(this.draftInputs()),
  );
  protected readonly draftIdentity = computed(() =>
    JSON.stringify(this.params().path.filter((segment) => typeof segment === "string")),
  );
  protected readonly type = computed(() => String(schemaType(this.node().schema)));
  protected readonly bareField = computed(() => {
    getLocale();
    const { hints, path } = this.params();
    const { label } = resolveConfigFieldMeta(path, this.node().schema, hints);
    return { label, path, showLabel: true };
  });
}
