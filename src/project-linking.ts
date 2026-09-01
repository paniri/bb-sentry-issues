export type LocalProjectIdentity = {
  id: string;
  name: string;
  path: string;
  repositories: string[];
};

export type AutomaticLocalProjectLink = {
  localProjectId: string;
  repository: string;
};

function repositoryPath(path: string): string | null {
  let value = path.trim().replace(/^\/+|\/+$/gu, "").replace(/\.git$/iu, "");
  if (value === "") return null;
  try {
    value = decodeURIComponent(value);
  } catch {
    return null;
  }
  const parts = value.split("/").filter((part) => part !== "");
  if (parts.length === 0 || parts.some((part) => part === "." || part === ".." || /[\u0000-\u001f]/u.test(part))) {
    return null;
  }
  return parts.join("/");
}

/** Returns the repository path from a git remote without retaining its host or credentials. */
export function parseGitRemoteRepository(remote: string): string | null {
  const input = remote.trim();
  if (input === "") return null;

  const scp = input.includes("://")
    ? null
    : input.match(/^(?:[^@\s/:]+@)?[^:\s/]+:([^\s?#]+)$/u);
  if (scp !== null) return repositoryPath(scp[1]);

  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    return null;
  }
  if (!["git:", "http:", "https:", "ssh:"].includes(parsed.protocol) || parsed.search !== "" || parsed.hash !== "") {
    return null;
  }
  return repositoryPath(parsed.pathname);
}

function repositoryName(repository: string): string | null {
  const path = repositoryPath(repository);
  return path?.split("/").at(-1)?.toLowerCase() ?? null;
}

/**
 * Finds a unique exact repository match. A basename match is only accepted when
 * one BB project owns that name; otherwise the caller must ask the user to link
 * the project manually.
 */
export function automaticLocalProjectLink(
  projectSlug: string,
  projects: readonly LocalProjectIdentity[],
): AutomaticLocalProjectLink | null {
  const target = projectSlug.trim().toLowerCase();
  if (target === "") return null;

  const matches = new Map<string, AutomaticLocalProjectLink>();
  for (const project of projects) {
    for (const repository of project.repositories) {
      const identity = repositoryPath(repository);
      const name = repositoryName(repository);
      if (identity === null || name === null) continue;
      if (identity.toLowerCase() !== target && name !== target) continue;
      const current = matches.get(project.id);
      if (current === undefined || identity.localeCompare(current.repository) < 0) {
        matches.set(project.id, {
          localProjectId: project.id,
          repository: identity,
        });
      }
    }
  }
  return matches.size === 1 ? [...matches.values()][0] ?? null : null;
}
