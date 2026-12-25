import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type {
  ExecutionIdentityContextV1,
  PrincipalRefV1,
} from "@openclaw/gateway-protocol/schema/audit-run";
import { t } from "@ui/lib/reactive/i18n.ts";
import { activityRunInspectorSelectorHref } from "@ui/pages/activity/run-inspector-model.ts";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import { evidenceTone, type EvidenceState, type RunValue, type TagTone } from "./run-labels";
import { RunValues } from "./run-values";

type Fact = {
  readonly label: string;
  readonly state: EvidenceState;
  readonly values?: readonly RunValue[];
  readonly reason?: string;
};
type FactView = Fact & {
  readonly tone: TagTone;
  readonly stateLabel: string;
  readonly stateDescription: string;
};

function text(name: string, value: string | number): RunValue {
  return { label: t(`activity.runInspector.values.${name}`), value, ref: "text" };
}

function reference(name: string, value: string | undefined, href?: string): RunValue[] {
  return value
    ? [{ label: t(`activity.runInspector.values.${name}`), value, ref: "mono", href }]
    : [];
}

function principal(value: PrincipalRefV1 | undefined): RunValue[] {
  return value
    ? [
        ...(value.displayLabel ? [text("label", value.displayLabel)] : []),
        text("kind", value.kind),
        ...reference("principalReference", value.principalRef),
        ...reference("domainReference", value.domainRef),
      ]
    : [];
}

function listFacts<T>(
  items: readonly T[],
  names: { list: string; item: string; none: string },
  fact: (item: T) => Pick<Fact, "state" | "values">,
): Fact[] {
  return items.length === 0
    ? [
        {
          label: t(`activity.runInspector.facts.${names.list}`),
          state: "absent",
          reason: t(`activity.runInspector.reasons.${names.none}`),
        },
      ]
    : items.map((item, index) => ({
        label: t(`activity.runInspector.facts.${names.item}`, { index: String(index + 1) }),
        ...fact(item),
      }));
}

function lineageValues(context: ExecutionIdentityContextV1, basePath: string): RunValue[] {
  const { lineage } = context;
  if (!lineage) {
    return [];
  }
  const parent = lineage.parentRunId;
  return [
    text("depth", lineage.depth),
    ...reference(
      "parentRunReference",
      parent,
      parent ? activityRunInspectorSelectorHref({ kind: "run", id: parent }, basePath) : undefined,
    ),
    ...reference("parentExecutionReference", lineage.parentExecutionId),
    ...reference("parentContextReference", lineage.parentContextId),
    ...reference("delegationReference", lineage.delegationRef),
    ...principal(lineage.parentAgentPrincipal),
  ];
}

function identityFacts(context: ExecutionIdentityContextV1, basePath: string): Fact[] {
  const { trustDomain, ingress, invoker, representedSubject, sponsor, lineage } = context;
  const label = (name: string) => t(`activity.runInspector.facts.${name}`);
  return [
    {
      label: label("trustDomain"),
      state: trustDomain.state,
      values: [
        text("kind", trustDomain.kind),
        ...reference("domainReference", trustDomain.domainRef),
      ],
    },
    {
      label: label("ingress"),
      state: ingress.state,
      values: [
        text("kind", ingress.kind),
        ...reference("owningBoundary", ingress.boundary),
        ...reference("sourceReference", ingress.sourceRef),
      ],
    },
    {
      label: label("invoker"),
      state: invoker.state,
      values: principal(invoker.principal),
      reason:
        invoker.state === "absent" ? t("activity.runInspector.reasons.invokerAbsent") : undefined,
    },
    {
      label: label("representedSubject"),
      state: representedSubject?.state ?? "absent",
      values: principal(representedSubject?.principal),
    },
    {
      label: label("sponsor"),
      state: sponsor?.state ?? "absent",
      values: [
        ...principal(sponsor?.principal),
        ...reference("relationshipReference", sponsor?.relationshipRef),
      ],
    },
    {
      label: label("agentDefinition"),
      state: context.agentDefinition.state,
      values: [
        ...reference("definitionReference", context.agentDefinition.definitionRef),
        ...reference("revisionReference", context.agentDefinition.revisionRef),
      ],
    },
    {
      label: label("agentPrincipal"),
      state: "present",
      values: principal(context.agentPrincipal),
    },
    {
      label: label("runtimeInstance"),
      state: context.runtimeInstance.state,
      values: [
        text("kind", context.runtimeInstance.kind),
        ...reference("runtimeReference", context.runtimeInstance.runtimeRef),
      ],
    },
    ...listFacts(
      context.applicableGrants,
      { list: "applicableGrants", item: "applicableGrant", none: "noGrants" },
      (grant) => ({ state: grant.state, values: reference("grantReference", grant.grantRef) }),
    ),
    ...listFacts(
      context.assurance,
      { list: "assuranceEvidence", item: "assuranceEvidenceItem", none: "noAssurance" },
      (assurance) => ({
        state: "present",
        values: [
          text("kind", assurance.kind),
          text("strength", assurance.strength),
          ...reference("evidenceReference", assurance.evidenceRef),
        ],
      }),
    ),
    {
      label: label("lineage"),
      state: lineage ? "present" : "absent",
      values: lineageValues(context, basePath),
      reason: lineage ? undefined : t("activity.runInspector.reasons.noLineage"),
    },
  ];
}

/** Who and what took part in a run, and how sure that is. */
@Component({
  selector: "app-run-identity-facts",
  imports: [CdsTag, RunValues],
  template: `
    <dl class="run-inspector__facts">
      @for (fact of facts(); track $index) {
        <div class="run-inspector__fact" [attr.data-state]="fact.state">
          <dt>
            <span>{{ fact.label }}</span>
            <span role="img" [attr.aria-label]="fact.stateDescription"
              ><cds-tag size="sm" [type]="fact.tone">{{ fact.stateLabel }}</cds-tag></span
            >
          </dt>
          <dd>
            @if (fact.values?.length) {
              <app-run-values [values]="fact.values ?? []" />
            }
            @if (fact.reason; as reason) {
              <p class="run-inspector__reason">{{ reason }}</p>
            }
          </dd>
        </div>
      }
    </dl>
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunIdentityFacts {
  readonly context = input.required<ExecutionIdentityContextV1>();
  readonly basePath = input.required<string>();

  protected readonly facts = computed(() =>
    identityFacts(this.context(), this.basePath()).map((fact): FactView => {
      const stateLabel = t(`activity.runInspector.evidenceState.${fact.state}`);
      return {
        ...fact,
        reason:
          fact.reason ??
          (fact.state === "present"
            ? undefined
            : t(`activity.runInspector.reasons.${fact.state}`, {
                label: fact.label.toLowerCase(),
              })),
        tone: evidenceTone(fact.state),
        stateLabel,
        stateDescription: t("activity.runInspector.evidenceStateLabel", { state: stateLabel }),
      };
    }),
  );
}
