// @vitest-environment jsdom

import { fireEvent, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { describe, expect, it } from "vitest";
import { normalizeIssueDetail, type SentryIssueCard } from "../src/sentry-core";

const baseCard: SentryIssueCard = {
  issue: {
    id: "42",
    shortId: "LA_API-3Z",
    title: "Realtime token request failed",
    status: "unresolved",
    severity: "error",
    firstSeen: "2026-08-30T10:00:00Z",
    lastSeen: "2026-09-01T10:00:00Z",
    count: 12,
    environments: ["production"],
    topTags: [],
    culprit: "middleware in func1",
    permalink: "https://sentry.example.test/issues/42",
    triage: {
      isRunning: false,
      runCount: 1,
      lastRunAt: "2026-09-01T10:05:00Z",
      lastStatus: "idle",
    },
  },
  connectionLabel: "Learn Anything",
  orgSlug: "acme",
  projectSlug: "la_api",
  fetchedAt: "2026-09-01T10:06:00Z",
  fromCache: false,
  warning: null,
};

async function issueDirective() {
  const app = await loadPluginApp(() => import("../src/app.tsx"));
  const directive = app.messageDirectives.find((item) => item.id === "sentry-issue");
  if (directive === undefined) throw new Error("Sentry issue message directive was not registered");
  return directive;
}

describe("Sentry issue message cards", () => {
  it("registers, loads, refreshes, and opens a live issue card", async () => {
    const directive = await issueDirective();
    let calls = 0;
    const rendered = renderSlot(
      directive,
      {
        attributes: {
          connection: "work",
          project: "web",
          issue: "42",
        },
      },
      {
        rpc: {
          getIssueCard: async () => {
            calls += 1;
            return calls === 1
              ? baseCard
              : {
                ...baseCard,
                issue: {
                  ...baseCard.issue,
                  triage: {
                    ...baseCard.issue.triage,
                    lastStatus: "completed",
                  },
                },
              };
          },
        },
        experimental_panel: { openTab: () => true },
      },
    );

    await waitFor(() => expect(rendered.getByText("Realtime token request failed")).toBeTruthy());
    expect(calls).toBe(1);
    expect(rendered.getByText("Triage run recorded")).toBeTruthy();
    expect(rendered.getByText("Learn Anything")).toBeTruthy();

    await rendered.behavior.emitRealtime("triage-changed", {
      connectionId: "work",
      projectSlug: "web",
      issueId: "42",
    });
    await waitFor(() => expect(calls).toBe(2));
    await waitFor(() => expect(rendered.getByText("Triage complete")).toBeTruthy());
    expect(rendered.getByRole("link", { name: "Open LA_API-3Z in Sentry" }).getAttribute("href"))
      .toBe("https://sentry.example.test/issues/42");

    fireEvent.click(rendered.getByRole("button", { name: /View Sentry issue LA_API-3Z/iu }));
    expect(rendered.inspection.experimental_panelCalls).toContainEqual({
      method: "openTab",
      options: {
        tab: { context: { kind: "thread" }, availability: "action", id: "issue" },
        title: "LA_API-3Z",
        params: {
          connectionId: "work",
          projectSlug: "web",
          issueId: "42",
        },
      },
    });
    rendered.lifecycle.unmount();
  });

  it("shows a safe fallback for incomplete directive attributes", async () => {
    const directive = await issueDirective();
    const rendered = renderSlot(directive, { attributes: { connection: "work", issue: "42" } });

    expect(rendered.getByText("Invalid Sentry issue link. Expected connection, project, and issue identifiers.")).toBeTruthy();
    expect(rendered.inspection.rpcCalls).toEqual([]);
    rendered.lifecycle.unmount();
  });
});

it("opens the native triage composer only for a new run, and waits for submit", async () => {
  const app = await loadPluginApp(() => import("../src/app.tsx"));
  const page = app.navPanels.find((item) => item.id === "issues")!;
  const requests: unknown[] = [];
  let threads: { threadId: string; projectId: string; status: string; createdAt: string; title: string }[] = [];
  const rendered = renderSlot(page, { subPath: "issue/work/web/42" }, { rpc: {
    getConnections: () => ({ connections: [{
      id: "work", cacheId: "cache", label: "Work", configured: true, projectSlugs: ["web"],
      projectLinks: [{ projectSlug: "web", localProjectId: "local-web" }], issueStatusWriteProjectSlugs: [],
    }] }),
    getLocalProjects: () => ({ projects: [{ id: "local-web", name: "Web", repositories: [] }] }),
    getIssueDetail: () => ({ issue: normalizeIssueDetail({ id: "42", title: "Test", project: { slug: "web" } }), warning: null, fetchedAt: null, fromCache: true }),
    getTriageThreads: () => ({ threads }),
    triageIssue: (input) => {
      requests.push(input);
      threads = [{ threadId: "triage-1", projectId: "local-web", status: "idle", createdAt: "2026-01-01", title: "Triage" }];
      return { threadId: "triage-1", relatedThreads: threads, reused: false };
    },
  } });
  try {
    const start = () => fireEvent.click(rendered.getByRole("button", { name: "Start triage" }));
    await waitFor(() => expect(rendered.getByRole("button", { name: "Start triage" })).toBeTruthy());
    start();
    expect(rendered.getByTestId("bb-new-thread-composer").getAttribute("data-default-project-id")).toBe("local-web");
    fireEvent.click(rendered.getByRole("button", { name: "Cancel" }));
    expect(rendered.queryByTestId("bb-new-thread-composer")).toBeNull();
    expect(requests).toEqual([]);
    start();
    fireEvent.click(rendered.getByTestId("bb-new-thread-composer-submit"));
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]).toMatchObject({ issueId: "42", selection: { projectId: "local-web", providerId: "codex" } });
    await waitFor(() => expect(rendered.getByRole("button", { name: "Open triage" })).toBeTruthy());
    fireEvent.click(rendered.getByRole("button", { name: "Open triage" }));
    expect(rendered.queryByTestId("bb-new-thread-composer")).toBeNull();
    fireEvent.click(rendered.getByRole("button", { name: "New triage run" }));
    expect(rendered.getByTestId("bb-new-thread-composer")).toBeTruthy();
    expect(requests).toHaveLength(1);
  } finally { rendered.lifecycle.unmount(); }
});
