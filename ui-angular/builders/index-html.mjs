import { CONTROL_UI_BASE_PATH_ATTRIBUTE } from "../../src/gateway/control-ui-bootstrap-contract.ts";
import { insertBootDocument, readBootDocument } from "./boot-document.mjs";
import { loadOriginalBuild } from "./original-build.mjs";

const RELATIVE_ADDRESS =
  /(<(?:script|link)\b[^>]*?\s(?:src|href)=")(?!\/|#|[a-z][a-z\d+.-]*:)(?:\.\/)?([^"]+)/giu;

export const mountOf = (baseHref = "/") => baseHref.replace(/\/+$/u, "");

/**
 * Pages live at any depth, and the content security policy of the gateway forbids `<base>`. So the
 * addresses in index.html become absolute, and `baseHref` is recorded where ui/src looks for it.
 *
 * With `forGateway` the addresses of a build without `baseHref` start with "./", as in the original
 * build: the gateway turns exactly these into addresses below the path at which it serves the UI.
 *
 * `diagrams`, from createDiagramScripts(), adds the hashes that the policy has to allow, and
 * `buildInfo` tells the page which build it is.
 */
export function indexHtmlTransformer(baseHref, { diagrams, buildInfo, forGateway = false } = {}) {
  const mount = mountOf(baseHref);
  const start = forGateway && !mount ? "./" : `${mount}/`;
  return async (html) => {
    const original = await loadOriginalBuild();
    const addressed = html
      .replace(/<base\b[^>]*>\s*/iu, "")
      .replace(RELATIVE_ADDRESS, (_, tag, address) => `${tag}${start}${address}`);
    const mounted = mount
      ? addressed.replace(/<html\b/iu, `<html ${CONTROL_UI_BASE_PATH_ATTRIBUTE}="${mount}"`)
      : addressed;
    const booting = insertBootDocument(
      mounted,
      readBootDocument(original.inlineControlUiStatusSidebar),
    );
    const complete = diagrams ? diagrams.declareHashes(booting) : booting;
    return buildInfo ? original.controlUiBuildIdentityHtml(complete, buildInfo) : complete;
  };
}
