import type { IconName } from "@ui/components/icon-data.ts";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { agentDocuments, fileRole } from "@ui/pages/agents-home/template-workspace-file-roles.ts";

registerEnglishCatalog(registerTemplatesEnglish);

const FIRST_DOCUMENTS = ["SOUL.md", "AGENTS.md"];

export type TemplateWorkspaceFile = {
  readonly name: string;
  readonly icon: IconName;
  readonly excerpt: string | undefined;
  /** What the file does in a workspace, for the help button labelled `aboutLabel`. */
  readonly purpose: string;
  readonly aboutLabel: string;
};

/** Documents with a role in every workspace. `viewAll`: the package has other files too. */
export function templateWorkspaceFiles(
  files: readonly { readonly name: string; readonly excerpt?: string }[],
): { documents: TemplateWorkspaceFile[]; viewAll: boolean } {
  const documents = files.filter((file) => agentDocuments.has(file.name));
  const preferred = FIRST_DOCUMENTS.flatMap((name) =>
    documents.filter((file) => file.name === name),
  );
  return {
    documents: [...preferred, ...documents.filter((file) => !preferred.includes(file))].map(
      (file) => {
        const [icon, role] = fileRole(file.name);
        return {
          name: file.name,
          icon,
          excerpt: file.excerpt,
          purpose: t(`templatesCatalog.filePurpose.${role}`),
          aboutLabel: t("templatesCatalog.aboutFile", { name: file.name }),
        };
      },
    ),
    viewAll: documents.length < files.length,
  };
}
