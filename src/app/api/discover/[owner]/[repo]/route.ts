import { GitHubClient } from "@/lib/github/client";
import { HttpError, handleRouteError } from "@/lib/validation";
import { classify, excerpts } from "@/lib/discover";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ owner: string; repo: string }> },
) {
  try {
    const { owner, repo } = await params,
      client = new GitHubClient();
    const meta = await client.getRepository(owner, repo);
    if (meta.private) throw new HttpError(404, "Use a public repository.");
    const branch = meta.default_branch || "main";
    const warnings: string[] = [];
    function warn(area: string, e: unknown) {
      warnings.push(
        area +
          (e instanceof HttpError && [403, 429].includes(e.status)
            ? " limited by GitHub. Retry later."
            : " unavailable. Check GitHub directly."),
      );
      console.warn("discovery", area, e instanceof HttpError ? e.status : 500);
    }
    const [tree, issues] = await Promise.all([
      client.getTreeWithMeta(owner, repo, branch).catch((e) => {
        warn("File list", e);
        return null;
      }),
      client.getIssues(owner, repo, "open", 50).catch((e) => {
        warn("Issues", e);
        return null;
      }),
    ]);
    const paths = new Set(
      (tree?.tree || []).flatMap((t) =>
        t.type === "blob" && t.path ? [t.path] : [],
      ),
    );
    if (tree?.truncated)
      warnings.push(
        "GitHub returned a partial tree. Some paths may be missing.",
      );
    const files = [...paths]
      .filter((p) =>
        /^(?:(?:\.github|docs?)\/)?(?:contributing|development|developers?|setup|readme)(?:\.(md|rst|txt|mdx))?$/i.test(
          p,
        ),
      )
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, 4);
    function rank(p: string) {
      return /contributing/i.test(p) ? 0 : /^readme/i.test(p) ? 1 : 2;
    }
    const docs = await Promise.all(
      files.map(async (path) => {
        try {
          return {
            path,
            sections: excerpts(
              (await client.getFileContent(owner, repo, path, branch)).content,
            ),
          };
        } catch (e) {
          warn(path, e);
          return { path, sections: [] };
        }
      }),
    );
    return Response.json(
      {
        branch,
        description: meta.description,
        language: meta.language || "Unknown",
        stars: meta.stargazers_count,
        forks: meta.forks_count,
        license: meta.license?.spdx_id,
        archived: (meta as { archived?: boolean }).archived,
        files: tree && (!tree.truncated || paths.size) ? paths.size : null,
        docs,
        warnings,
        issues:
          issues
            ?.filter((i) => i.number && i.title && i.state === "open")
            .map((i) => classify(i, meta.language || "Unknown", paths)) ?? null,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=90, stale-while-revalidate=120",
        },
      },
    );
  } catch (e) {
    return handleRouteError(e);
  }
}
