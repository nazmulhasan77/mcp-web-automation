export interface RepoRef {
  owner: string;
  repo: string;
  branch?: string;
}

/**
 * Parses a GitHub URL (or "owner/repo" slug) into owner, repo, and optional branch.
 */
export function parseGitHubUrl(input: string): RepoRef {
  const trimmed = input.trim().replace(/\.git$/i, "");
  const slugMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (slugMatch) {
    return { owner: slugMatch[1], repo: slugMatch[2] };
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error(`Invalid GitHub repository URL or slug: ${input}`);
  }

  if (!url.hostname.includes("github.com")) {
    throw new Error(`Expected a github.com URL, got: ${url.hostname}`);
  }

  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length < 2) {
    throw new Error(`Could not extract owner and repo from URL: ${input}`);
  }

  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, "");
  const branch = parts[2] === "tree" && parts[3] ? parts[3] : undefined;
  return { owner, repo, branch };
}

function getHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "mcp-web-automation",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

async function githubApiGet<T>(path: string): Promise<T> {
  const res = await fetch(`https://api.github.com${path}`, { headers: getHeaders() });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`GitHub API ${res.status} on ${path}: ${body.slice(0, 300)}`);
  }
  return (await res.json()) as T;
}

async function fetchRawFile(
  owner: string,
  repo: string,
  branch: string,
  filePath: string
): Promise<string | null> {
  const cleanPath = filePath.replace(/^\/+/, "");
  const url = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/${cleanPath}`;
  const res = await fetch(url, { headers: getHeaders() });
  if (!res.ok) return null;
  return await res.text();
}

const SETUP_FILES = [
  "README.md",
  "readme.md",
  "package.json",
  "requirements.txt",
  "pyproject.toml",
  "Cargo.toml",
  "go.mod",
  "Dockerfile",
  ".env.example",
];

/**
 * Fetches repo metadata, file tree summary, and key setup files without cloning.
 */
export async function analyzeRepo(repoUrl: string, branchOverride?: string) {
  const { owner, repo, branch: urlBranch } = parseGitHubUrl(repoUrl);
  const meta = await githubApiGet<{
    full_name: string;
    description: string | null;
    default_branch: string;
    language: string | null;
    stargazers_count: number;
    forks_count: number;
    topics?: string[];
    license?: { spdx_id?: string; name?: string } | null;
    html_url: string;
  }>(`/repos/${owner}/${repo}`);

  const branch = branchOverride || urlBranch || meta.default_branch;

  const treeRes = await githubApiGet<{
    tree: Array<{ path: string; type: string; size?: number }>;
    truncated: boolean;
  }>(`/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`);

  const allPaths = treeRes.tree.map((t) => `${t.type === "tree" ? "[dir] " : ""}${t.path}`);
  const fileSet = new Set(treeRes.tree.filter((t) => t.type === "blob").map((t) => t.path));

  const setupContents: Record<string, string> = {};
  for (const candidate of SETUP_FILES) {
    if (fileSet.has(candidate)) {
      const content = await fetchRawFile(owner, repo, branch, candidate);
      if (content !== null) {
        setupContents[candidate] =
          content.length > 6000 ? `${content.slice(0, 6000)}\n...[truncated]` : content;
      }
    }
  }

  return {
    repository: meta.full_name,
    url: meta.html_url,
    description: meta.description,
    defaultBranch: meta.default_branch,
    analyzedBranch: branch,
    language: meta.language,
    stars: meta.stargazers_count,
    forks: meta.forks_count,
    topics: meta.topics ?? [],
    license: meta.license?.spdx_id || meta.license?.name || null,
    totalTreeEntries: treeRes.tree.length,
    treePreview: allPaths.slice(0, 120),
    setupFiles: setupContents,
  };
}

/**
 * Lists files and directories in a GitHub repo without cloning.
 */
export async function getRepoTree(
  repoUrl: string,
  branchOverride?: string,
  pathFilter?: string,
  limit = 200
) {
  const { owner, repo, branch: urlBranch } = parseGitHubUrl(repoUrl);
  let branch = branchOverride || urlBranch;
  if (!branch) {
    const meta = await githubApiGet<{ default_branch: string }>(`/repos/${owner}/${repo}`);
    branch = meta.default_branch;
  }

  const treeRes = await githubApiGet<{
    tree: Array<{ path: string; type: string; size?: number }>;
  }>(`/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`);

  let entries = treeRes.tree;
  if (pathFilter) {
    const q = pathFilter.toLowerCase();
    entries = entries.filter((e) => e.path.toLowerCase().includes(q));
  }

  return {
    repository: `${owner}/${repo}`,
    branch,
    totalMatches: entries.length,
    entries: entries.slice(0, limit),
  };
}

/**
 * Reads a single file from a GitHub repo without cloning.
 */
export async function readRepoFile(
  repoUrl: string,
  filePath: string,
  branchOverride?: string,
  maxLength = 15000
): Promise<string> {
  const { owner, repo, branch: urlBranch } = parseGitHubUrl(repoUrl);
  let branch = branchOverride || urlBranch;
  if (!branch) {
    const meta = await githubApiGet<{ default_branch: string }>(`/repos/${owner}/${repo}`);
    branch = meta.default_branch;
  }

  const content = await fetchRawFile(owner, repo, branch, filePath);
  if (content === null) {
    throw new Error(`File not found: ${filePath} in ${owner}/${repo}@${branch}`);
  }

  return content.length > maxLength
    ? `${content.slice(0, maxLength)}\n\n...[truncated, total ${content.length} chars]`
    : content;
}

/**
 * Searches code inside a GitHub repo using GitHub's code search API.
 */
export async function searchRepoCode(repoUrl: string, query: string, limit = 15) {
  const { owner, repo } = parseGitHubUrl(repoUrl);
  const q = encodeURIComponent(`${query} repo:${owner}/${repo}`);
  const res = await githubApiGet<{
    total_count: number;
    items: Array<{ name: string; path: string; html_url: string }>;
  }>(`/search/code?q=${q}&per_page=${Math.min(limit, 30)}`);

  return {
    repository: `${owner}/${repo}`,
    totalCount: res.total_count,
    matches: res.items.map((item) => ({
      name: item.name,
      path: item.path,
      url: item.html_url,
    })),
  };
}
