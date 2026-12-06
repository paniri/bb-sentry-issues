import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  CircleX,
  Eye,
  EyeOff,
  ExternalLink,
  GitBranch,
  Info,
  Link2,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import type { PluginMessageDirectiveProps, NewThreadRequest } from "@get-bb/plugin-sdk";
import { definePluginApp, experimental_NewThreadComposer as NewThreadComposer, experimental_useAppPanel, UrlLink, useBbNavigate, useRealtime, useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "./server";
import { automaticLocalProjectLink } from "./project-linking";
import type { LocalProjectIdentity } from "./project-linking";
import { canonicalSentryBaseUrl, issueBadgeEntries, issueRouteKey, splitProjectSlugs } from "./sentry-core";
import type {
  SentryAggregatedIssueWithTriage,
  SentryConnectionHealth,
  SentryConnectionTestResult,
  SentryIssue,
  SentryIssueStatus,
  SentryEventSummary,
  SentryIssueDetail,
  SentryIssueCard,
  SentryIssueTriageSummary,
  SentryIssueWithTriage,
  SentrySafeValue,
  SentryTriageThreadLink,
  SentryProject,
  IssueBadgeSeverity,
} from "./sentry-core";

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});
const numberFormatter = new Intl.NumberFormat();

const controlClass = "mt-1.5 block w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-ring focus:ring-2 focus:ring-ring/30";
const compactControlClass = "block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none transition-colors focus:border-ring focus:ring-2 focus:ring-ring/30";
const secondaryButtonClass = "inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";
const primaryButtonClass = "inline-flex items-center justify-center gap-2 rounded-lg bg-foreground px-3.5 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";
const heroButtonClass = "inline-flex items-center justify-center gap-2 rounded-lg border border-background/20 bg-background/10 px-3 py-2 text-sm font-medium text-background transition-colors hover:bg-background/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-background/70 dark:border-foreground/20 dark:bg-foreground/10 dark:text-foreground dark:hover:bg-foreground/20 dark:focus-visible:ring-foreground/70 disabled:cursor-not-allowed disabled:opacity-60";
const quietButtonClass = "inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";
const panelClass = "rounded-2xl border border-border/80 bg-card shadow-sm";

type ActionButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: LucideIcon;
  variant?: "primary" | "secondary" | "quiet" | "danger" | "hero";
};

function ActionButton({ children, className = "", icon: Icon, variant = "secondary", ...props }: ActionButtonProps) {
  const variantClass = variant === "primary"
    ? primaryButtonClass
    : variant === "hero"
      ? heroButtonClass
    : variant === "quiet"
      ? quietButtonClass
      : variant === "danger"
        ? secondaryButtonClass.replace("text-foreground", "text-destructive").replace("hover:bg-muted", "hover:bg-destructive/10")
        : secondaryButtonClass;
  return (
    <button {...props} className={`${variantClass} ${className}`.trim()}>
      {Icon === undefined ? null : <Icon aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />}
      {children}
    </button>
  );
}

function SectionHeading({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        {Icon === undefined ? null : (
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <Icon aria-hidden="true" className="size-4" strokeWidth={2} />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          {description === undefined ? null : <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

function EmptyState({
  icon: Icon = Info,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className={`${panelClass} border-dashed px-5 py-10 text-center`}>
      <span className="mx-auto flex size-10 items-center justify-center rounded-xl bg-muted text-muted-foreground">
        <Icon aria-hidden="true" className="size-5" strokeWidth={1.8} />
      </span>
      <h2 className="mt-4 text-sm font-semibold text-foreground">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-md text-sm leading-6 text-muted-foreground">{description}</p>
      {action === undefined ? null : <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  detail?: string;
  icon?: LucideIcon;
}) {
  return (
    <div className={`${panelClass} min-w-0 px-4 py-3.5`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        {Icon === undefined ? null : <Icon aria-hidden="true" className="size-4 text-muted-foreground" strokeWidth={2} />}
      </div>
      <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{value}</p>
      {detail === undefined ? null : <p className="mt-0.5 text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}

type SentryConnection = {
  cacheId: string | null;
  id: string;
  label: string;
  orgSlug: string;
  projectSlugs: string[];
  projectLinks: SentryProjectLink[];
  baseUrl: string;
  filters: SentryFilters;
  configured: boolean;
  health: SentryConnectionHealth;
  issueStatusWriteProjectSlugs: string[];
};

type SentryProjectLink = {
  projectSlug: string;
  localProjectId: string;
};

type LocalProject = LocalProjectIdentity;

type SentryFilters = {
  environment: string;
  timeRange: "1h" | "24h" | "7d" | "14d" | "30d";
  query: string;
  limit: "10" | "20" | "50";
};

const defaultFilters: SentryFilters = {
  environment: "",
  timeRange: "24h",
  query: "",
  limit: "20",
};

function connectionEditorKey(connection?: SentryConnection): string {
  if (connection === undefined) return "new";
  return JSON.stringify({
    id: connection.id,
    label: connection.label,
    orgSlug: connection.orgSlug,
    projectSlugs: connection.projectSlugs,
    projectLinks: connection.projectLinks,
    baseUrl: connection.baseUrl,
    filters: connection.filters,
  });
}

const severityLabels: Record<IssueBadgeSeverity, string> = {
  error: "Error",
  warning: "Warning",
  info: "Info",
};
const severityBadgeClasses: Record<IssueBadgeSeverity, string> = {
  error: "bg-red-100 text-red-700 ring-1 ring-inset ring-red-200 dark:bg-red-500/15 dark:text-red-300 dark:ring-red-400/30",
  warning: "bg-amber-100 text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30",
  info: "bg-sky-100 text-sky-700 ring-1 ring-inset ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/30",
};
const severityHeroBadgeClasses: Record<IssueBadgeSeverity, string> = {
  error: "bg-red-500/20 text-red-100 ring-1 ring-inset ring-red-300/40 dark:bg-red-500/20 dark:text-red-200 dark:ring-red-400/40",
  warning: "bg-amber-500/20 text-amber-100 ring-1 ring-inset ring-amber-300/40 dark:bg-amber-500/20 dark:text-amber-200 dark:ring-amber-400/40",
  info: "bg-sky-500/20 text-sky-100 ring-1 ring-inset ring-sky-300/40 dark:bg-sky-500/20 dark:text-sky-200 dark:ring-sky-400/40",
};
const severityRailClasses: Record<IssueBadgeSeverity, string> = {
  error: "bg-red-500 dark:bg-red-400",
  warning: "bg-amber-500 dark:bg-amber-400",
  info: "bg-sky-500 dark:bg-sky-400",
};
const severitySignalClasses: Record<IssueBadgeSeverity, string> = {
  error: "border-red-400/30 bg-red-500/15 text-red-100 dark:border-red-400/30 dark:bg-red-500/15 dark:text-red-200",
  warning: "border-amber-400/30 bg-amber-500/15 text-amber-100 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-200",
  info: "border-sky-400/30 bg-sky-500/15 text-sky-100 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-200",
};
const severityIcons: Record<IssueBadgeSeverity, LucideIcon> = {
  error: CircleX,
  warning: TriangleAlert,
  info: Info,
};

type IssueRoute =
  | { view: "issues" }
  | { view: "issue"; connectionId: string; projectSlug: string; issueId: string };

type IssueStatusFilter = "all" | "unresolved" | "resolved" | "ignored";
const defaultIssueStatusFilter: IssueStatusFilter = "unresolved";
const ALL_PROJECTS_VALUE = "__all_projects__";

type DisplayIssue = SentryIssueWithTriage | SentryAggregatedIssueWithTriage;
type IssueScope =
  | { kind: "all" }
  | { kind: "target"; connectionId: string; projectSlug: string };

function isAggregatedIssue(issue: DisplayIssue): issue is SentryAggregatedIssueWithTriage {
  return "connectionId" in issue;
}

function badgeSeverityForIssue(issue: Pick<SentryIssue, "severity">): IssueBadgeSeverity {
  if (issue.severity === "fatal" || issue.severity === "error") return "error";
  if (issue.severity === "warning") return "warning";
  return "info";
}

function parseIssueRoute(subPath: string): IssueRoute {
  const parts = subPath.split("/").filter(Boolean);
  if (parts.length !== 4 || parts[0] !== "issue") return { view: "issues" };
  try {
    const connectionId = decodeURIComponent(parts[1] ?? "");
    const projectSlug = decodeURIComponent(parts[2] ?? "");
    const issueId = decodeURIComponent(parts[3] ?? "");
    if (connectionId === "" || projectSlug === "" || issueId === "") return { view: "issues" };
    return { view: "issue", connectionId, projectSlug, issueId };
  } catch {
    return { view: "issues" };
  }
}

function issueSubPath(connectionId: string, projectSlug: string, issueId: string): string {
  return issueRouteKey(connectionId, projectSlug, issueId);
}

function formatDate(value: string | null): string {
  if (value === null) return "Unknown";
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? value : dateFormatter.format(timestamp);
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function healthLabel(connection: SentryConnection): string {
  if (!connection.configured) return "Needs setup";
  switch (connection.health.status) {
    case "healthy":
      return "Healthy";
    case "degraded":
      return "Partial failure";
    case "failed":
      return "Unavailable";
    default:
      return "Not checked";
  }
}

function healthClass(connection: SentryConnection): string {
  if (!connection.configured) return "bg-muted text-foreground";
  switch (connection.health.status) {
    case "healthy":
      return "bg-accent text-accent-foreground";
    case "degraded":
      return "bg-muted text-foreground";
    case "failed":
      return "bg-destructive/10 text-destructive";
    default:
      return "bg-muted text-muted-foreground";
  }
}

function healthTime(value: string | null): string {
  return value === null ? "Never" : formatDate(value);
}

function useConnections() {
  const rpc = useRpc<typeof rpcContract>();
  const [connections, setConnections] = useState<SentryConnection[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++requestId.current;
    setLoading(true);
    try {
      const nextConnections = (await rpc.call("getConnections")).connections;
      if (request !== requestId.current) return;
      setConnections(nextConnections);
      setError(null);
    } catch (cause) {
      if (request === requestId.current) setError(errorMessage(cause));
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [rpc]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { connections, error, loading, refresh };
}

function useIssues(scope: IssueScope | null) {
  const rpc = useRpc<typeof rpcContract>();
  const [issues, setIssues] = useState<DisplayIssue[] | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [complete, setComplete] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);

  const hasScope = scope !== null;
  const allProjects = scope?.kind === "all";
  const connectionId = scope?.kind === "target" ? scope.connectionId : null;
  const projectSlug = scope?.kind === "target" ? scope.projectSlug : null;

  const applyResult = (result: {
    issues: DisplayIssue[];
    fetchedAt: string;
    fromCache: boolean;
    warning: string | null;
    hasMore: boolean;
    complete: boolean;
  }) => {
    setIssues(result.issues);
    setFetchedAt(result.fetchedAt);
    setFromCache(result.fromCache);
    setWarning(result.warning);
    setHasMore(result.hasMore);
    setComplete(result.complete);
    setError(null);
  };

  const refresh = useCallback(async (force = false) => {
    const request = ++requestId.current;
    if (!hasScope) {
      setIssues(null);
      setFetchedAt(null);
      setFromCache(false);
      setWarning(null);
      setComplete(true);
      setHasMore(false);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const result = allProjects
        ? await rpc.call(force ? "refreshAllIssues" : "listAllIssues", null)
        : await rpc.call(force ? "refreshIssues" : "listIssues", {
          connectionId: connectionId!,
          projectSlug: projectSlug!,
        });
      if (request !== requestId.current) return;
      applyResult(result);
    } catch (cause) {
      if (request !== requestId.current) return;
      setWarning(null);
      setError(errorMessage(cause));
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [allProjects, connectionId, hasScope, projectSlug, rpc]);

  const loadMore = useCallback(async (): Promise<boolean> => {
    const request = ++requestId.current;
    if (scope === null) return false;
    setLoading(true);
    try {
      const result = allProjects
        ? await rpc.call("loadMoreAllIssues", null)
        : await rpc.call("loadMoreIssues", {
          connectionId: connectionId!,
          projectSlug: projectSlug!,
        });
      if (request !== requestId.current) return false;
      applyResult(result);
      return true;
    } catch (cause) {
      if (request !== requestId.current) return false;
      setError(errorMessage(cause));
      return false;
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [allProjects, connectionId, projectSlug, rpc, scope]);

  useEffect(() => {
    setIssues(null);
    setFetchedAt(null);
    setFromCache(false);
    setWarning(null);
    setComplete(true);
    setHasMore(false);
    setError(null);
  }, [allProjects, connectionId, projectSlug]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const onIssuesChanged = useCallback(() => {
    void refresh();
  }, [refresh]);
  useRealtime("issues-changed", onIssuesChanged);
  const onTriageChanged = useCallback(() => {
    void refresh();
  }, [refresh]);
  useRealtime("triage-changed", onTriageChanged);

  return { issues, fetchedAt, fromCache, warning, complete, hasMore, error, loading, refresh, loadMore };
}

function useLocalProjects() {
  const rpc = useRpc<typeof rpcContract>();
  const [projects, setProjects] = useState<LocalProject[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++requestId.current;
    setLoading(true);
    try {
      const nextProjects = (await rpc.call("getLocalProjects", null)).projects;
      if (request !== requestId.current) return;
      setProjects(nextProjects);
      setError(null);
    } catch (cause) {
      if (request === requestId.current) setError(errorMessage(cause));
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [rpc]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { projects, error, loading, refresh };
}

function useIssueDetail(
  connectionId: string | null,
  projectSlug: string | null,
  issueId: string | null,
) {
  const rpc = useRpc<typeof rpcContract>();
  const [issue, setIssue] = useState<SentryIssueDetail | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);

  const refresh = useCallback(async (force = false) => {
    const request = ++requestId.current;
    if (connectionId === null || projectSlug === null || issueId === null) {
      setIssue(null);
      setFetchedAt(null);
      setFromCache(false);
      setWarning(null);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const result = await rpc.call(force ? "refreshIssueDetail" : "getIssueDetail", {
        connectionId,
        projectSlug,
        issueId,
      });
      if (request !== requestId.current) return;
      setIssue(result.issue);
      setFetchedAt(result.fetchedAt);
      setFromCache(result.fromCache);
      setWarning(result.warning);
      setError(null);
    } catch (cause) {
      if (request === requestId.current) setError(errorMessage(cause));
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [connectionId, issueId, projectSlug, rpc]);

  useEffect(() => {
    setIssue(null);
    setFetchedAt(null);
    setFromCache(false);
    setWarning(null);
    setError(null);
  }, [connectionId, issueId, projectSlug]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { issue, fetchedAt, fromCache, warning, error, loading, refresh };
}
function useIssueEvent(
  connectionId: string | null,
  projectSlug: string | null,
  issueId: string | null,
  eventId: string | null,
) {
  const rpc = useRpc<typeof rpcContract>();
  const [event, setEvent] = useState<SentryEventSummary | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++requestId.current;
    if (connectionId === null || projectSlug === null || issueId === null || eventId === null) {
      setEvent(null);
      setFetchedAt(null);
      setFromCache(false);
      setWarning(null);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setEvent(null);
    setError(null);
    try {
      const result = await rpc.call("getIssueEvent", {
        connectionId,
        projectSlug,
        issueId,
        eventId,
      });
      if (request !== requestId.current) return;
      setEvent(result.event);
      setFetchedAt(result.fetchedAt);
      setFromCache(result.fromCache);
      setWarning(result.warning);
    } catch (cause) {
      if (request !== requestId.current) return;
      setWarning(null);
      setError(errorMessage(cause));
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [connectionId, eventId, issueId, projectSlug, rpc]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { event, fetchedAt, fromCache, warning, error, loading, refresh };
}

function useTriageThreads(
  connectionId: string | null,
  projectSlug: string | null,
  issueId: string | null,
) {
  const rpc = useRpc<typeof rpcContract>();
  const [threads, setThreads] = useState<SentryTriageThreadLink[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++requestId.current;
    if (connectionId === null || projectSlug === null || issueId === null) {
      setThreads([]);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const nextThreads = (await rpc.call("getTriageThreads", {
        connectionId,
        projectSlug,
        issueId,
      })).threads;
      if (request !== requestId.current) return;
      setThreads(nextThreads);
      setError(null);
    } catch (cause) {
      if (request === requestId.current) setError(errorMessage(cause));
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [connectionId, issueId, projectSlug, rpc]);

  useEffect(() => {
    setThreads([]);
    setError(null);
  }, [connectionId, issueId, projectSlug]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!threads.some((thread) => triageThreadStatusPresentation(thread.status).state === "running")) return;
    const interval = window.setInterval(() => {
      void refresh();
    }, 5_000);
    return () => window.clearInterval(interval);
  }, [refresh, threads]);

  const onTriageChanged = useCallback(() => {
    void refresh();
  }, [refresh]);
  useRealtime("triage-changed", onTriageChanged);

  return { threads, error, loading, refresh };
}

function ConnectionForm({
  connection,
  onSaved,
  onHealthChanged,
  onRemoved,
  onCancel,
}: {
  connection?: SentryConnection;
  onSaved: () => Promise<void>;
  onHealthChanged?: () => Promise<void>;
  onRemoved?: () => Promise<void>;
  onCancel?: () => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const {
    projects: localProjects,
    error: localProjectsError,
    loading: localProjectsLoading,
  } = useLocalProjects();
  const [label, setLabel] = useState(connection?.label ?? "");
  const [orgSlug, setOrgSlug] = useState(connection?.orgSlug ?? "");
  const [projectSlugs, setProjectSlugs] = useState(connection?.projectSlugs.join("\n") ?? "");
  const [baseUrl, setBaseUrl] = useState(connection?.baseUrl ?? "https://sentry.io");
  const [environment, setEnvironment] = useState(connection?.filters.environment ?? defaultFilters.environment);
  const [timeRange, setTimeRange] = useState<SentryFilters["timeRange"]>(connection?.filters.timeRange ?? defaultFilters.timeRange);
  const [query, setQuery] = useState(connection?.filters.query ?? defaultFilters.query);
  const [limit, setLimit] = useState<SentryFilters["limit"]>(connection?.filters.limit ?? defaultFilters.limit);
  const [projectLinks, setProjectLinks] = useState<Record<string, string>>(
    Object.fromEntries((connection?.projectLinks ?? []).map((link) => [link.projectSlug, link.localProjectId])),
  );
  const [authToken, setAuthToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [discoveredProjects, setDiscoveredProjects] = useState<SentryProject[]>([]);
  const [discoveryFallback, setDiscoveryFallback] = useState(false);
  const [discoveryWarning, setDiscoveryWarning] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<SentryConnectionTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const projects = splitProjectSlugs(projectSlugs);

  let canReuseToken = false;
  try {
    canReuseToken = connection?.configured === true &&
      connection.orgSlug === orgSlug.trim() && connection.baseUrl === canonicalSentryBaseUrl(baseUrl);
  } catch {
    // The form may contain an incomplete URL while the user is typing.
  }

  const discover = async () => {
    setDiscovering(true);
    setError(null);
    setDiscoveryWarning(null);
    try {
      const result = await rpc.call("discoverProjects", {
        ...(connection === undefined ? {} : { id: connection.id }),
        orgSlug: orgSlug.trim(),
        baseUrl: baseUrl.trim(),
        ...(authToken.trim() === "" ? {} : { authToken: authToken.trim() }),
      });
      setDiscoveredProjects(result.projects);
      setDiscoveryFallback(result.fallback);
      setDiscoveryWarning(result.warning);
      if (result.projects.length === 0 && result.warning === null) {
        setDiscoveryWarning("No accessible projects were returned. Enter a project slug manually if needed.");
      }
    } catch (cause) {
      setDiscoveryWarning(null);
      setError(errorMessage(cause));
    } finally {
      setDiscovering(false);
    }
  };

  const test = async () => {
    if (projects.length === 0) {
      setError("Enter or discover at least one project before testing the connection.");
      return;
    }
    setTesting(true);
    setError(null);
    try {
      const result = await rpc.call("testConnection", {
        ...(connection === undefined ? {} : { id: connection.id }),
        orgSlug: orgSlug.trim(),
        projectSlugs: projects,
        baseUrl: baseUrl.trim(),
        ...(authToken.trim() === "" ? {} : { authToken: authToken.trim() }),
      });
      setTestResult(result);
      await onHealthChanged?.();
    } catch (cause) {
      setTestResult(null);
      setError(errorMessage(cause));
    } finally {
      setTesting(false);
    }
  };

  const remove = async () => {
    if (connection === undefined || onRemoved === undefined) return;
    if (!window.confirm(
      "Remove " + connection.label + "? This deletes its token, health metadata, cached issues, cached details, and project links.",
    )) return;
    setRemoving(true);
    setError(null);
    try {
      await rpc.call("removeConnection", {
        connectionId: connection.id,
        confirmation: "REMOVE",
      });
      await onRemoved();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setRemoving(false);
    }
  };

  const save = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (projects.length === 0) {
      setError("Enter at least one project slug.");
      return;
    }
    if (!canReuseToken && authToken.trim() === "") {
      setError("Enter a Sentry auth token for this connection.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await rpc.call("saveConnection", {
        ...(connection === undefined ? {} : { id: connection.id }),
        label: label.trim(),
        orgSlug: orgSlug.trim(),
        projectSlugs: projects,
        projectLinks: projects.flatMap((projectSlug) => {
          const localProjectId = projectLinks[projectSlug]?.trim();
          return localProjectId === undefined || localProjectId === ""
            ? []
            : [{ projectSlug, localProjectId }];
        }),
        baseUrl: baseUrl.trim(),
        filters: {
          environment: environment.trim(),
          timeRange,
          query: query.trim(),
          limit,
        },
        ...(authToken.trim() === "" ? {} : { authToken: authToken.trim() }),
      });
      setAuthToken("");
      await onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(event) => void save(event)} className={`${panelClass} p-5 md:p-6`}>
      <SectionHeading
        icon={ShieldCheck}
        title={connection === undefined ? "Add Sentry connection" : "Edit Sentry connection"}
        description="Keep personal and work accounts separate, or add several projects to one organisation."
        action={<span className="text-xs text-muted-foreground">Complete the required fields, then test or save.</span>}
      />

      <div className="mt-6 grid gap-4 border-t border-border/70 pt-5 sm:grid-cols-2">
        <label className="block text-sm font-medium text-foreground" htmlFor="sentry-connection-label">
          Connection name
          <input
            id="sentry-connection-label"
            type="text"
            autoComplete="off"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="Work Sentry"
            required
            className={controlClass}
          />
        </label>

        <label className="block text-sm font-medium text-foreground" htmlFor="sentry-connection-token">
          Sentry auth token
          <span className="relative mt-1.5 block">
            <input
              id="sentry-connection-token"
              type={showToken ? "text" : "password"}
              autoComplete="new-password"
              value={authToken}
              onChange={(event) => setAuthToken(event.target.value)}
              placeholder={canReuseToken ? "Leave blank to keep the saved token" : "Paste a Sentry token"}
              required={!canReuseToken}
              className={`${controlClass} pr-11 font-mono`}
            />
            <button
              type="button"
              aria-label={showToken ? "Hide Sentry auth token" : "Show Sentry auth token"}
              title={showToken ? "Hide token" : "Show token"}
              onClick={() => setShowToken((current) => !current)}
              className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {showToken ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
            </button>
          </span>
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            Enter a token when changing the base URL or organization. Use read scopes for triage. Add event:write only for status changes.
          </span>
        </label>

        <label className="block text-sm font-medium text-foreground" htmlFor="sentry-connection-org">
          Organization slug
          <input
            id="sentry-connection-org"
            type="text"
            autoComplete="organization"
            value={orgSlug}
            onChange={(event) => setOrgSlug(event.target.value)}
            required
            className={controlClass}
          />
        </label>

        <div className="sm:col-span-2">
          <label className="block text-sm font-medium text-foreground" htmlFor="sentry-connection-projects">
            Project slugs
          </label>
          <textarea
            id="sentry-connection-projects"
            value={projectSlugs}
            onChange={(event) => setProjectSlugs(event.target.value)}
            placeholder="web\napi\nworker"
            rows={4}
            required
            className={`${controlClass} resize-y font-mono`}
          />
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            Enter one slug per line or separate slugs with commas.
          </span>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <ActionButton
              type="button"
              icon={Search}
              onClick={() => void discover()}
              disabled={discovering || saving || testing || removing}
              className="px-2.5 py-1.5 text-xs"
            >
              {discovering ? "Discovering…" : "Discover projects"}
            </ActionButton>
            <span className="text-xs text-muted-foreground">
              Discovery uses the organization API. Manual slugs remain available for custom variants.
            </span>
          </div>
        </div>

        {discoveryWarning === null ? null : (
          <div role="status" className="rounded-lg border border-border bg-muted/50 p-3 text-sm text-muted-foreground sm:col-span-2">
            {discoveryFallback ? "Project discovery fallback: " : ""}{discoveryWarning}
          </div>
        )}

        {discoveredProjects.length === 0 ? null : (
          <fieldset className={`${panelClass} p-4 sm:col-span-2`}>
            <legend className="px-1 text-sm font-semibold text-foreground">Select discovered projects</legend>
            <p className="mb-3 text-xs leading-5 text-muted-foreground">
              Select the projects this connection should sync. You can still add a slug manually below.
            </p>
            <div className="mb-3 flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span>{projects.length} selected</span>
              <span>{discoveredProjects.length} available</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {discoveredProjects.map((project) => (
                <label key={project.slug} className="flex min-w-0 items-start gap-2 rounded-lg border border-border/70 bg-background/50 px-3 py-2.5 text-sm text-foreground transition-colors has-[:checked]:border-primary/40 has-[:checked]:bg-primary/5">
                  <input
                    type="checkbox"
                    checked={projects.includes(project.slug)}
                    onChange={(event) => {
                      setProjectSlugs((current) => {
                        const selected = splitProjectSlugs(current);
                        const next = event.target.checked
                          ? Array.from(new Set([...selected, project.slug]))
                          : selected.filter((slug) => slug !== project.slug);
                        return next.join("\n");
                      });
                    }}
                    className="mt-0.5 size-4 accent-current"
                  />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{project.name}</span>
                    <span className="block truncate font-mono text-xs text-muted-foreground">{project.slug}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {projects.length === 0 ? null : (
          <fieldset className={`${panelClass} p-4 sm:col-span-2`}>
            <legend className="px-1 text-sm font-semibold text-foreground">Link local projects</legend>
            <p className="mb-4 text-xs font-normal leading-5 text-muted-foreground">
              Sentry projects are matched to a unique local checkout by its git origin when possible. Choose a local BB project to create or override a manual link.
            </p>
            {localProjectsLoading ? (
              <p className="text-sm text-muted-foreground">Loading local BB projects…</p>
            ) : localProjectsError !== null ? (
              <p role="alert" className="text-sm text-destructive">Local projects unavailable: {localProjectsError}</p>
            ) : localProjects.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No local BB projects found. Add a project with a local checkout, then reopen this form.
              </p>
            ) : (
              <div className="space-y-3">
                {projects.map((projectSlug) => {
                  const manualProjectId = projectLinks[projectSlug] ?? "";
                  const automaticLink = automaticLocalProjectLink(projectSlug, localProjects);
                  const automaticProject = automaticLink === null
                    ? null
                    : localProjects.find((localProject) => localProject.id === automaticLink.localProjectId) ?? null;
                  return (
                    <label key={projectSlug} className="block text-sm font-medium text-foreground">
                      <span className="font-mono text-xs">{projectSlug}</span>
                      <select
                        aria-label={`Local BB project for Sentry project ${projectSlug}`}
                        value={manualProjectId}
                        onChange={(event) => {
                          const value = event.target.value;
                          setProjectLinks((current) => ({ ...current, [projectSlug]: value }));
                        }}
                        className={controlClass}
                      >
                        <option value="">No manual link</option>
                        {localProjects.map((localProject) => (
                          <option key={localProject.id} value={localProject.id}>
                            {localProject.name} — {localProject.path}
                          </option>
                        ))}
                      </select>
                      {manualProjectId !== "" ? (
                        <span className="mt-1 block text-xs font-normal text-muted-foreground">Manual link saved.</span>
                      ) : automaticProject === null || automaticLink === null ? (
                        <span className="mt-1 block text-xs font-normal text-muted-foreground">No unique repository match detected; choose a project manually if needed.</span>
                      ) : (
                        <span className="mt-1 block text-xs font-normal text-muted-foreground">
                          Automatically linked to {automaticProject.name} via <span className="font-mono">{automaticLink.repository}</span>.
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            )}
          </fieldset>
        )}

        <label className="block text-sm font-medium text-foreground sm:col-span-2" htmlFor="sentry-connection-base-url">
          Sentry base URL
          <input
            id="sentry-connection-base-url"
            type="url"
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
            required
            className={controlClass}
          />
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            Use https://sentry.io for Sentry Cloud or your self-hosted Sentry URL.
          </span>
        </label>

        <fieldset className={`${panelClass} p-4`}>
          <legend className="px-1 text-sm font-semibold text-foreground">Issue filters</legend>
          <p className="mb-4 text-xs font-normal leading-5 text-muted-foreground">
            Environment, time range, and query are saved with this connection and control fetched issues. Initial list size only controls visible rows; the page heading summarizes all unresolved cached issues by severity.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-foreground" htmlFor="sentry-connection-environment">
              Environment (optional)
              <input
                id="sentry-connection-environment"
                type="text"
                value={environment}
                onChange={(event) => setEnvironment(event.target.value)}
                placeholder="All environments"
                className={controlClass}
              />
            </label>

            <label className="block text-sm font-medium text-foreground" htmlFor="sentry-connection-time-range">
              Time range
              <select
                id="sentry-connection-time-range"
                value={timeRange}
                onChange={(event) => setTimeRange(event.target.value as SentryFilters["timeRange"])}
                className={controlClass}
              >
                <option value="1h">Last hour</option>
                <option value="24h">Last 24 hours</option>
                <option value="7d">Last 7 days</option>
                <option value="14d">Last 14 days</option>
                <option value="30d">Last 30 days</option>
              </select>
            </label>

            <label className="block text-sm font-medium text-foreground sm:col-span-2" htmlFor="sentry-connection-query">
              Issue query
              <input
                id="sentry-connection-query"
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="All issues, or e.g. is:unresolved"
                className={`${controlClass} font-mono`}
              />
            </label>

            <label className="block text-sm font-medium text-foreground" htmlFor="sentry-connection-limit">
              Initial issues shown
              <select
                id="sentry-connection-limit"
                value={limit}
                onChange={(event) => setLimit(event.target.value as SentryFilters["limit"])}
                className={controlClass}
              >
                <option value="10">10</option>
                <option value="20">20</option>
                <option value="50">50</option>
              </select>
            </label>
          </div>
        </fieldset>
      </div>

      <p className="mt-4 text-xs leading-5 text-muted-foreground">
        Tokens are stored as secrets and are never sent back to the app. Leave the token blank when editing to keep the existing one.
      </p>

      {error === null ? null : (
        <div role="alert" className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {testResult === null ? null : (
        <div role="status" className={"mt-4 rounded-lg border p-3 text-sm " + (
          testResult.ok
            ? "border-accent/40 bg-accent/10 text-accent-foreground"
            : "border-destructive/40 bg-destructive/10 text-destructive"
        )}>
          <p className="font-semibold">
            {testResult.ok ? "Connection test passed" : "Connection test failed"}
          </p>
          <p className="mt-1">
            Organization <span className="font-mono">{testResult.organization.slug}</span>: {testResult.organization.ok ? "available" : testResult.organization.error}
          </p>
          {testResult.warning === null ? null : (
            <p className="mt-1 text-muted-foreground">{testResult.warning}</p>
          )}
          <ul className="mt-2 space-y-1">
            {testResult.projects.map((project) => (
              <li key={project.slug}>
                <span className="font-mono">{project.slug}</span>: {project.ok ? "available" : project.error}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border/70 pt-5">
        <ActionButton
          type="button"
          icon={ShieldCheck}
          onClick={() => void test()}
          disabled={saving || testing || discovering || removing}
        >
          {testing ? "Testing…" : "Test connection"}
        </ActionButton>
        <ActionButton
          type="submit"
          icon={Check}
          variant="primary"
          disabled={saving || testing || discovering || removing}
        >
          {saving ? "Saving…" : connection === undefined ? "Add connection" : "Save changes"}
        </ActionButton>
        {connection === undefined || onRemoved === undefined ? null : (
          <ActionButton
            type="button"
            icon={TriangleAlert}
            variant="danger"
            onClick={() => void remove()}
            disabled={saving || testing || discovering || removing}
          >
            {removing ? "Removing…" : "Remove connection"}
          </ActionButton>
        )}
        {onCancel === undefined ? null : (
          <ActionButton
            type="button"
            onClick={onCancel}
            disabled={saving || testing || discovering || removing}
          >
            Cancel
          </ActionButton>
        )}
      </div>
    </form>
  );
}

function ConnectionsSettingsSection() {
  const state = useConnections();
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const editingConnection = editing === null || editing === "new"
    ? undefined
    : state.connections?.find((connection) => connection.id === editing);

  useEffect(() => {
    if (editing !== null && editing !== "new" && state.connections !== null && editingConnection === undefined) {
      setEditing(null);
    }
  }, [editing, editingConnection, state.connections]);

  const onConnectionsChanged = useCallback(() => {
    void state.refresh();
  }, [state.refresh]);
  useRealtime("connections-changed", onConnectionsChanged);

  const saveComplete = async () => {
    setEditing(null);
    await state.refresh();
  };

  const removeComplete = async () => {
    setEditing(null);
    await state.refresh();
  };

  return (
    <div className="space-y-4">
      <SectionHeading
        icon={Settings2}
        title="Sentry connections"
        description="Manage accounts, projects, health checks, and local BB links in one place."
        action={(
          <ActionButton type="button" icon={Plus} variant="primary" onClick={() => setEditing("new")}>
            Add connection
          </ActionButton>
        )}
      />
      <p className="text-xs text-muted-foreground">
        {state.connections === null
          ? "Loading connections…"
          : `${state.connections.length} connection${state.connections.length === 1 ? "" : "s"} configured`}
      </p>

      {state.error === null ? null : (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {state.error}
        </div>
      )}

      {state.connections === null ? (
        <EmptyState
          icon={RefreshCw}
          title="Loading connections"
          description="Reading your saved Sentry connections and their latest health state."
        />
      ) : state.connections.length === 0 ? (
        <EmptyState
          icon={Link2}
          title="No Sentry connections yet"
          description="Add your first connection to discover projects and start a local issues inbox."
          action={(
            <ActionButton type="button" icon={Plus} variant="primary" onClick={() => setEditing("new")}>
              Add connection
            </ActionButton>
          )}
        />
      ) : (
        <div className="space-y-3">
          {state.connections.map((connection) => (
            <article key={connection.id} className={`${panelClass} p-5 transition-colors hover:border-ring/60`}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    {connection.configured ? <ShieldCheck aria-hidden="true" className="size-4" /> : <TriangleAlert aria-hidden="true" className="size-4" />}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-foreground">{connection.label}</h3>
                      <span className={"rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide " + healthClass(connection)}>
                        {healthLabel(connection)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      <span className="font-mono">{connection.orgSlug}</span> · {connection.projectSlugs.length} project{connection.projectSlugs.length === 1 ? "" : "s"}
                    </p>
                  </div>
                </div>
                <ActionButton type="button" icon={Settings2} onClick={() => setEditing(connection.id)}>
                  Edit connection
                </ActionButton>
              </div>

              <div className="mt-5 grid gap-4 border-t border-border/70 pt-4 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,0.7fr)]">
                <div className="min-w-0">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Projects</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {connection.projectSlugs.map((projectSlug) => (
                      <span key={projectSlug} className="max-w-full truncate rounded-md bg-muted px-2 py-1 font-mono text-xs text-foreground" title={projectSlug}>
                        {projectSlug}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="space-y-1 text-xs text-muted-foreground">
                  <p className="flex items-center gap-1.5"><Link2 aria-hidden="true" className="size-3.5" /> {connection.projectLinks.length} manual local link{connection.projectLinks.length === 1 ? "" : "s"}</p>
                  <p>Last successful sync: {healthTime(connection.health.lastSuccessfulSync)}</p>
                  <p>Last tested: {healthTime(connection.health.lastTestedAt)}</p>
                </div>
              </div>

              {connection.health.lastFailure === null && connection.health.failedProjects.length === 0 ? null : (
                <div className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                  {connection.health.failedProjects.length === 0 ? null : (
                    <p>Failed projects: <span className="font-mono">{connection.health.failedProjects.join(", ")}</span></p>
                  )}
                  {connection.health.lastFailure === null ? null : (
                    <p className={connection.health.failedProjects.length === 0 ? "" : "mt-1"} title={connection.health.lastFailure.message}>
                      Last failure: {healthTime(connection.health.lastFailure.at)} · {connection.health.lastFailure.message}
                    </p>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {editing === null ? null : (
        <ConnectionForm
          key={editing === "new" ? "new" : connectionEditorKey(editingConnection)}
          connection={editing === "new" ? undefined : editingConnection}
          onSaved={saveComplete}
          onHealthChanged={state.refresh}
          onRemoved={removeComplete}
          onCancel={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function SetupPage({
  connection,
  error,
  loading,
  refresh,
}: {
  connection?: SentryConnection;
  error: string | null;
  loading: boolean;
  refresh: () => Promise<void>;
}) {
  return (
    <div className="h-full min-h-0 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 bg-muted/20 p-4 md:p-8">
        <div className="relative overflow-hidden rounded-2xl border border-foreground/10 bg-foreground p-5 text-background shadow-md dark:border-foreground/15 dark:bg-[#171a21] dark:text-foreground md:p-7">
          <span className="pointer-events-none absolute -right-16 -top-24 size-64 rounded-full border-[24px] border-primary/15" aria-hidden="true" />
          <div className="relative flex items-start gap-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-background text-foreground dark:bg-foreground dark:text-background">
              <ShieldCheck aria-hidden="true" className="size-5" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-background/60 dark:text-foreground/60">Sentry / first connection</p>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight md:text-3xl">Turn Sentry noise into work you can trust</h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-background/70 dark:text-foreground/70">
                Add a Sentry connection, choose the projects you care about, and anchor triage to the matching local BB checkout.
              </p>
            </div>
          </div>
          <div className="relative mt-7 grid gap-2 border-t border-background/10 pt-5 dark:border-foreground/10 sm:grid-cols-3">
            {[
              { icon: Link2, title: "Connect", description: "Add a Sentry token with issue-write access." },
                { icon: Search, title: "Choose", description: "Discover or enter project slugs." },
                { icon: GitBranch, title: "Triage", description: "Link a local BB project." },
              ].map(({ icon: Icon, title, description }, index) => (
              <div key={title} className="rounded-xl border border-background/10 bg-background/10 p-3.5 dark:border-foreground/10 dark:bg-foreground/10">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <span className="flex size-7 items-center justify-center rounded-lg bg-background/10 text-background/80 dark:bg-foreground/10 dark:text-foreground/80">
                    <Icon aria-hidden="true" className="size-3.5" />
                  </span>
                  <span className="text-[11px] text-background/50 dark:text-foreground/50">0{index + 1}</span>
                  {title}
                </div>
                <p className="mt-2 text-xs leading-5 text-background/60 dark:text-foreground/60">{description}</p>
              </div>
            ))}
          </div>
        </div>

        {error === null ? null : (
          <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
            {error}
          </div>
        )}

        <ConnectionForm
          key={connectionEditorKey(connection)}
          connection={connection}
          onSaved={refresh}
        />

        <ActionButton
          type="button"
          icon={RefreshCw}
          onClick={() => void refresh()}
          disabled={loading}
          className="self-start"
        >
          {loading ? "Checking…" : "Check connections"}
        </ActionButton>
      </div>
    </div>
  );
}

function issueStatusTone(status: string) {
  switch (status.toLowerCase()) {
    case "resolved":
      return {
        dot: "bg-accent",
        text: "text-accent-foreground",
        border: "border-l-accent",
      };
    case "ignored":
      return {
        dot: "bg-muted",
        text: "text-muted-foreground",
        border: "border-l-border",
      };
    default:
      return {
        dot: "bg-destructive",
        text: "text-destructive",
        border: "border-l-destructive",
      };
  }
}

type TriageCardStatus = "not-started" | "running" | "complete" | "failed" | "recorded";

const triageCardStatusClasses: Record<TriageCardStatus, string> = {
  "not-started": "bg-muted/70 text-muted-foreground ring-1 ring-inset ring-border",
  running: "bg-amber-100 text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30",
  complete: "bg-emerald-100 text-emerald-800 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/30",
  failed: "bg-red-100 text-red-700 ring-1 ring-inset ring-red-200 dark:bg-red-500/15 dark:text-red-300 dark:ring-red-400/30",
  recorded: "bg-sky-100 text-sky-700 ring-1 ring-inset ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/30",
};

const triageCardStatusIcons: Record<TriageCardStatus, LucideIcon> = {
  "not-started": Sparkles,
  running: RefreshCw,
  complete: Check,
  failed: TriangleAlert,
  recorded: Sparkles,
};

function triageCardStatus(summary: SentryIssueTriageSummary): TriageCardStatus {
  const status = summary.lastStatus?.toLowerCase().replace(/[\s_-]+/gu, "") ?? "";
  if (summary.isRunning || ["starting", "running", "queued", "pending", "working", "inprogress", "processing", "active", "stopping", "provisioning", "waitingforhost", "hostreconnecting"].includes(status)) {
    return "running";
  }
  if (["error", "failed", "failure", "cancelled", "canceled", "stopped", "interrupted"].includes(status)) {
    return "failed";
  }
  if (["completed", "complete", "success", "succeeded", "done", "finished"].includes(status)) {
    return "complete";
  }
  return summary.runCount === 0 ? "not-started" : "recorded";
}

function TriageStatusBadge({ summary }: { summary: SentryIssueTriageSummary }) {
  const status = triageCardStatus(summary);
  const Icon = triageCardStatusIcons[status];
  const runSuffix = summary.runCount > 1 ? ` · ${summary.runCount} runs` : "";
  const label = status === "not-started"
    ? "Triage not started"
    : status === "running"
      ? "Triage running"
      : status === "complete"
        ? `Triage complete${runSuffix}`
        : status === "failed"
          ? `Triage failed${runSuffix}`
          : `Triage run recorded${runSuffix}`;
  const details = [
    summary.lastRunAt === null ? null : `Last run ${formatDate(summary.lastRunAt)}`,
    summary.lastStatus === null ? null : `Latest thread status: ${summary.lastStatus}`,
  ].filter((detail): detail is string => detail !== null);
  const accessibleLabel = details.length === 0 ? label : `${label}. ${details.join(". ")}.`;
  return (
    <span
      aria-label={accessibleLabel}
      className={"inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold leading-none " + triageCardStatusClasses[status]}
      title={accessibleLabel}
    >
      <Icon aria-hidden="true" className={"size-3.5 shrink-0 " + (status === "running" ? "motion-safe:animate-spin" : "")} strokeWidth={2.25} />
      {label}
    </span>
  );
}

type SentryIssueDirectiveTarget = {
  connectionId: string;
  projectSlug: string;
  issueId: string;
};

type SentryIssueCardState =
  | { kind: "loading" }
  | { kind: "found"; card: SentryIssueCard }
  | { kind: "not-found" }
  | { kind: "error" };

function isRecordValue(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function boundedIssueReferenceValue(value: unknown, limit: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" || trimmed.length > limit ? null : trimmed;
}

function parseSentryIssueTargetValues(values: {
  connectionId: unknown;
  projectSlug: unknown;
  issueId: unknown;
}): SentryIssueDirectiveTarget | null {
  const connectionId = boundedIssueReferenceValue(values.connectionId, 80);
  const projectSlug = boundedIssueReferenceValue(values.projectSlug, 200);
  const issueId = boundedIssueReferenceValue(values.issueId, 200);
  return connectionId === null || projectSlug === null || issueId === null
    ? null
    : { connectionId, projectSlug, issueId };
}

function readIssueReferenceAttribute(
  attributes: Readonly<Record<string, string>>,
  names: readonly string[],
  limit: number,
): string | null {
  for (const name of names) {
    if (name in attributes) return boundedIssueReferenceValue(attributes[name], limit);
  }
  return null;
}

function parseSentryIssueDirective(
  attributes: Readonly<Record<string, string>>,
): SentryIssueDirectiveTarget | null {
  return parseSentryIssueTargetValues({
    connectionId: readIssueReferenceAttribute(attributes, ["connection", "connectionId"], 80),
    projectSlug: readIssueReferenceAttribute(attributes, ["project", "projectSlug"], 200),
    issueId: readIssueReferenceAttribute(attributes, ["issue", "issueId"], 200),
  });
}

function parseSentryIssuePanelParams(params: unknown): SentryIssueDirectiveTarget | null {
  if (!isRecordValue(params)) return null;
  return parseSentryIssueTargetValues({
    connectionId: params.connectionId,
    projectSlug: params.projectSlug,
    issueId: params.issueId,
  });
}

function issueCardSignalMatches(
  payload: unknown,
  target: SentryIssueDirectiveTarget,
): boolean {
  if (!isRecordValue(payload)) return true;
  const checks: Array<[string, string]> = [
    ["connectionId", target.connectionId],
    ["projectSlug", target.projectSlug],
    ["issueId", target.issueId],
  ];
  return checks.every(([key, expected]) => {
    const value = payload[key];
    return typeof value !== "string" || value === expected;
  });
}

function useSentryIssueCard(target: SentryIssueDirectiveTarget | null): {
  state: SentryIssueCardState;
  retry: () => void;
} {
  const rpc = useRpc<typeof rpcContract>();
  const [state, setState] = useState<SentryIssueCardState>({ kind: "loading" });
  const connectionId = target?.connectionId ?? null;
  const projectSlug = target?.projectSlug ?? null;
  const issueId = target?.issueId ?? null;
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++requestId.current;
    if (connectionId === null || projectSlug === null || issueId === null) {
      setState({ kind: "error" });
      return;
    }
    try {
      const card = await rpc.call("getIssueCard", {
        connectionId,
        projectSlug,
        issueId,
      });
      if (request !== requestId.current) return;
      setState({ kind: "found", card });
    } catch (cause) {
      if (request !== requestId.current) return;
      setState({ kind: cause instanceof Error && /not found|does not exist/iu.test(cause.message) ? "not-found" : "error" });
    }
  }, [connectionId, issueId, projectSlug, rpc]);

  useEffect(() => {
    setState({ kind: "loading" });
    void refresh();
  }, [refresh]);

  const onChanged = useCallback((payload: unknown) => {
    if (
      connectionId !== null &&
      projectSlug !== null &&
      issueId !== null &&
      issueCardSignalMatches(payload, { connectionId, projectSlug, issueId })
    ) {
      void refresh();
    }
  }, [connectionId, issueId, projectSlug, refresh]);
  useRealtime("issues-changed", onChanged);
  useRealtime("triage-changed", onChanged);
  useRealtime("connections-changed", onChanged);

  const retry = useCallback(() => {
    void refresh();
  }, [refresh]);
  return { state, retry };
}

function SentryIssueCardShell({
  severity,
  dashed = false,
  children,
}: {
  severity?: IssueBadgeSeverity;
  dashed?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`relative my-3 overflow-hidden rounded-xl border bg-card shadow-sm ${
      dashed
        ? "border-dashed border-border"
        : "border-border transition-colors hover:border-foreground/20 hover:shadow-md"
    }`}>
      {severity === undefined ? null : (
        <span className={`absolute inset-y-0 left-0 w-1 ${severityRailClasses[severity]}`} aria-hidden="true" />
      )}
      <div className={severity === undefined ? "" : "pl-1"}>{children}</div>
    </div>
  );
}

function SentryIssueDirectiveCard({ attributes }: PluginMessageDirectiveProps) {
  const navigate = useBbNavigate();
  const panel = experimental_useAppPanel();
  const target = parseSentryIssueDirective(attributes);
  const fallbackTitle = attributes.title?.trim() || null;
  const { state, retry } = useSentryIssueCard(target);

  if (target === null) {
    return (
      <div className="my-3 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
        Invalid Sentry issue link. Expected connection, project, and issue identifiers.
      </div>
    );
  }

  if (state.kind === "loading") {
    return (
      <SentryIssueCardShell>
        <div role="status" aria-label={`Loading Sentry issue ${target.issueId}`} className="flex min-w-0 items-center gap-2 px-3 py-3">
          <span className="size-3.5 shrink-0 animate-pulse rounded-full bg-muted" aria-hidden="true" />
          <span className="shrink-0 font-mono text-xs text-muted-foreground">{target.issueId}</span>
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-muted-foreground">
            {fallbackTitle ?? "Loading Sentry issue…"}
          </span>
        </div>
      </SentryIssueCardShell>
    );
  }

  if (state.kind === "not-found") {
    return (
      <SentryIssueCardShell dashed>
        <div className="flex min-w-0 items-center gap-2 px-3 py-3">
          <CircleX aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <span className="shrink-0 font-mono text-xs text-muted-foreground">{target.issueId}</span>
          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
            {fallbackTitle ? `${fallbackTitle} · not found` : "Sentry issue not found or no longer available"}
          </span>
          <ActionButton type="button" variant="quiet" onClick={() => navigate.toPluginPanel("issues", { subPath: "" })}>
            Open issues
          </ActionButton>
        </div>
      </SentryIssueCardShell>
    );
  }

  if (state.kind === "error") {
    return (
      <SentryIssueCardShell dashed>
        <div className="flex min-w-0 items-center gap-2 px-3 py-3">
          <TriangleAlert aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <span className="shrink-0 font-mono text-xs text-muted-foreground">{target.issueId}</span>
          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">Couldn’t load this Sentry issue</span>
          <ActionButton type="button" variant="quiet" onClick={retry}>Retry</ActionButton>
        </div>
      </SentryIssueCardShell>
    );
  }

  const { card } = state;
  const issue = card.issue;
  const severity = badgeSeverityForIssue(issue);
  const SeverityIcon = severityIcons[severity];
  const tone = issueStatusTone(issue.status);
  const openInSidePanel = () => {
    const opened = panel.openTab({
      tab: { id: "issue", context: { kind: "thread" }, availability: "action" },
      title: issue.shortId,
      params: target,
    });
    if (!opened) {
      navigate.toPluginPanel("issues", { subPath: issueSubPath(target.connectionId, target.projectSlug, target.issueId) });
    }
  };
  const openFullIssue = () => {
    navigate.toPluginPanel("issues", { subPath: issueSubPath(target.connectionId, target.projectSlug, target.issueId) });
  };
  const accessibleLabel = `View Sentry issue ${issue.shortId}: ${issue.title}, ${severityLabels[severity].toLowerCase()}, ${card.connectionLabel} / ${card.projectSlug}`;

  return (
    <SentryIssueCardShell severity={severity}>
      <button
        type="button"
        className="block w-full rounded-none border-0 bg-transparent p-3.5 text-left transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-4"
        aria-label={accessibleLabel}
        onClick={openInSidePanel}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold uppercase tracking-wide ${severityBadgeClasses[severity]}`}>
                <SeverityIcon aria-hidden="true" className="size-3.5" strokeWidth={2.25} />
                {severityLabels[severity]}
              </span>
              <span className={`text-xs font-semibold uppercase tracking-wide ${tone.text}`}>{issue.status}</span>
              <span className="font-mono text-xs text-muted-foreground">{issue.shortId}</span>
            </div>
            <p className="mt-2 break-words text-sm font-semibold leading-5 text-foreground">{issue.title}</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              <span className="font-medium">{card.connectionLabel}</span> · <span className="font-mono">{card.projectSlug}</span>
              {issue.culprit === null ? null : <span className="font-mono"> · {issue.culprit}</span>}
            </p>
          </div>
          <ChevronRight aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted-foreground" strokeWidth={2} />
        </div>
      </button>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-muted/20 px-3.5 py-2.5 sm:px-4">
        <span className="text-xs text-muted-foreground">{numberFormatter.format(issue.count)} event{issue.count === 1 ? "" : "s"} · last seen {formatDate(issue.lastSeen)}</span>
        <div className="flex shrink-0 items-center gap-2">
          <TriageStatusBadge summary={issue.triage} />
          {issue.permalink === null ? (
            <button
              type="button"
              className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={`Open ${issue.shortId} in Sentry Issues`}
              title={`Open ${issue.shortId} in Sentry Issues`}
              onClick={openFullIssue}
            >
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </button>
          ) : (
            <UrlLink
              className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              href={issue.permalink}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open ${issue.shortId} in Sentry`}
              title={`Open ${issue.shortId} in Sentry`}
            >
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </UrlLink>
          )}
        </div>
      </div>
    </SentryIssueCardShell>
  );
}

function triageThreadStatusPresentation(status: string | null): {
  state: TriageCardStatus;
  label: string;
} {
  const state = triageCardStatus({
    isRunning: false,
    runCount: 1,
    lastRunAt: null,
    lastStatus: status,
  });
  const normalized = status?.toLowerCase().replace(/[\s_-]+/gu, "") ?? "";
  if (state === "running") return { state, label: normalized === "stopping" ? "Stopping" : "Running" };
  if (state === "failed") return { state, label: "Failed" };
  if (state === "complete") return { state, label: "Complete" };
  if (normalized === "idle") return { state, label: "Idle" };
  return { state, label: status === null ? "Linked" : "Recorded" };
}

function TriageThreadStatus({ status }: { status: string | null }) {
  const presentation = triageThreadStatusPresentation(status);
  const Icon = triageCardStatusIcons[presentation.state];
  const accessibleLabel = status === null
    ? presentation.label
    : `${presentation.label}. Latest BB status: ${status}.`;
  return (
    <span
      aria-label={accessibleLabel}
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold leading-none ${triageCardStatusClasses[presentation.state]}`}
      title={accessibleLabel}
    >
      <Icon aria-hidden="true" className={`size-3.5 shrink-0 ${presentation.state === "running" ? "motion-safe:animate-spin" : ""}`} strokeWidth={2.25} />
      {presentation.label}
    </span>
  );
}

type TriageCounterKey = "ready" | "running" | "triaged" | "failed";
type TriageCounterCounts = Record<TriageCounterKey, number>;

const emptyTriageCounterCounts: TriageCounterCounts = {
  ready: 0,
  running: 0,
  triaged: 0,
  failed: 0,
};

function countTriageStates(issues: readonly DisplayIssue[]): TriageCounterCounts {
  return issues.reduce<TriageCounterCounts>((counts, issue) => {
    const status = triageCardStatus(issue.triage);
    if (status === "not-started") counts.ready += 1;
    else if (status === "running") counts.running += 1;
    else if (status === "failed") counts.failed += 1;
    else counts.triaged += 1;
    return counts;
  }, { ...emptyTriageCounterCounts });
}

const triageCounterMeta: Array<{
  key: TriageCounterKey;
  label: string;
  detail: string;
  icon: LucideIcon;
  className: string;
}> = [
  {
    key: "ready",
    label: "Ready to triage",
    detail: "No run yet",
    icon: Sparkles,
    className: "border-border/80 bg-muted/35 text-muted-foreground",
  },
  {
    key: "running",
    label: "Triage running",
    detail: "Active run",
    icon: RefreshCw,
    className: "border-primary/25 bg-primary/10 text-primary",
  },
  {
    key: "triaged",
    label: "Triaged",
    detail: "Completed or recorded",
    icon: Check,
    className: "border-accent/30 bg-accent/10 text-accent-foreground",
  },
  {
    key: "failed",
    label: "Failed",
    detail: "Needs another look",
    icon: TriangleAlert,
    className: "border-destructive/30 bg-destructive/10 text-destructive",
  },
];

function TriageQueueCounters({ counts, total }: { counts: TriageCounterCounts; total: number }) {
  return (
    <section aria-label="Triage overview" className={`${panelClass} overflow-hidden`}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 bg-muted/20 px-4 py-3.5">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-foreground text-background">
            <Sparkles aria-hidden="true" className="size-4" strokeWidth={2} />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-foreground">Triage overview</h2>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">A quick read of the triage state for this issue view.</p>
          </div>
        </div>
        <span className="rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
          {numberFormatter.format(total)} loaded
        </span>
      </div>
      <div className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-4">
        {triageCounterMeta.map(({ key, label, detail, icon: Icon, className }) => (
          <div key={key} className={`rounded-xl border px-3.5 py-3 ${className}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold leading-5">{label}</p>
                <p className="mt-0.5 text-[11px] opacity-75">{detail}</p>
              </div>
              <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2.1} />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight" aria-label={`${label}: ${counts[key]}`}>
              {numberFormatter.format(counts[key])}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

function IssueRow({ issue, onOpen }: { issue: DisplayIssue; onOpen: () => void }) {
  const tone = issueStatusTone(issue.status);
  const aggregated = isAggregatedIssue(issue);
  const severity = badgeSeverityForIssue(issue);
  const SeverityIcon = severityIcons[severity];
  return (
    <article className={`${panelClass} group relative overflow-hidden transition-all hover:-translate-y-px hover:border-foreground/20 hover:shadow-md`}>
      <span className={"absolute inset-y-0 left-0 w-1 " + severityRailClasses[severity]} aria-hidden="true" />
      <button
        type="button"
        className="block w-full cursor-pointer appearance-none rounded-none border-0 bg-transparent p-4 pl-5 text-left font-inherit transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-5"
        aria-label={"View Sentry issue " + issue.shortId + ": " + issue.title}
        onClick={onOpen}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={"inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold uppercase tracking-wide " + severityBadgeClasses[severity]}>
                <SeverityIcon aria-hidden="true" className="size-3.5" strokeWidth={2.25} />
                {severityLabels[severity]}
              </span>
              <span className={"font-semibold text-xs uppercase tracking-wide " + tone.text}>{issue.status}</span>
              <span className="font-mono text-xs text-muted-foreground">{issue.shortId}</span>
              {aggregated ? (
                <span className="max-w-full truncate rounded-md border border-border/70 px-2 py-1 text-[11px] text-muted-foreground" title={issue.connectionLabel + " · " + issue.orgSlug + " / " + issue.projectSlug}>
                  {issue.connectionLabel} · <span className="font-mono">{issue.projectSlug}</span>
                </span>
              ) : null}
            </div>
            <h2 className="mt-3 break-words text-[15px] font-semibold leading-6 text-foreground transition-colors group-hover:text-primary sm:text-base">
              {issue.title}
            </h2>
            {issue.culprit === null ? null : (
              <p className="mt-1 truncate font-mono text-xs text-muted-foreground">{issue.culprit}</p>
            )}
          </div>
          <div className="hidden shrink-0 text-right sm:block">
            <p className="text-2xl font-semibold tabular-nums tracking-tight text-foreground">{numberFormatter.format(issue.count)}</p>
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">event{issue.count === 1 ? "" : "s"}</p>
            <p className="mt-2 text-xs text-muted-foreground">Last seen {formatDate(issue.lastSeen)}</p>
          </div>
        </div>
      </button>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 bg-muted/20 px-5 py-2.5 pl-6 text-xs text-muted-foreground">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
          <span className="sm:hidden font-medium text-foreground">{numberFormatter.format(issue.count)} event{issue.count === 1 ? "" : "s"}</span>
          <span>First seen {formatDate(issue.firstSeen)}</span>
          {issue.environments.length > 0 ? <span className="truncate">{issue.environments.join(", ")}</span> : <span>No environment</span>}
          {issue.topTags.length > 0 ? <span>{issue.topTags.length} tag{issue.topTags.length === 1 ? "" : "s"}</span> : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <TriageStatusBadge summary={issue.triage} />
          {issue.permalink === null ? null : (
            <UrlLink
              className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 font-medium text-foreground underline underline-offset-4 hover:bg-muted hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              href={issue.permalink}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink aria-hidden="true" className="size-3.5" />
              Open in Sentry
            </UrlLink>
          )}
          <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" strokeWidth={2} />
        </div>
      </div>
    </article>
  );
}

function Message({ children }: { children: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

function DetailField({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string | number | null;
  mono?: boolean;
}) {
  const displayValue = value === null || String(value).trim() === "" ? "Not set" : String(value);
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className={"mt-1 break-words text-sm text-foreground " + (mono ? "font-mono" : "")}>{displayValue}</dd>
    </div>
  );
}

function readableActivityType(value: string): string {
  return value
    .replace(/[_-]+/gu, " ")
    .replace(/\b\w/gu, (character) => character.toUpperCase());
}


function safeJson(value: SentrySafeValue | null): string {
  try {
    return JSON.stringify(value, null, 2) ?? "Unavailable";
  } catch {
    return "Unavailable";
  }
}

function DebugValue({
  label,
  value,
}: {
  label: string;
  value: SentrySafeValue | null;
}) {
  if (value === null) return null;
  return (
    <details className="rounded-lg border border-border/70 bg-muted/20">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-foreground">{label}</summary>
      <pre className="max-h-56 overflow-auto border-t border-border/70 px-3 py-3 text-xs leading-5 text-muted-foreground whitespace-pre-wrap break-words">
        {safeJson(value)}
      </pre>
    </details>
  );
}

function EventDebugContext({ event }: { event: SentryEventSummary }) {
  const frameCount = event.exceptions.reduce((count, exception) => count + exception.frames.length, 0);
  return (
    <div className="mt-6 space-y-3 border-t border-border/70 pt-4">
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Debugging context</h3>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          Sentry values are normalized, redacted, and bounded before they reach this view.
        </p>
      </div>
      {event.exceptions.length === 0 ? null : (
        <details open className="rounded-lg border border-border/70 bg-muted/20">
          <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-foreground">
            Exceptions and stack trace · {event.exceptions.length} exception{event.exceptions.length === 1 ? "" : "s"} · {frameCount} frame{frameCount === 1 ? "" : "s"}
          </summary>
          <div className="max-h-96 space-y-3 overflow-auto border-t border-border/70 p-3">
            {event.exceptions.map((exception, exceptionIndex) => (
              <details key={exceptionIndex} open={exceptionIndex === 0} className="rounded-md border border-border/70 bg-background/40">
                <summary className="cursor-pointer px-3 py-2 text-sm text-foreground">
                  {exception.type ?? "Exception"}{exception.value === null ? "" : ": " + exception.value}
                </summary>
                {exception.frames.length === 0 ? (
                  <p className="border-t border-border/70 px-3 py-2 text-xs text-muted-foreground">No stack frames returned.</p>
                ) : (
                  <ol className="space-y-2 border-t border-border/70 p-3">
                    {[...exception.frames].reverse().map((frame, frameIndex) => {
                      const location = [
                        frame.filename ?? "<unknown>",
                        frame.lineNumber === null ? null : String(frame.lineNumber),
                        frame.columnNumber === null ? null : String(frame.columnNumber),
                      ].filter((value): value is string => value !== null).join(":");
                      const sourceContext = [
                        ...frame.preContext,
                        frame.contextLine,
                        ...frame.postContext,
                      ].filter((value): value is string => value !== null);
                      return (
                        <li key={frameIndex} className="rounded-md border border-border/70 bg-card p-2.5 text-xs">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                            <code className="break-all font-semibold text-foreground">{location}</code>
                            {frame.function === null ? null : <span className="break-words text-muted-foreground">{frame.function}</span>}
                            {frame.inApp === null ? null : (
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                {frame.inApp ? "in app" : "dependency"}
                              </span>
                            )}
                          </div>
                          {sourceContext.length === 0 ? null : (
                            <pre className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap break-words rounded bg-muted/40 p-2 font-mono leading-5 text-muted-foreground">
                              {sourceContext.join("\n")}
                            </pre>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                )}
                {exception.mechanism === null ? null : (
                  <pre className="max-h-32 overflow-auto border-t border-border/70 px-3 py-2 text-xs whitespace-pre-wrap break-words text-muted-foreground">
                    Mechanism: {safeJson(exception.mechanism)}
                  </pre>
                )}
              </details>
            ))}
          </div>
        </details>
      )}
      {event.breadcrumbs.length === 0 ? null : (
        <details className="rounded-lg border border-border/70 bg-muted/20">
          <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-foreground">
            Breadcrumbs · {event.breadcrumbs.length}
          </summary>
          <ol className="max-h-72 space-y-2 overflow-auto border-t border-border/70 p-3">
            {event.breadcrumbs.map((breadcrumb, index) => (
              <li key={index} className="rounded-md border border-border/70 bg-background/40 p-2.5 text-xs">
                <div className="flex flex-wrap gap-x-2 gap-y-1 text-muted-foreground">
                  <time>{formatDate(breadcrumb.timestamp)}</time>
                  {breadcrumb.level === null ? null : <span>{breadcrumb.level}</span>}
                  {breadcrumb.category === null ? null : <span className="font-medium text-foreground">{breadcrumb.category}</span>}
                </div>
                {breadcrumb.message === null ? null : <p className="mt-1 break-words whitespace-pre-wrap text-foreground">{breadcrumb.message}</p>}
                {breadcrumb.data === null ? null : (
                  <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded bg-muted/40 p-2 text-muted-foreground">
                    {safeJson(breadcrumb.data)}
                  </pre>
                )}
              </li>
            ))}
          </ol>
        </details>
      )}
      <div className="space-y-2">
        <DebugValue label="Request" value={event.request} />
        <DebugValue label="Contexts" value={event.contexts} />
        <DebugValue label="User" value={event.user} />
        <DebugValue label="SDK" value={event.sdk} />
        <DebugValue label="Extra data" value={event.extra} />
      </div>
    </div>
  );
}

type IssueBadgeData = {
  count: number;
  severityCounts: Record<IssueBadgeSeverity, number>;
  newIssueCount: number;
  error: boolean;
};

const emptyIssueBadge: IssueBadgeData = {
  count: 0,
  severityCounts: { error: 0, warning: 0, info: 0 },
  newIssueCount: 0,
  error: true,
};

const issueBadgeStore = {
  badge: null as IssueBadgeData | null,
  inFlight: null as Promise<void> | null,
  listeners: new Set<() => void>(),
  refresh: null as (() => Promise<IssueBadgeData>) | null,
  timer: null as number | null,
};

function notifyIssueBadge(): void {
  for (const listener of issueBadgeStore.listeners) listener();
}

function refreshIssueBadge(): Promise<void> {
  const refresh = issueBadgeStore.refresh;
  if (refresh === null) return Promise.resolve();
  if (issueBadgeStore.inFlight !== null) return issueBadgeStore.inFlight;

  let settled!: Promise<void>;
  settled = Promise.resolve()
    .then(refresh)
    .then((badge) => {
      issueBadgeStore.badge = badge;
      notifyIssueBadge();
    })
    .catch(() => {
      issueBadgeStore.badge = emptyIssueBadge;
      notifyIssueBadge();
    })
    .finally(() => {
      if (issueBadgeStore.inFlight === settled) issueBadgeStore.inFlight = null;
    });
  issueBadgeStore.inFlight = settled;
  return settled;
}

function subscribeToIssueBadge(listener: () => void): () => void {
  issueBadgeStore.listeners.add(listener);
  if (issueBadgeStore.listeners.size === 1) {
    void refreshIssueBadge();
    if (typeof window !== "undefined") {
      issueBadgeStore.timer = window.setInterval(() => {
        void refreshIssueBadge();
      }, 60_000);
    }
  }
  return () => {
    issueBadgeStore.listeners.delete(listener);
    if (issueBadgeStore.listeners.size === 0 && issueBadgeStore.timer !== null) {
      if (typeof window !== "undefined") window.clearInterval(issueBadgeStore.timer);
      issueBadgeStore.timer = null;
    }
  };
}

function useIssueBadge(): IssueBadgeData | null {
  const rpc = useRpc<typeof rpcContract>();
  const refresh = useCallback(() => rpc.call("getIssueBadge", null), [rpc]);
  const onConnectionsChanged = useCallback(() => {
    void refreshIssueBadge();
  }, []);

  useRealtime("connections-changed", onConnectionsChanged);
  useRealtime("issues-changed", onConnectionsChanged);
  useEffect(() => {
    issueBadgeStore.refresh = refresh;
    void refreshIssueBadge();
    return () => {
      if (issueBadgeStore.refresh === refresh) issueBadgeStore.refresh = null;
    };
  }, [refresh]);

  return useSyncExternalStore(
    subscribeToIssueBadge,
    () => issueBadgeStore.badge,
    () => null,
  );
}

function IssueBadge({ dark = false }: { dark?: boolean }) {
  const badge = useIssueBadge();

  if (badge === null) {
    return (
      <span
        aria-label="Sentry Issues is loading"
        className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground"
        title="Sentry Issues is loading"
      >
        …
      </span>
    );
  }

  const countLabel = badge.count + " unresolved Sentry issue" + (badge.count === 1 ? "" : "s") +
    " across configured Sentry projects";
  const severityEntries = issueBadgeEntries(badge.severityCounts);
  const severityLabel = severityEntries
    .map(({ severity, count }) => `${severityLabels[severity]}: ${count}`)
    .join(", ");
  const accessibleLabel = `${countLabel} by severity: ${severityLabel}`;
  return (
    <span
      aria-label={badge.error ? accessibleLabel + "; sync needs attention" : accessibleLabel}
      className="inline-flex max-w-full flex-wrap items-center gap-2"
      title={badge.error ? accessibleLabel + "; sync needs attention" : accessibleLabel}
    >
      {severityEntries.map(({ severity, count }) => {
        const SeverityIcon = severityIcons[severity];
        return (
          <span
            key={severity}
            className={
              "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-semibold leading-none " +
              (dark ? severityHeroBadgeClasses[severity] : severityBadgeClasses[severity]) +
              (count === 0 ? " opacity-75" : "")
            }
            title={`${severityLabels[severity]}: ${count}`}
          >
            <SeverityIcon aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2.25} />
            <span>{severityLabels[severity]}</span>
            <span className="tabular-nums">{count > 99 ? "99+" : count}</span>
          </span>
        );
      })}
      {badge.error ? <span aria-hidden="true" className={"px-px " + (dark ? "text-primary" : "text-destructive")}>!</span> : null}
    </span>
  );
}

function useNewIssueBadge() {
  const badge = useIssueBadge();
  if (badge === null || badge.newIssueCount === 0) return null;

  const accessibleLabel =
    "New Sentry issues detected since last sync" +
    (badge.error ? "; sync needs attention" : "");
  return { text: "New", label: accessibleLabel };
}

function IssuesPage({
  connections,
  refreshConnections,
  connectionError,
  onOpenIssue,
}: {
  connections: SentryConnection[];
  refreshConnections: () => Promise<void>;
  connectionError: string | null;
  onOpenIssue: (connection: SentryConnection, projectSlug: string, issue: SentryIssue) => void;
}) {
  const [activeConnectionId, setActiveConnectionId] = useState(connections[0]?.id ?? "");
  const [allProjectsSelected, setAllProjectsSelected] = useState(true);
  const [projectSlug, setProjectSlug] = useState(connections[0]?.projectSlugs[0] ?? "");
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [search, setSearch] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [statusFilter, setStatusFilter] = useState<IssueStatusFilter>(defaultIssueStatusFilter);
  const [environmentFilter, setEnvironmentFilter] = useState("all");
  const [displayLimit, setDisplayLimit] = useState(Number.parseInt(defaultFilters.limit, 10));
  const selectedConnection = allProjectsSelected
    ? undefined
    : connections.find((connection) => connection.id === activeConnectionId) ?? connections[0];
  const selectedProjectSlug = allProjectsSelected
    ? null
    : selectedConnection?.projectSlugs.includes(projectSlug) === true
      ? projectSlug
      : null;
  const issueScope: IssueScope | null = allProjectsSelected
    ? { kind: "all" }
    : selectedConnection?.configured === true && selectedProjectSlug !== null
      ? { kind: "target", connectionId: selectedConnection.id, projectSlug: selectedProjectSlug }
      : null;
  const issues = useIssues(issueScope);
  const environmentOptions = Array.from(new Set(
    issues.issues?.flatMap((issue) => issue.environments) ?? [],
  )).sort((a, b) => a.localeCompare(b));
  const normalizedSearch = search.trim().toLowerCase();
  const filteredIssues = issues.issues?.filter((issue) => {
    const status = issue.status.toLowerCase();
    if (statusFilter !== "all" && status !== statusFilter) return false;
    if (environmentFilter !== "all" && !issue.environments.includes(environmentFilter)) return false;
    if (normalizedSearch === "") return true;
    const sourceTerms = isAggregatedIssue(issue)
      ? [issue.connectionLabel, issue.orgSlug, issue.projectSlug]
      : [];
    const searchable = [
      issue.id,
      issue.title,
      issue.shortId,
      issue.culprit ?? "",
      ...sourceTerms,
      ...issue.environments,
      ...issue.topTags.flatMap((tag) => [tag.key, tag.value]),
    ].join(" ").toLowerCase();
    return searchable.includes(normalizedSearch);
  }) ?? null;
  const visibleIssues = filteredIssues?.slice(0, displayLimit) ?? [];
  const canShowMoreCached = filteredIssues !== null && filteredIssues.length > displayLimit;
  const canLoadMore = canShowMoreCached || issues.hasMore;
  const hasListFilters = normalizedSearch !== "" || statusFilter !== defaultIssueStatusFilter || environmentFilter !== "all";
  const activeIssueCount = visibleIssues.filter((issue) => {
    const status = issue.status.toLowerCase();
    return status !== "resolved" && status !== "ignored";
  }).length;
  const visibleEventCount = visibleIssues.reduce((total, issue) => total + issue.count, 0);
  const visibleSeverityCounts = visibleIssues.reduce<Record<IssueBadgeSeverity, number>>((counts, issue) => {
    counts[badgeSeverityForIssue(issue)] += 1;
    return counts;
  }, { error: 0, warning: 0, info: 0 });
  const triageCounts = filteredIssues === null ? null : countTriageStates(filteredIssues);


  useEffect(() => {
    if (allProjectsSelected || connections.some((connection) => connection.id === activeConnectionId)) return;
    const first = connections[0];
    if (first === undefined) return;
    setActiveConnectionId(first.id);
    setProjectSlug(first.projectSlugs[0] ?? "");
  }, [activeConnectionId, allProjectsSelected, connections]);

  useEffect(() => {
    if (allProjectsSelected || selectedConnection?.projectSlugs.includes(projectSlug) === true) return;
    setProjectSlug(selectedConnection?.projectSlugs[0] ?? "");
  }, [allProjectsSelected, projectSlug, selectedConnection]);

  useEffect(() => {
    setDisplayLimit(allProjectsSelected
      ? Number.parseInt(defaultFilters.limit, 10)
      : Number.parseInt(selectedConnection?.filters.limit ?? defaultFilters.limit, 10));
  }, [allProjectsSelected, selectedConnection?.filters.limit]);

  useEffect(() => {
    setSearch("");
    setStatusFilter(defaultIssueStatusFilter);
    setEnvironmentFilter("all");
  }, [activeConnectionId, allProjectsSelected, selectedProjectSlug]);

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== "/" || target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.tagName === "SELECT") return;
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  const saveComplete = async () => {
    setEditing(null);
    await refreshConnections();
  };

  const removeComplete = async () => {
    setEditing(null);
    await refreshConnections();
  };

  const editingConnection = editing === null || editing === "new"
    ? undefined
    : connections.find((connection) => connection.id === editing);
  const showEditor = editing === "new" || editingConnection !== undefined;

  useEffect(() => {
    if (editing !== null && editing !== "new" && editingConnection === undefined) {
      setEditing(null);
    }
  }, [editing, editingConnection]);

  return (
    <div className="h-full min-h-0 overflow-y-auto">
      <div className="mx-auto w-full max-w-6xl space-y-5 bg-muted/20 p-4 md:p-6">
        <section className="relative overflow-hidden rounded-2xl border border-foreground/10 bg-foreground p-5 text-background shadow-md dark:border-foreground/15 dark:bg-[#171a21] dark:text-foreground md:p-6">
          <span className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full border-[28px] border-destructive/15" aria-hidden="true" />
          <span className="pointer-events-none absolute bottom-[-4.5rem] right-24 size-40 rounded-full bg-primary/10 blur-2xl" aria-hidden="true" />
          <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-background/60 dark:text-foreground/60">
                <span className="flex size-7 items-center justify-center rounded-lg bg-destructive text-background dark:text-foreground">
                  <CircleX aria-hidden="true" className="size-4" strokeWidth={2.25} />
                </span>
                Sentry / signal desk
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">
                  {activeIssueCount > 0 ? `${activeIssueCount} signals need attention` : "Your issue inbox"}
                </h1>
                <IssueBadge dark />
              </div>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-background/70 dark:text-foreground/70">
                {allProjectsSelected
                  ? "A focused view of unresolved Sentry signals across every configured project."
                  : selectedConnection === undefined
                    ? "Choose a connection to start reviewing your Sentry signals."
                    : `${selectedConnection.label} · ${selectedConnection.orgSlug} / ${selectedProjectSlug ?? "no project selected"}`}
              </p>
              <div className="mt-5 max-w-xl">
                <div className="flex items-center justify-between gap-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-background/50 dark:text-foreground/50">
                  <span>Signal mix</span>
                  <span>{visibleIssues.length} loaded</span>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {(["error", "warning", "info"] as const).map((severity) => {
                    const SeverityIcon = severityIcons[severity];
                    return (
                      <div key={severity} className={"rounded-lg border px-3 py-2.5 " + severitySignalClasses[severity]}>
                        <div className="flex items-center gap-1.5 text-xs opacity-80">
                          <SeverityIcon aria-hidden="true" className="size-3.5" />
                          {severityLabels[severity]}
                        </div>
                        <p className="mt-0.5 text-lg font-semibold tabular-nums">{visibleSeverityCounts[severity]}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="flex flex-col justify-between gap-5 border-t border-background/10 pt-5 dark:border-foreground/10 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-background/50 dark:text-foreground/50">Current view</p>
                <p className="mt-2 text-sm font-medium">{allProjectsSelected ? "All configured projects" : selectedProjectSlug ?? "Choose a project"}</p>
                <p className="mt-1 text-xs leading-5 text-background/60 dark:text-foreground/60">
                  {issues.fetchedAt === null ? "Waiting for a local snapshot" : `${issues.fromCache ? "Local snapshot" : "Synced"} · ${formatDate(issues.fetchedAt)}`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <ActionButton
                  type="button"
                  icon={Plus}
                  variant="hero"
                  onClick={() => setEditing("new")}
                  className="!border-background/40 !bg-background !text-foreground hover:!bg-background dark:!border-foreground dark:!bg-foreground dark:!text-background dark:hover:!bg-foreground"
                >
                  Add connection
                </ActionButton>
                <ActionButton
                  type="button"
                  icon={Settings2}
                  variant="hero"
                  onClick={() => selectedConnection === undefined ? undefined : setEditing(selectedConnection.id)}
                  disabled={selectedConnection === undefined}
                >
                  Settings
                </ActionButton>
              </div>
            </div>
          </div>
        </section>

        <div className={`${panelClass} grid gap-3 p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]`}>
            <label className="text-xs font-medium text-muted-foreground" htmlFor="sentry-active-connection">
              Connection
              <select
                id="sentry-active-connection"
                value={allProjectsSelected ? ALL_PROJECTS_VALUE : selectedConnection?.id ?? ""}
                onChange={(event) => {
                  if (event.target.value === ALL_PROJECTS_VALUE) {
                    setAllProjectsSelected(true);
                    setEditing(null);
                    return;
                  }
                  const next = connections.find((connection) => connection.id === event.target.value);
                  setAllProjectsSelected(false);
                  setActiveConnectionId(event.target.value);
                  setProjectSlug(next?.projectSlugs[0] ?? "");
                  setEditing(null);
                }}
                className={`${compactControlClass} mt-1.5`}
              >
                <option value={ALL_PROJECTS_VALUE}>All configured projects</option>
                {connections.map((connection) => (
                  <option key={connection.id} value={connection.id}>
                    {connection.label} — {connection.orgSlug} ({healthLabel(connection).toLowerCase()})
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs font-medium text-muted-foreground" htmlFor="sentry-active-project">
              Project
              <select
                id="sentry-active-project"
                value={allProjectsSelected ? "" : selectedProjectSlug ?? ""}
                onChange={(event) => setProjectSlug(event.target.value)}
                disabled={allProjectsSelected || selectedConnection?.projectSlugs.length === 0}
                className={`${compactControlClass} mt-1.5 font-mono disabled:opacity-60`}
              >
                <option value="">{allProjectsSelected ? "All configured projects" : "Choose a project"}</option>
                {selectedConnection?.projectSlugs.map((project) => (
                  <option key={project} value={project}>{project}</option>
                ))}
              </select>
            </label>
            <div className="hidden items-end md:flex">
              <span className="rounded-lg bg-muted px-3 py-2 text-xs font-medium text-muted-foreground">
                {allProjectsSelected ? "Cross-project view" : selectedConnection?.projectSlugs.length === 1 ? "Single project" : `${selectedConnection?.projectSlugs.length ?? 0} projects configured`}
              </span>
            </div>
        </div>

        {allProjectsSelected ? (
          <section aria-label="All projects sync status" className={`${panelClass} p-4`}>
            <SectionHeading
              icon={Search}
              title="All projects inbox"
              description={issues.complete
                ? "Every configured target has a complete cached snapshot."
                : issues.hasMore
                  ? "Some targets have more issues available. Load more to extend the local snapshots."
                  : "Some targets are incomplete or unavailable. Refresh and resolve the connection attention state."}
              action={(
                <span className="text-xs text-muted-foreground">
                {connections.length} connection{connections.length === 1 ? "" : "s"} · {issues.issues?.length ?? 0} cached issues
                </span>
              )}
            />
          </section>
        ) : null}
        {selectedConnection === undefined ? null : (
          <section
            aria-label="Sentry connection health"
            className={`${panelClass} overflow-hidden ${selectedConnection.configured && selectedConnection.health.status === "healthy" ? "border-accent/30" : "border-border/80"}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 bg-muted/30 px-4 py-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <span className={"flex size-9 shrink-0 items-center justify-center rounded-xl " + (selectedConnection.configured && selectedConnection.health.status === "healthy" ? "bg-accent/15 text-accent-foreground" : "bg-primary/10 text-primary")}>
                  {selectedConnection.configured && selectedConnection.health.status === "healthy" ? <ShieldCheck aria-hidden="true" className="size-4" /> : <TriangleAlert aria-hidden="true" className="size-4" />}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-foreground">Connection health</h2>
                    <span className={"rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide " + healthClass(selectedConnection)}>
                      {healthLabel(selectedConnection)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">Credentials stay on the server; this inbox reads the latest local snapshot.</p>
                </div>
              </div>
              {selectedConnection.configured && selectedConnection.health.status === "healthy" ? null : (
                <ActionButton type="button" icon={Settings2} onClick={() => setEditing(selectedConnection.id)} className="px-2.5 py-1.5 text-xs">
                  Review connection
                </ActionButton>
              )}
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-border/70 px-4 py-3 text-xs text-muted-foreground">
              <span><span className="font-medium text-foreground">Last sync</span> · {healthTime(selectedConnection.health.lastSuccessfulSync)}</span>
              <span><span className="font-medium text-foreground">Last tested</span> · {healthTime(selectedConnection.health.lastTestedAt)}</span>
              {selectedConnection.health.failedProjects.length === 0 ? null : (
                <span>Failed projects · <span className="font-mono">{selectedConnection.health.failedProjects.join(", ")}</span></span>
              )}
              {selectedConnection.health.lastFailure === null ? null : (
                <span className="max-w-full truncate" title={selectedConnection.health.lastFailure.message}>Last failure · {selectedConnection.health.lastFailure.message}</span>
              )}
            </div>
          </section>
        )}

        {!allProjectsSelected && selectedConnection?.configured !== true ? null : (
          <section aria-label="Filter Sentry issues" className={`${panelClass} overflow-hidden`}>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 bg-muted/20 px-4 py-4">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-foreground text-background">
                  <Search aria-hidden="true" className="size-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Find issues</h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                  {allProjectsSelected
                    ? "Search cached issues from every configured connection and project."
                    : "Search the saved snapshot, then narrow it by status or environment."}
                  </p>
                </div>
              </div>
              {hasListFilters ? (
                <ActionButton
                  type="button"
                  icon={X}
                  onClick={() => {
                    setSearch("");
                    setStatusFilter(defaultIssueStatusFilter);
                    setEnvironmentFilter("all");
                  }}
                  className="px-2.5 py-1.5 text-xs"
                >
                  Clear filters
                </ActionButton>
              ) : null}
            </div>
            <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="block sm:col-span-2 lg:col-span-2">
                <label className="block text-sm font-medium text-foreground" htmlFor="sentry-issue-search">
                  Search
                </label>
                <div className="relative mt-1.5">
                  <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    ref={searchInputRef}
                    id="sentry-issue-search"
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Title, ID, culprit, tag…"
                    aria-keyshortcuts="/"
                    className={`${compactControlClass} pl-9 pr-10`}
                  />
                  {search === "" ? <kbd className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">/</kbd> : (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => {
                        setSearch("");
                        searchInputRef.current?.focus();
                      }}
                      className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X aria-hidden="true" className="size-4" />
                    </button>
                  )}
                </div>
              </div>
              <div className="block sm:col-span-2 lg:col-span-2">
                <p className="text-sm font-medium text-foreground">Status</p>
                <div className="mt-1.5 grid grid-cols-4 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Issue status filter">
                  {(["all", "unresolved", "resolved", "ignored"] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      aria-pressed={statusFilter === status}
                      onClick={() => setStatusFilter(status)}
                      className={"min-w-0 rounded-md px-2 py-2 text-xs font-medium capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " + (statusFilter === status ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
                    >
                      {status.charAt(0).toUpperCase() + status.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
              <label className="block text-sm font-medium text-foreground" htmlFor="sentry-issue-environment-filter">
                Environment
                <select
                  id="sentry-issue-environment-filter"
                  value={environmentFilter}
                  onChange={(event) => setEnvironmentFilter(event.target.value)}
                  className={`${compactControlClass} mt-1.5`}
                >
                  <option value="all">All environments</option>
                  {environmentOptions.map((environment) => (
                    <option key={environment} value={environment}>{environment}</option>
                  ))}
                </select>
              </label>
            </div>
            {issues.issues === null ? null : (
              <p className="border-t border-border/70 px-4 py-2.5 text-xs text-muted-foreground">
                {hasListFilters
                  ? `${visibleIssues.length} of ${issues.issues.length} loaded issues shown`
                  : `${visibleIssues.length} of ${issues.issues.length} loaded issues`}
              </p>
            )}
          </section>
        )}

        {connectionError === null ? null : (
          <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
            {connectionError}
          </div>
        )}

        {showEditor ? (
          <ConnectionForm
            key={editing === "new" ? "new" : connectionEditorKey(editingConnection)}
            connection={editing === "new" ? undefined : editingConnection}
            onSaved={saveComplete}
            onHealthChanged={refreshConnections}
            onRemoved={removeComplete}
            onCancel={() => setEditing(null)}
          />
        ) : null}

        {!allProjectsSelected && selectedConnection?.configured !== true ? (
          showEditor ? null : (
            <ConnectionForm
              key={`setup-${connectionEditorKey(selectedConnection)}`}
              connection={selectedConnection}
              onSaved={saveComplete}
            />
          )
        ) : (
          <>
            {issues.error === null ? null : (
              <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
                {issues.error}
              </div>
            )}
            {issues.warning === null ? null : (
              <div role="alert" className="rounded-xl border border-border bg-muted p-4 text-sm text-muted-foreground">
                Showing the last saved issue snapshot. Sync warning: {issues.warning}
              </div>
            )}
            {issues.issues !== null && !issues.complete && !issues.hasMore ? (
              <div role="status" className="rounded-xl border border-border bg-muted/60 p-4 text-sm text-muted-foreground">
                This cached snapshot is incomplete. Refresh to retry synchronization.
              </div>
            ) : null}

            {triageCounts === null ? null : <TriageQueueCounters counts={triageCounts} total={filteredIssues?.length ?? 0} />}

            <div className="flex flex-wrap items-end justify-between gap-3 px-1 pt-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Issue queue</p>
                <h2 className="mt-1 text-lg font-semibold tracking-tight text-foreground">
                  {visibleIssues.length === 0 ? "Nothing matches this view" : `${visibleIssues.length} issue${visibleIssues.length === 1 ? "" : "s"} to review`}
                </h2>
              </div>
              <p className="text-xs text-muted-foreground">Select a row to open its triage workspace.</p>
            </div>

            {issues.issues === null ? (
              <EmptyState
                icon={RefreshCw}
                title={issues.loading ? "Loading Sentry issues" : "No issue data yet"}
                description={issues.loading ? "Fetching the latest local snapshot for this scope." : "Refresh this scope to fetch a local Sentry snapshot."}
                action={issues.loading ? undefined : <ActionButton type="button" icon={RefreshCw} onClick={() => void issues.refresh(true)}>Refresh issues</ActionButton>}
              />
            ) : issues.issues.length === 0 ? (
              <EmptyState
                icon={Check}
                title="No issues in this snapshot"
                description="Sentry returned no issues for the saved query, time range, and selected project."
                action={allProjectsSelected || selectedConnection === undefined ? undefined : (
                  <ActionButton type="button" icon={Settings2} onClick={() => setEditing(selectedConnection.id)}>
                    Review connection
                  </ActionButton>
                )}
              />
            ) : visibleIssues.length === 0 ? (
              <EmptyState
                icon={Search}
                title="No issues match these filters"
                description="Try a broader search, status, or environment filter."
                action={<ActionButton type="button" icon={X} onClick={() => { setSearch(""); setStatusFilter(defaultIssueStatusFilter); setEnvironmentFilter("all"); }}>Clear filters</ActionButton>}
              />
            ) : (
              <div className="space-y-3">
                {visibleIssues.map((issue) => {
                  const sourceConnection = isAggregatedIssue(issue)
                    ? connections.find((connection) => connection.id === issue.connectionId)
                    : selectedConnection;
                  const sourceProjectSlug = isAggregatedIssue(issue) ? issue.projectSlug : selectedProjectSlug;
                  if (sourceConnection === undefined || sourceProjectSlug === null) return null;
                  return (
                    <IssueRow
                      key={issueSubPath(sourceConnection.id, sourceProjectSlug, issue.id)}
                      issue={issue}
                      onOpen={() => onOpenIssue(sourceConnection, sourceProjectSlug, issue)}
                    />
                  );
                })}
              </div>
            )}

            {issues.issues === null ? null : (
              <div className="grid gap-3 sm:grid-cols-3">
                <MetricCard label="Issues in view" value={visibleIssues.length} detail={`${issues.issues.length} loaded`} icon={Search} />
                <MetricCard label="Active now" value={activeIssueCount} detail="Unresolved or open" icon={CircleX} />
                <MetricCard label="Events represented" value={numberFormatter.format(visibleEventCount)} detail="Across visible issues" icon={Sparkles} />
              </div>
            )}

            <div className={`${panelClass} flex flex-wrap items-center justify-between gap-4 border-dashed bg-background/70 p-4`}>
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                  <RefreshCw aria-hidden="true" className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">Local snapshot</p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {issues.fetchedAt === null
                      ? "No snapshot loaded yet"
                      : `${issues.fromCache ? "Saved locally" : "Synced just now"} · ${formatDate(issues.fetchedAt)}${!issues.complete ? issues.hasMore ? " · More available" : " · Incomplete" : ""}`}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap justify-end gap-2">
                {canLoadMore ? (
                  <ActionButton
                    type="button"
                    icon={ChevronRight}
                    onClick={() => {
                      if (canShowMoreCached) {
                        setDisplayLimit((current) => current + Number.parseInt(selectedConnection?.filters.limit ?? defaultFilters.limit, 10));
                        return;
                      }
                      void issues.loadMore().then((loaded) => {
                        if (loaded) {
                          setDisplayLimit((current) => current + Number.parseInt(selectedConnection?.filters.limit ?? defaultFilters.limit, 10));
                        }
                      });
                    }}
                    disabled={issues.loading}
                  >
                    {issues.loading ? "Loading…" : canShowMoreCached ? "Show more" : "Load more"}
                  </ActionButton>
                ) : null}
                <ActionButton
                  type="button"
                  icon={RefreshCw}
                  onClick={() => void issues.refresh(true)}
                  disabled={issues.loading}
                >
                  {issues.loading ? "Refreshing…" : "Refresh"}
                </ActionButton>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function IssueDetailPage({
  connection,
  projectSlug,
  issueId,
  onBack,
}: {
  connection: SentryConnection;
  projectSlug: string;
  issueId: string;
  onBack: () => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const { projects: localProjects } = useLocalProjects();
  const [triageSetup, setTriageSetup] = useState<"first" | "another" | null>(null);
  const [triageLoading, setTriageLoading] = useState(false);
  const [triageError, setTriageError] = useState<string | null>(null);
  const [statusAction, setStatusAction] = useState<SentryIssueStatus>("resolved");
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const detailData = useIssueDetail(connection.id, projectSlug, issueId);
  const manualLink = connection.projectLinks.find((link) => link.projectSlug === projectSlug) ?? null;
  const automaticLink = automaticLocalProjectLink(projectSlug, localProjects);
  const linkedProjectId = manualLink?.localProjectId ?? automaticLink?.localProjectId ?? null;
  const linkedProject = localProjects.find((project) => project.id === linkedProjectId) ?? null;
  const issue = detailData.issue;
  const detailedIssue = detailData.issue;
  const recentEvents = detailedIssue?.events ?? [];
  const latestEvent = detailedIssue?.latestEvent ?? null;
  const fetchedAt = detailData.fetchedAt;
  const fromCache = detailData.fromCache;
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const selectedEventSummary = selectedEventId === null
    ? latestEvent ?? recentEvents[0] ?? null
    : recentEvents.find((event) => event.id === selectedEventId) ??
      (latestEvent?.id === selectedEventId ? latestEvent : null);
  const selectedEventFetchId = selectedEventId !== null && selectedEventId !== latestEvent?.id
    ? selectedEventId
    : null;
  const selectedEventData = useIssueEvent(
    connection.id,
    projectSlug,
    issueId,
    selectedEventFetchId,
  );
  const triageThreads = useTriageThreads(connection.id, projectSlug, issueId);
  const firstRelease = detailedIssue?.firstRelease ?? null;
  const lastRelease = detailedIssue?.lastRelease ?? null;

  useEffect(() => {
    const availableIds = recentEvents.map((event) => event.id);
    const fallbackId = latestEvent?.id ?? recentEvents[0]?.id ?? null;
    setSelectedEventId((current) =>
      current !== null && (current === latestEvent?.id || availableIds.includes(current))
        ? current
        : fallbackId,
    );
  }, [detailedIssue?.id, latestEvent?.id, recentEvents]);



  if (issue === null) {
    return (
      <div className="h-full min-h-0 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4 md:p-5">
          <ActionButton
            type="button"
            icon={ArrowLeft}
            onClick={onBack}
            aria-label="Back to Sentry issues"
          >
            Back to issues
          </ActionButton>
          {detailData.error === null ? null : (
            <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
              {detailData.error}
            </div>
          )}
          <Message>
            {detailData.loading
              ? "Loading the Sentry issue…"
              : "This issue could not be loaded from Sentry."}
          </Message>
        </div>
      </div>
    );
  }

  const tone = issueStatusTone(issue.status);
  const issueSeverity = badgeSeverityForIssue(issue);
  const SeverityIcon = severityIcons[issueSeverity];
  const selectedEvent = selectedEventData.event ?? selectedEventSummary;
  const triage = async (newRun = false) => {
    if (linkedProjectId === null) return;
    const previous = triageThreads.threads[0];
    if (!newRun && previous) {
      navigate.toThread(previous.threadId);
      return;
    }
    setTriageError(null);
    setTriageSetup(newRun ? "another" : "first");
  };

  const startTriage = async (request: NewThreadRequest) => {
    if (triageSetup === null || triageLoading) return;
    setTriageLoading(true);
    setTriageError(null);
    try {
      if (request.projectId !== linkedProjectId) throw new Error("Choose the BB project linked to this issue.");
      if (request.permissionMode !== "accept-edits") throw new Error("Choose a Plan-capable provider and the Accept edits permission setting for triage.");
      if (request.pluginSubmission) throw new Error("Use Send or Schedule to start the investigation.");
      const notes = request.input.map((part) => {
        if (part.type !== "text" || part.mentions?.length) throw new Error("Use plain text for triage instructions.");
        return part.text;
      }).join("\n").trim();
      const result = await rpc.call("triageIssue", {
        connectionId: connection.id,
        projectSlug,
        issueId,
        newRun: triageSetup === "another",
        selection: {
          projectId: request.projectId, providerId: request.providerId, model: request.model,
          reasoningLevel: request.reasoningLevel, environment: request.environment, notes,
          ...(request.serviceTier !== undefined && { serviceTier: request.serviceTier }),
          ...(request.sessionOptions !== undefined && { sessionOptions: request.sessionOptions }),
          ...(request.sendAt !== undefined && { sendAt: request.sendAt }),
        },
      });
      setTriageSetup(null);
      await triageThreads.refresh();
      navigate.toThread(result.threadId);
    } catch (cause) {
      setTriageError(errorMessage(cause));
      throw cause;
    } finally {
      setTriageLoading(false);
    }
  };

  const updateStatus = async () => {
    const labels: Record<SentryIssueStatus, string> = {
      resolved: "resolved",
      resolvedInNextRelease: "resolved in the next release",
      unresolved: "reopened",
    };
    if (!window.confirm(`Mark ${issue.shortId} as ${labels[statusAction]}?`)) return;
    setStatusLoading(true);
    setStatusError(null);
    try {
      await rpc.call("updateIssueStatus", {
        connectionId: connection.id,
        projectSlug,
        issueId,
        status: statusAction,
      });
      await detailData.refresh(true);
    } catch (cause) {
      setStatusError(errorMessage(cause));
    } finally {
      setStatusLoading(false);
    }
  };


  return (
    <div className="h-full min-h-0 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 bg-muted/20 p-4 md:p-6">
        <div className="sticky top-0 z-10 -mx-1 rounded-2xl border border-border/80 bg-background/95 p-3 shadow-sm backdrop-blur md:-mx-2">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <ActionButton
                type="button"
                icon={ArrowLeft}
                onClick={onBack}
                aria-label="Back to Sentry issues"
                className="shrink-0"
              >
                Back to issues
              </ActionButton>
              <div className="min-w-0 border-l border-border/70 pl-3" title={connection.label + " · " + projectSlug}>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Issue workspace</p>
                <p className="truncate text-xs text-foreground">
                  <span className="font-medium">{connection.label}</span>
                  <span className="px-1 text-muted-foreground" aria-hidden="true">·</span>
                  <span className="font-mono">{projectSlug}</span>
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {issue.permalink === null ? null : (
                <UrlLink
                  className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  href={issue.permalink}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink aria-hidden="true" className="size-4" />
                  Open in Sentry
                </UrlLink>
              )}
              <ActionButton
                type="button"
                icon={RefreshCw}
                aria-label={detailData.loading ? "Refreshing Sentry issue" : "Refresh Sentry issue"}
                title={detailData.loading ? "Refreshing Sentry issue" : "Refresh Sentry issue"}
                onClick={() => void detailData.refresh(true)}
                disabled={detailData.loading}
                className="px-2.5 sm:px-3"
              >
                <span className="hidden sm:inline">{detailData.loading ? "Refreshing…" : "Refresh"}</span>
              </ActionButton>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {linkedProjectId === null ? (
                <span
                  className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground"
                  title="Edit the Sentry connection to link this project to a local BB checkout"
                >
                  <Link2 aria-hidden="true" className="size-3.5 shrink-0" />
                  Link a local project to enable triage
                </span>
              ) : (
                <>
                  {manualLink === null && automaticLink !== null ? (
                    <span
                      className="hidden max-w-full items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground lg:inline-flex"
                      title={`Detected from the local BB project's git origin ${automaticLink.repository}`}
                    >
                      <GitBranch aria-hidden="true" className="size-3.5 shrink-0" />
                      Auto-linked via <span className="truncate font-mono">{automaticLink.repository}</span>
                    </span>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <ActionButton
                      type="button"
                      icon={Sparkles}
                      variant="primary"
                      onClick={() => void triage()}
                      disabled={triageLoading}
                      title={linkedProject === null ? "Start triage in the linked local BB project" : "Open the linked triage thread in " + linkedProject.name}
                    >
                      {triageLoading ? "Opening…" : triageThreads.threads.length > 0 ? "Open triage" : "Start triage"}
                    </ActionButton>
                    {triageThreads.threads.length === 0 ? null : (
                      <ActionButton
                        type="button"
                        icon={Plus}
                        onClick={() => void triage(true)}
                        disabled={triageLoading}
                      >
                        New triage run
                      </ActionButton>
                    )}
                  </div>
                </>
              )}
            </div>
            {connection.issueStatusWriteProjectSlugs.includes(projectSlug) ? (
              <div className="flex shrink-0 items-center gap-2 rounded-xl border border-border/80 bg-muted/30 p-1.5">
                <span className="hidden px-1 text-xs font-medium text-muted-foreground sm:inline">Status</span>
                <label className="sr-only" htmlFor="sentry-issue-status-action">Change issue status</label>
                <select
                  id="sentry-issue-status-action"
                  className="rounded-lg border border-border bg-background px-2.5 py-2 text-sm text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-60"
                  value={statusAction}
                  onChange={(event) => setStatusAction(event.target.value as SentryIssueStatus)}
                  disabled={statusLoading}
                >
                  <option value="resolved">Resolve</option>
                  <option value="resolvedInNextRelease">Resolve in next release</option>
                  <option value="unresolved">Reopen</option>
                </select>
                <ActionButton
                  type="button"
                  icon={statusAction === "unresolved" ? RefreshCw : Check}
                  onClick={() => void updateStatus()}
                  disabled={statusLoading}
                  className="shadow-sm"
                >
                  {statusLoading ? "Updating…" : "Apply"}
                </ActionButton>
              </div>
            ) : null}
          </div>
        </div>

        {triageSetup && linkedProjectId && (
          <section aria-label="Start Sentry triage" className={panelClass + " space-y-3 p-4"}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">Start triage</h2>
              <ActionButton type="button" variant="quiet" disabled={triageLoading} onClick={() => setTriageSetup(null)}>Cancel</ActionButton>
            </div>
            <p className="text-sm text-muted-foreground">
              Choose a Plan-capable model and a workspace for {linkedProject?.name ?? "the linked project"}.
              Sending shares issue identifiers and limited exception metadata with that model.
            </p>
            <NewThreadComposer
              defaultProjectId={linkedProjectId}
              defaultPermissionMode="accept-edits"
              initialPrompt="Investigate this issue and propose a fix."
              draftKey={JSON.stringify(["sentry-triage", connection.id, projectSlug, issueId, linkedProjectId])}
              layout="document"
              onSubmit={startTriage}
            />
          </section>
        )}

        <section className={`relative overflow-hidden rounded-2xl border border-foreground/10 bg-foreground text-background shadow-md dark:border-foreground/15 dark:bg-[#171a21] dark:text-foreground`}>
          <span className="pointer-events-none absolute -right-12 -top-20 size-64 rounded-full border-[24px] border-destructive/15" aria-hidden="true" />
          <div className="relative p-5 md:p-7">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide">
              <span className={"inline-flex items-center gap-1.5 rounded-md px-2 py-1 " + severityHeroBadgeClasses[issueSeverity]}>
                <SeverityIcon aria-hidden="true" className="size-3.5" />
                {severityLabels[issueSeverity]}
              </span>
              <span className={"inline-flex items-center gap-1.5 text-background/70 dark:text-foreground/70 " + tone.text}>
                <span className={"size-2 rounded-full " + tone.dot} aria-hidden="true" />
                {issue.status}
              </span>
              <span className="font-mono text-background/50 dark:text-foreground/50">{issue.shortId}</span>
            </div>
            <h1 className="mt-5 max-w-4xl break-words text-2xl font-semibold tracking-tight md:text-3xl">{issue.title}</h1>
            {issue.culprit === null ? null : (
              <p className="mt-2 max-w-4xl break-words font-mono text-sm text-background/60 dark:text-foreground/60">{issue.culprit}</p>
            )}
            <dl className="mt-7 grid gap-5 border-t border-background/10 pt-5 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wide text-background/50 dark:text-foreground/50">Events</dt>
                <dd className="mt-1 text-base font-semibold tabular-nums">{numberFormatter.format(issue.count)}</dd>
              </div>
              {detailedIssue === null ? null : (
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-background/50 dark:text-foreground/50">Users affected</dt>
                  <dd className="mt-1 text-base font-semibold tabular-nums">{numberFormatter.format(detailedIssue.userCount)}</dd>
                </div>
              )}
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wide text-background/50 dark:text-foreground/50">Last seen</dt>
                <dd className="mt-1 text-sm">{formatDate(issue.lastSeen)}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wide text-background/50 dark:text-foreground/50">First seen</dt>
                <dd className="mt-1 text-sm">{formatDate(issue.firstSeen)}</dd>
              </div>
            </dl>
          </div>
          <div className="relative flex flex-wrap items-center justify-between gap-3 border-t border-background/10 bg-background/10 px-5 py-3 text-xs text-background/70 dark:border-foreground/10 dark:bg-foreground/10 dark:text-foreground/70 md:px-7">
            <span>{fromCache ? "Local snapshot" : "Synced"} · {fetchedAt === null ? "Not recorded" : formatDate(fetchedAt)}</span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Link2 aria-hidden="true" className="size-3.5" />
              {linkedProjectId === null ? "Triage not ready · link a local project" : `Ready for triage · ${linkedProject?.name ?? "local project linked"}`}
            </span>
          </div>
        </section>

        {detailData.warning === null ? null : (
          <div role="alert" className="rounded-xl border border-border bg-muted p-4 text-sm text-muted-foreground">
            Showing the last saved issue detail. Refresh failed: {detailData.warning}
          </div>
        )}
        {detailData.error === null ? null : (
          <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
            Issue detail unavailable: {detailData.error}
          </div>
        )}
        {triageError === null ? null : (
          <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
            Could not start triage: {triageError}
          </div>
        )}
        {statusError === null ? null : (
          <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
            Could not update the Sentry issue status: {statusError}
          </div>
        )}

        {selectedEventData.error === null ? null : (
          <div role="alert" className="rounded-xl border border-border bg-muted p-4 text-sm text-muted-foreground">
            Selected event detail is unavailable: {selectedEventData.error}
          </div>
        )}
        {selectedEventData.warning === null ? null : (
          <div role="alert" className="rounded-xl border border-border bg-muted p-4 text-sm text-muted-foreground">
            Showing the selected event summary. Detailed context could not be loaded: {selectedEventData.warning}
          </div>
        )}
        {triageThreads.error === null ? null : (
          <div role="alert" className="rounded-xl border border-border bg-muted p-4 text-sm text-muted-foreground">
            Related triage threads are unavailable: {triageThreads.error}
          </div>
        )}
        <section className={`${panelClass} overflow-hidden`}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-primary/5 px-5 py-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Sparkles aria-hidden="true" className="size-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-foreground">Related BB triage threads</h2>
                <p className="mt-1 text-xs text-muted-foreground">Keep investigations attached to this Sentry issue.</p>
              </div>
            </div>
            <span className={"rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide " + (linkedProjectId === null ? "bg-muted text-muted-foreground" : "bg-accent/15 text-accent-foreground")}>
              {triageThreads.loading ? "Loading…" : triageThreads.threads.length > 0 ? triageThreads.threads.length + " linked" : linkedProjectId === null ? "Link required" : "Ready to start"}
            </span>
          </div>
          <div className="p-5">
          {triageThreads.threads.length === 0 ? (
            <div className="flex flex-wrap items-start gap-4 rounded-xl border border-dashed border-border bg-muted/20 p-4">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-background text-muted-foreground">
                <Link2 aria-hidden="true" className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">
                  {linkedProjectId === null ? "Link a local project before triage" : "Ready for your first triage run"}
                </p>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  {linkedProjectId === null
                    ? "Edit this Sentry connection and choose the matching BB checkout. This keeps investigation context anchored to the right codebase."
                    : "Start triage to open a BB thread with this issue and its bounded debugging context."}
                </p>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-border/70 rounded-xl border border-border/70">
              {triageThreads.threads.map((thread) => (
                <li key={thread.threadId}>
                  <button
                    type="button"
                    onClick={() => navigate.toThread(thread.threadId)}
                    className="flex w-full items-start justify-between gap-3 px-3 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {thread.title ?? thread.threadId}
                      </span>
                      <span className="mt-1 block truncate font-mono text-xs text-muted-foreground">
                        {thread.threadId}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-xs text-muted-foreground">
                      <TriageThreadStatus status={thread.status} />
                      <time className="mt-1 block">{formatDate(thread.createdAt)}</time>
                    </span>
                    <ChevronRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          </div>
        </section>

        {detailedIssue === null && detailData.loading ? (
          <div className="rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            Loading additional Sentry details…
          </div>
        ) : null}

        {detailedIssue === null ? null : (
          <>
            <section className={`${panelClass} p-5`}>
              <SectionHeading
                icon={Info}
                title="Issue details"
                description="The current Sentry classification and ownership context."
              />
              <dl className="mt-4 grid gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
                <DetailField label="Level" value={detailedIssue.level} />
                <DetailField label="Priority" value={detailedIssue.priority} />
                <DetailField label="Platform" value={detailedIssue.platform} />
                <DetailField label="Type" value={detailedIssue.issueType ?? detailedIssue.issueCategory} />
                <DetailField label="Project" value={detailedIssue.projectName ?? detailedIssue.projectSlug} mono />
                <DetailField label="Assigned to" value={detailedIssue.assignedTo} />
                <DetailField label="Users affected" value={detailedIssue.userCount} />
                <DetailField label="Comments" value={detailedIssue.numComments} />
                <DetailField label="User reports" value={detailedIssue.userReportCount} />
                <DetailField label="Substatus" value={detailedIssue.substatus} />
                <DetailField label="Logger" value={detailedIssue.logger} mono />
              </dl>
            </section>

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(18rem,0.8fr)]">
              <section className={`${panelClass} p-5`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <SectionHeading
                    icon={Search}
                    title="Event debugging context"
                    description="Latest event summary with bounded diagnostic context."
                  />
                  {selectedEvent === null ? null : (
                    <span className="max-w-full truncate font-mono text-xs text-muted-foreground" title={selectedEvent.id}>
                      {selectedEvent.id}
                    </span>
                  )}
                </div>
                {recentEvents.length > 1 ? (
                  <label className="mt-4 block text-xs font-medium text-muted-foreground" htmlFor="sentry-recent-event">
                    Recent event
                    <select
                      id="sentry-recent-event"
                      value={selectedEvent?.id ?? ""}
                      onChange={(event) => setSelectedEventId(event.target.value || null)}
                      className="mt-1.5 block w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-xs text-foreground outline-none focus:ring-2 focus:ring-ring"
                    >
                      {recentEvents.map((event) => (
                        <option key={event.id} value={event.id}>
                          {formatDate(event.timestamp)} · {event.title ?? event.id}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {selectedEventData.loading ? (
                  <p role="status" className="mt-3 text-xs text-muted-foreground">Loading selected event context…</p>
                ) : null}
                {selectedEvent === null ? (
                  <p className="mt-4 text-sm text-muted-foreground">No event summary was returned.</p>
                ) : (
                  <>
                    <h3 className="mt-4 break-words text-base font-semibold text-foreground">
                      {selectedEvent.title ?? "Selected event"}
                    </h3>
                    {selectedEvent.message === null || selectedEvent.message === selectedEvent.title ? null : (
                      <p className="mt-2 break-words whitespace-pre-wrap font-mono text-sm text-muted-foreground">
                        {selectedEvent.message}
                      </p>
                    )}
                    <dl className="mt-5 grid gap-x-4 gap-y-5 border-t border-border/70 pt-5 sm:grid-cols-2">
                      <DetailField label="Received" value={formatDate(selectedEvent.timestamp)} />
                      <DetailField label="Environment" value={selectedEvent.environment} />
                      <DetailField label="Platform" value={selectedEvent.platform} />
                      <DetailField label="Release" value={selectedEvent.release} mono />
                      <DetailField label="Location" value={selectedEvent.location} mono />
                      <DetailField label="Event type" value={selectedEvent.type} />
                    </dl>
                    {selectedEvent.metadataType === null && selectedEvent.metadataValue === null ? null : (
                      <div className="mt-5 border-t border-border/70 pt-4">
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          {selectedEvent.metadataType ?? "Event metadata"}
                        </p>
                        <p className="mt-2 max-h-32 overflow-auto break-words whitespace-pre-wrap font-mono text-sm text-foreground">
                          {selectedEvent.metadataValue ?? "No value"}
                        </p>
                      </div>
                    )}
                    {selectedEvent.tags.length === 0 ? null : (
                      <div className="mt-5 border-t border-border/70 pt-4">
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Event tags</p>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {selectedEvent.tags.map((tag) => (
                            <span
                              key={tag.key + ":" + tag.value}
                              className="max-w-full truncate rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground"
                              title={tag.key + ": " + tag.value}
                            >
                              {tag.key}: {tag.value}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    <EventDebugContext event={selectedEvent} />
                  </>
                )}
              </section>

              <section className={`${panelClass} p-5`}>
                <SectionHeading
                  icon={GitBranch}
                  title="Releases"
                  description="Versions associated with this issue."
                />
                <dl className="mt-4 space-y-5">
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">First release</dt>
                    <dd className="mt-1 break-words font-mono text-sm text-foreground">
                      {firstRelease?.shortVersion ?? firstRelease?.version ?? "Not set"}
                    </dd>
                    {firstRelease?.dateCreated ? (
                      <p className="mt-1 text-xs text-muted-foreground">Created {formatDate(firstRelease.dateCreated)}</p>
                    ) : null}
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Last release</dt>
                    <dd className="mt-1 break-words font-mono text-sm text-foreground">
                      {lastRelease?.shortVersion ?? lastRelease?.version ?? "Not set"}
                    </dd>
                    {lastRelease?.dateCreated ? (
                      <p className="mt-1 text-xs text-muted-foreground">Created {formatDate(lastRelease.dateCreated)}</p>
                    ) : null}
                  </div>
                </dl>
              </section>
            </div>

            {detailedIssue.activity.length === 0 ? null : (
              <section className={`${panelClass} p-5`}>
                <SectionHeading icon={RefreshCw} title="Activity" description="Recent changes recorded by Sentry." />
                <ol className="mt-3 divide-y divide-border/70">
                  {detailedIssue.activity.map((activity) => (
                    <li key={activity.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                      <span className="size-2 shrink-0 rounded-full bg-muted-foreground" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-sm text-foreground">{readableActivityType(activity.type)}</p>
                        <time className="mt-0.5 block text-xs text-muted-foreground">
                          {formatDate(activity.dateCreated)}
                        </time>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </>
        )}

        <div className="grid gap-4 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <section className={`${panelClass} p-5`}>
            <SectionHeading icon={Search} title="Environments" description="Where this issue has been observed." />
            {issue.environments.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">No environment recorded.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {issue.environments.map((environment) => (
                  <div key={environment} className="flex min-w-0 items-center gap-2 rounded-md border border-border/70 bg-muted/30 px-3 py-2">
                    <span className="size-1.5 shrink-0 rounded-full bg-muted-foreground" aria-hidden="true" />
                    <span className="truncate font-mono text-sm text-foreground">{environment}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={`${panelClass} p-5`}>
            <SectionHeading icon={Link2} title="Tags" description="Useful dimensions from the issue snapshot." />
            {issue.topTags.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">No tags recorded.</p>
            ) : (
              <dl className="mt-3 divide-y divide-border/70 rounded-lg border border-border/70">
                {issue.topTags.map((tag) => (
                  <div key={tag.key + ":" + tag.value} className="grid gap-1 px-3 py-2.5 text-sm sm:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] sm:gap-4">
                    <dt className="truncate text-muted-foreground" title={tag.key}>{tag.key}</dt>
                    <dd className="break-words text-foreground" title={tag.value}>{tag.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
        </div>

      </div>
    </div>
  );
}

function SentryIssueEmbedPanel({ params }: { params: unknown }) {
  const navigate = useBbNavigate();
  const state = useConnections();
  const target = parseSentryIssuePanelParams(params);

  if (target === null) {
    return (
      <div className="p-4 text-sm text-muted-foreground">
        This Sentry issue link is incomplete. Open it from a fresh issue card.
      </div>
    );
  }
  if (state.connections === null) {
    return <div className="p-4 text-sm text-muted-foreground">Loading Sentry connections…</div>;
  }
  const connection = state.connections.find((item) => item.id === target.connectionId);
  if (!connection?.configured || !connection.projectSlugs.includes(target.projectSlug)) {
    return (
      <div className="m-4 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
        This Sentry connection or project is no longer configured.
      </div>
    );
  }

  return (
    <IssueDetailPage
      key={JSON.stringify([connection.cacheId, target.projectSlug, target.issueId])}
      connection={connection}
      projectSlug={target.projectSlug}
      issueId={target.issueId}
      onBack={() => navigate.toPluginPanel("issues", { subPath: "" })}
    />
  );
}

function PluginPage({ subPath }: { subPath: string }) {
  const navigate = useBbNavigate();
  const state = useConnections();
  const route = parseIssueRoute(subPath);
  if (state.connections === null || state.connections.length === 0) {
    return (
      <SetupPage
        {...state}
      />
    );
  }
  if (route.view === "issue") {
    const connection = state.connections.find((item) => item.id === route.connectionId);
    if (connection !== undefined && connection.configured && connection.projectSlugs.includes(route.projectSlug)) {
      return (
        <IssueDetailPage
          key={JSON.stringify([connection.cacheId, route.projectSlug, route.issueId])}
          connection={connection}
          projectSlug={route.projectSlug}
          issueId={route.issueId}
          onBack={() => navigate.toPluginPanel("issues", { subPath: "" })}
        />
      );
    }
  }
  return (
    <IssuesPage
      key={JSON.stringify(state.connections.map((connection) => connection.cacheId))}
      connections={state.connections}
      refreshConnections={state.refresh}
      connectionError={state.error}
      onOpenIssue={(connection, projectSlug, issue) => {
        navigate.toPluginPanel("issues", {
          subPath: issueSubPath(connection.id, projectSlug, issue.id),
        });
      }}
    />
  );
}

export default definePluginApp((app) => {
  app.slots.settingsSection({
    id: "connections",
    title: "Connections",
    description: "Add and manage personal, work, and other Sentry accounts without editing stored configuration.",
    component: ConnectionsSettingsSection,
  });
  app.slots.navPanel({
    id: "issues",
    title: "Sentry Issues",
    icon: "Bug",
    path: "issues",
    component: PluginPage,
    experimental_useBadge: useNewIssueBadge,
  });
  app.slots.experimental_tab({
    context: { kind: "thread" },
    availability: "action",
    id: "issue",
    title: "Sentry issue",
    icon: "Bug",
    component: SentryIssueEmbedPanel,
  });
  app.slots.messageDirective({
    id: "sentry-issue",
    component: SentryIssueDirectiveCard,
  });
});
