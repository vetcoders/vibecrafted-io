/**
 * remark-docs-links.mjs — rewrite repo-relative links in mirrored docs.
 *
 * `site/src/content/docs/**` is a verbatim mirror of the upstream
 * `vibecrafted/docs/public/**` catalog (scripts/sync-docs.sh). Upstream docs
 * link relative to their location in the *framework repo*
 * (`../../../Makefile`, `../../installer/IN_APP_UPDATE.md`,
 * `../troubleshooting/doctor.md`). Rendered at `/docs/<basename>/` on the
 * site those hrefs resolve to dead `vibecrafted.io/...` URLs.
 *
 * Editing the mirror would be undone by the next sync, so the fix lives at
 * render time:
 *   - target inside `docs/public/` with a matching doc → `/docs/<basename>/`
 *   - any other repo path → canonical GitHub blob URL on `main`
 * Fragments are preserved. Absolute, external, mailto and in-page links are
 * left alone. Only files under `src/content/docs/` are touched.
 */
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

export const UPSTREAM_BLOB_BASE = 'https://github.com/Loctree/vibecrafted/blob/main/';
const UPSTREAM_DOCS_ROOT = 'docs/public';

function collectDocSlugs(docsDir) {
  const slugs = new Set();
  if (!existsSync(docsDir)) return slugs;
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.mdx?$/.test(entry.name)) slugs.add(entry.name.replace(/\.mdx?$/, ''));
    }
  };
  walk(docsDir);
  return slugs;
}

/**
 * Pure resolver, exported for tests.
 * @param {string} href   raw link href from markdown
 * @param {string} docRel doc path relative to the docs root, e.g. `getting-started/update.md`
 * @param {Set<string>} slugs basenames of docs that exist on the site
 * @returns {string} rewritten href (or the original when untouched)
 */
export function rewriteDocHref(href, docRel, slugs) {
  if (!href || /^(?:[a-z][a-z0-9+.-]*:|\/|#|\?)/i.test(href)) return href;
  const hashAt = href.indexOf('#');
  const target = hashAt === -1 ? href : href.slice(0, hashAt);
  const fragment = hashAt === -1 ? '' : href.slice(hashAt);
  if (!target) return href;

  const fromDir = path.posix.dirname(path.posix.join(UPSTREAM_DOCS_ROOT, docRel.split(path.sep).join('/')));
  const resolved = path.posix.normalize(path.posix.join(fromDir, target));
  if (resolved.startsWith('../')) return href; // escapes the repo; leave for the link checker to flag

  if (resolved.startsWith(`${UPSTREAM_DOCS_ROOT}/`) && /\.mdx?$/.test(resolved)) {
    const slug = path.posix.basename(resolved).replace(/\.mdx?$/, '');
    if (slugs.has(slug)) return `/docs/${slug}/${fragment}`;
  }
  return `${UPSTREAM_BLOB_BASE}${resolved.replace(/\/$/, '')}${fragment}`;
}

export default function remarkDocsLinks(options = {}) {
  const docsDir = path.resolve(options.docsDir ?? path.join(process.cwd(), 'src/content/docs'));
  let slugs;

  return (tree, file) => {
    const filePath = file?.path ? path.resolve(file.path) : '';
    if (!filePath.startsWith(`${docsDir}${path.sep}`)) return;
    slugs ??= collectDocSlugs(docsDir);
    const docRel = path.relative(docsDir, filePath);

    const visit = (node) => {
      if ((node.type === 'link' || node.type === 'definition') && typeof node.url === 'string') {
        node.url = rewriteDocHref(node.url, docRel, slugs);
      }
      if (Array.isArray(node.children)) node.children.forEach(visit);
    };
    visit(tree);
  };
}
