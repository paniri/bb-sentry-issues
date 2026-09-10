import assert from "node:assert/strict";
import test from "node:test";
import {
  createFakePluginHost,
  makeThreadResponse,
} from "@get-bb/plugin-sdk/testing";
import plugin from "../src/server.ts";

let hostNumber = 0;

function response(value, status = 200, headers = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function connection(id = "work", projectSlug = "web", projectLinks = []) {
  return {
    id,
    label: id,
    orgSlug: "acme",
    projectSlugs: [projectSlug],
    projectLinks,
    baseUrl: "https://sentry.example.test",
    filters: { environment: "", timeRange: "24h", query: "", limit: "20" },
  };
}

function issue(id, projectSlug = "web") {
  return {
    id,
    shortId: projectSlug.toUpperCase() + "-" + id,
    title: "Issue " + id,
    status: "unresolved",
    count: "1",
    project: { slug: projectSlug },
    lastSeen: "2026-08-30T10:00:00Z",
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.fail("timed out waiting for test state");
}

async function loadHost({
  connections = [],
  tokens = {},
  fetchResponse = async () => response([]),
  sdk = {},
  agentSkillIds = [],
} = {}) {
  const previousFetch = globalThis.fetch;
  const host = createFakePluginHost({
    pluginId: "sentry-contract-" + (++hostNumber),
    settings: { connectionTokens: JSON.stringify(tokens) },
    sdk: { plugins: { updateSettings: () => undefined }, ...sdk },
    agentSkillIds,
  });
  globalThis.fetch = (input, init) => fetchResponse(new URL(input), init);
  try {
    await host.bb.storage.kv.set("sentry-connections", connections);
    await plugin(host.bb);
    return {
      host,
      cleanup: async () => {
        globalThis.fetch = previousFetch;
        await host.harness.lifecycle.dispose();
      },
    };
  } catch (error) {
    globalThis.fetch = previousFetch;
    await host.harness.lifecycle.dispose();
    throw error;
  }
}

test("returns the cached issue badge without waiting for remote refresh", async () => {
  const pending = deferred();
  let started = false;
  const loaded = await loadHost({
    connections: [connection()],
    tokens: { work: "test-token" },
    fetchResponse: async () => {
      started = true;
      return pending.promise;
    },
  });
  try {
    const badgePromise = loaded.host.harness.behavior.callRpc("getIssueBadge", null);
    await waitFor(() => started);

    const result = await Promise.race([
      badgePromise.then((value) => ({ completed: true, value })),
      new Promise((resolve) => setTimeout(() => resolve({ completed: false }), 25)),
    ]);
    assert.equal(result.completed, true);
    assert.deepEqual(result.value, {
      count: 0,
      severityCounts: { error: 0, warning: 0, info: 0 },
      newIssueCount: 0,
      error: true,
    });

    pending.resolve(response([issue("existing")]));
    await loaded.host.harness.behavior.callRpc("refreshIssues", {
      connectionId: "work",
      projectSlug: "web",
    });
    const refreshed = await loaded.host.harness.behavior.callRpc("getIssueBadge", null);
    assert.equal(refreshed.count, 1);
  } finally {
    pending.resolve(response([]));
    await loaded.cleanup();
  }
});

test("registers secret settings and restores externally edited credentials", async () => {
  const token = "secret-token";
  const loaded = await loadHost({
    connections: [connection()],
    tokens: { work: token },
  });
  try {
    const { host } = loaded;
    const descriptors = host.harness.inspection.registrations.settingsDescriptors;
    assert.equal(descriptors.connectionTokens.secret, true);
    assert.equal(descriptors.connectionTokens.type, "string");
    assert.equal(host.harness.inspection.registrations.services.map((service) => service.name).join(","), "sync");
    assert.equal(host.harness.inspection.registrations.mentionProviders[0].id, "sentry-issue");
    assert.ok(host.harness.inspection.registrations.rpcMethods.includes("getConnections"));
    assert.ok(host.harness.inspection.registrations.rpcMethods.includes("removeConnection"));

    const result = await host.harness.behavior.callRpc("getConnections", null);
    assert.equal(result.connections[0].configured, true);
    assert.equal(JSON.stringify(result).includes(token), false);

    await host.harness.behavior.setSettings({
      connectionTokens: JSON.stringify({ work: "edited-outside-connections" }),
    });
    await new Promise((resolve) => setImmediate(resolve));
    const updates = host.harness.inspection.sdk.callsTo("plugins.updateSettings");
    assert.equal(updates.length, 1);
    assert.equal(updates[0][0].values.connectionTokens, JSON.stringify({ work: token }));
    assert.equal(JSON.stringify(await host.harness.behavior.callRpc("getConnections", null)).includes(token), false);
  } finally {
    await loaded.cleanup();
  }
});

test("reports newly detected unresolved issues in the issue badge", async () => {
  let requestCount = 0;
  const loaded = await loadHost({
    connections: [connection()],
    tokens: { work: "test-token" },
    fetchResponse: async () => {
      requestCount += 1;
      const issues = requestCount === 1
        ? [issue("existing")]
        : [issue("existing"), issue("new")];
      return response(issues);
    },
  });
  try {
    const first = await loaded.host.harness.behavior.callRpc("getIssueBadge", null);
    assert.equal(first.count, 0);
    assert.equal(first.newIssueCount, 0);

    await loaded.host.harness.behavior.callRpc("refreshIssues", {
      connectionId: "work",
      projectSlug: "web",
    });
    const second = await loaded.host.harness.behavior.callRpc("getIssueBadge", null);
    assert.equal(second.count, 2);
    assert.equal(second.newIssueCount, 1);

    await loaded.host.harness.behavior.callRpc("refreshIssues", {
      connectionId: "work",
      projectSlug: "web",
    });
    const third = await loaded.host.harness.behavior.callRpc("getIssueBadge", null);
    assert.equal(third.newIssueCount, 0);
    assert.equal(requestCount, 3);
  } finally {
    await loaded.cleanup();
  }
});

test("updates issue status through the UI RPC and native agent tool", async () => {
  const requests = [];
  const loaded = await loadHost({
    connections: [connection()],
    tokens: { work: "write-token" },
    agentSkillIds: ["sentry-issues"],
    fetchResponse: async (url, init) => {
      requests.push({ url, init });
      if (init?.method === "PUT") return response({ status: "resolved" });
      if (url.pathname === "/api/0/projects/acme/web/") {
        return response({ access: ["project:read", "event:write"] });
      }
      if (url.pathname.endsWith("/events/")) return response([]);
      if (url.pathname.includes("/issues/42/")) {
        return response({ ...issue("42"), project: { slug: "web" } });
      }
      return response([issue("42")]);
    },
  });
  try {
    const { host } = loaded;
    await host.harness.behavior.callRpc("refreshIssues", {
      connectionId: "work",
      projectSlug: "web",
    });
    const updated = await host.harness.behavior.callRpc("updateIssueStatus", {
      connectionId: "work",
      projectSlug: "web",
      issueId: "42",
      status: "resolvedInNextRelease",
    });
    assert.deepEqual(updated, {
      updated: true,
      issueId: "42",
      shortId: "WEB-42",
      status: "resolvedInNextRelease",
    });
    assert.deepEqual(JSON.parse(requests.find(({ init }) => init?.method === "PUT").init.body), {
      status: "resolvedInNextRelease",
      statusDetails: { inNextRelease: true },
    });
    const listed = await host.harness.behavior.callRpc("listIssues", {
      connectionId: "work",
      projectSlug: "web",
    });
    assert.equal(listed.issues[0].status, "resolved");
    assert.ok(host.harness.realtimeSignals.some((signal) =>
      signal.channel === "issues-changed" && signal.payload.issueId === "42",
    ));

    const connections = await host.harness.behavior.callRpc("getConnections", null);
    assert.deepEqual(connections.connections[0].issueStatusWriteProjectSlugs, ["web"]);

    const tool = host.harness.inspection.registrations.agentTools.find(
      (registered) => registered.name === "sentry_update_issue_status",
    );
    assert.ok(tool);
    const agentConfiguration = await host.harness.behavior.resolveAgentConfiguration(
      {
        thread: { id: "thread-test", title: null, parentThreadId: null, sourceThreadId: null },
        project: { id: "project-test", kind: "standard", name: "Test", gitRemoteUrl: null },
        environment: {
          id: "environment-test",
          name: null,
          path: null,
          workspaceProvisionType: "unmanaged",
          branchName: null,
        },
        host: { id: "host-test", name: "Test" },
        provider: {
          id: "codex",
          model: "test",
          capabilities: { supportsNativeUserQuestion: false },
        },
        origin: { kind: null, pluginId: null },
      },
    );
    assert.deepEqual(agentConfiguration.tools.map((registered) => registered.name), [
      "sentry_update_issue_status",
    ]);
    assert.deepEqual(agentConfiguration.skills, ["sentry-issues"]);
    const agentResult = await host.harness.behavior.callAgentTool("sentry_update_issue_status", {
      connectionId: "work",
      projectSlug: "web",
      issueId: "42",
      status: "unresolved",
      confirm: true,
    });
    assert.match(agentResult, /Updated Sentry issue WEB-42 to unresolved/u);
  } finally {
    await loaded.cleanup();
  }
});

test("hides and blocks issue status changes without verified write access", async () => {
  const loaded = await loadHost({
    connections: [connection()],
    tokens: { work: "read-token" },
    agentSkillIds: ["sentry-issues"],
    fetchResponse: async (url) => url.pathname === "/api/0/projects/acme/web/"
      ? response({ access: ["project:read", "event:read"] })
      : response([issue("42")]),
  });
  try {
    const connections = await loaded.host.harness.behavior.callRpc("getConnections", null);
    assert.deepEqual(connections.connections[0].issueStatusWriteProjectSlugs, []);
    await assert.rejects(
      loaded.host.harness.behavior.callRpc("updateIssueStatus", {
        connectionId: "work",
        projectSlug: "web",
        issueId: "42",
        status: "resolved",
      }),
      /could not be verified/u,
    );
    const agentConfiguration = await loaded.host.harness.behavior.resolveAgentConfiguration({
      thread: { id: "thread-read", title: null, parentThreadId: null, sourceThreadId: null },
      project: { id: "project-read", kind: "standard", name: "Test", gitRemoteUrl: null },
      environment: {
        id: "environment-read",
        name: null,
        path: null,
        workspaceProvisionType: "unmanaged",
        branchName: null,
      },
      host: { id: "host-read", name: "Test" },
      provider: {
        id: "codex",
        model: "test",
        capabilities: { supportsNativeUserQuestion: false },
      },
      origin: { kind: null, pluginId: null },
    });
    assert.deepEqual(agentConfiguration.tools, []);
  } finally {
    await loaded.cleanup();
  }
});

test("bounds cached issue details per project", async () => {
  const loaded = await loadHost({
    connections: [connection()],
    tokens: { work: "test-token" },
    fetchResponse: async (url) => url.pathname.endsWith("/events/")
      ? response([])
      : response({ ...issue(url.pathname.split("/").at(-2)), project: { slug: "web" } }),
  });
  try {
    for (let index = 0; index < 101; index += 1) {
      await loaded.host.harness.behavior.callRpc("getIssueDetail", {
        connectionId: "work",
        projectSlug: "web",
        issueId: "issue-" + index,
      });
    }
    const db = loaded.host.bb.storage.database();
    const row = db.prepare(
      "SELECT COUNT(*) AS count FROM issue_details WHERE connection_id = 'work' AND project_slug = 'web'",
    ).get();
    assert.equal(row.count, 100);
  } finally {
    await loaded.cleanup();
  }
});

test("serves a bounded issue card with triage state and read-through caching", async () => {
  let detailRequests = 0;
  const loaded = await loadHost({
    connections: [connection()],
    tokens: { work: "test-token" },
    fetchResponse: async (url) => {
      if (url.pathname.endsWith("/events/")) return response([]);
      detailRequests += 1;
      return response({ ...issue("42"), project: { slug: "web" } });
    },
  });
  try {
    const { host } = loaded;
    const first = await host.harness.behavior.callRpc("getIssueCard", {
      connectionId: "work",
      projectSlug: "web",
      issueId: "42",
    });
    assert.equal(first.issue.id, "42");
    assert.equal(first.issue.shortId, "WEB-42");
    assert.equal(first.issue.triage.runCount, 0);
    assert.equal(first.connectionLabel, "work");
    assert.equal(first.orgSlug, "acme");
    assert.equal(first.projectSlug, "web");
    assert.equal(first.fromCache, false);
    assert.equal(first.warning, null);
    assert.equal(Object.hasOwn(first.issue, "logger"), false);
    assert.equal(detailRequests, 1);

    const second = await host.harness.behavior.callRpc("getIssueCard", {
      connectionId: "work",
      projectSlug: "web",
      issueId: "42",
    });
    assert.equal(second.fromCache, true);
    assert.equal(second.issue.triage.lastStatus, null);
    assert.equal(detailRequests, 1);
  } finally {
    await loaded.cleanup();
  }
});

test("paginates project discovery through the RPC boundary", async () => {
  const requests = [];
  const loaded = await loadHost({
    fetchResponse: async (url, init) => {
      requests.push({ url, init });
      if (url.searchParams.get("cursor") === null) {
        return response([{ id: "project-web", slug: "web", name: "Web" }], 200, {
          link: '<https://sentry.example.test/api/0/organizations/acme/projects/?cursor=next>; rel="next"; results="true"; cursor="next"',
        });
      }
      return response([{ id: "project-api", slug: "api", name: "API" }]);
    },
  });
  try {
    const result = await loaded.host.harness.behavior.callRpc("discoverProjects", {
      orgSlug: "acme",
      baseUrl: "https://sentry.example.test",
      authToken: "discovery-token",
    });
    assert.deepEqual(result.projects.map((project) => project.slug), ["web", "api"]);
    assert.equal(result.fallback, false);
    assert.equal(result.warning, null);
    assert.deepEqual(requests.map(({ url }) => url.searchParams.get("cursor")), [null, "next"]);
    assert.equal(requests[0].init.headers.Authorization, "Bearer discovery-token");
    assert.equal(JSON.stringify(result).includes("discovery-token"), false);
  } finally {
    await loaded.cleanup();
  }
});

test("exposes project discovery truncation when a full page has no cursor", async () => {
  let requestCount = 0;
  const loaded = await loadHost({
    fetchResponse: async () => {
      requestCount += 1;
      return response(Array.from({ length: 100 }, (_, index) => ({
        id: "project-" + index,
        slug: "project-" + index,
        name: "Project " + index,
      })));
    },
  });
  try {
    const result = await loaded.host.harness.behavior.callRpc("discoverProjects", {
      orgSlug: "acme",
      baseUrl: "https://sentry.example.test",
      authToken: "discovery-token",
    });
    assert.equal(requestCount, 1);
    assert.equal(result.projects.length, 100);
    assert.equal(result.fallback, false);
    assert.match(result.warning ?? "", /incomplete/iu);
  } finally {
    await loaded.cleanup();
  }
});

test("enforces RPC boundaries before handlers run", async () => {
  const loaded = await loadHost();
  try {
    const { host } = loaded;
    await assert.rejects(
      host.harness.behavior.callRpc("getConnections", { unexpected: true }),
      /rpc input|invalid/u,
    );
    await assert.rejects(
      host.harness.behavior.callRpc("removeConnection", {
        connectionId: "work",
        confirmation: "NO",
      }),
      /rpc input|REMOVE|invalid/u,
    );
    await assert.rejects(
      host.harness.behavior.callRpc("not-a-method", null),
      /no rpc method|unknown.*method/u,
    );
    await assert.rejects(
      host.harness.behavior.callRpc("saveConnection", {
        label: "Work",
        orgSlug: "acme",
        projectSlugs: ["web"],
        baseUrl: "https://sentry.example.test",
      }),
      /Enter a Sentry auth token/u,
    );
    assert.equal(host.harness.inspection.sdk.callsTo("plugins.updateSettings").length, 0);
  } finally {
    await loaded.cleanup();
  }
});

test("disposes the registered sync service and storage handles", async () => {
  const loaded = await loadHost();
  try {
    const service = loaded.host.harness.lifecycle.runService("sync");
    await loaded.host.harness.lifecycle.dispose();
    await service.done;
    assert.equal(service.controller.signal.aborted, true);
    assert.throws(
      () => loaded.host.bb.storage.database(),
      /stale API handle/u,
    );
  } finally {
    await loaded.cleanup();
  }
});

test("keeps partial refresh results while reporting the failed target", async () => {
  const loaded = await loadHost({
    connections: [connection("good", "web"), connection("bad", "api")],
    tokens: { good: "good-token", bad: "bad-token" },
    fetchResponse: async (url) => url.pathname.includes("/projects/acme/api/")
      ? response({}, 500)
      : response([issue("good")]),
  });
  try {
    const result = await loaded.host.harness.behavior.callRpc("refreshAllIssues", null);
    assert.deepEqual(result.issues.map((item) => item.id), ["good"]);
    assert.equal(result.complete, false);
    assert.match(result.warning ?? "", /500|failed|incomplete|No cached/iu);
  } finally {
    await loaded.cleanup();
  }
});

test("serves bounded mention and triage context before removing every artifact", async () => {
  const loaded = await loadHost({
    connections: [connection("work", "web", [{ projectSlug: "web", localProjectId: "local-web" }])],
    tokens: { work: "triage-token" },
    fetchResponse: async (url) => {
      if (url.pathname.endsWith("/events/")) return response([]);
      if (url.pathname.includes("/issues/42/")) {
        return response({
          ...issue("42"),
          project: { id: "9", slug: "web", name: "Web" },
        });
      }
      return response([issue("42")]);
    },
    sdk: {
      projects: {
        get: () => ({ id: "local-web", sources: [{ type: "local_path", path: "/tmp/local-web" }] }),
      },
      threads: {
        spawn: () => ({ id: "thread-1", title: "Triage", status: "idle" }),
        get: () => ({ status: "active", runtime: { displayStatus: "active" } }),
      },
    },
  });
  try {
    const { host } = loaded;
    await host.harness.behavior.callRpc("refreshIssues", {
      connectionId: "work",
      projectSlug: "web",
    });

    const mention = host.harness.inspection.registrations.mentionProviders[0];
    const matches = await mention.search({ query: "WEB", projectId: "local-web", threadId: "thread-1" });
    assert.equal(matches.length, 1);
    const resolved = await mention.resolve(matches[0].id);
    assert.equal(resolved.context.includes("triage-token"), false);
    assert.equal(resolved.context.length <= 9000, true);

    const triage = await host.harness.behavior.callRpc("triageIssue", {
      connectionId: "work",
      projectSlug: "web",
      issueId: "42",
      newRun: true,
    });
    assert.equal(triage.threadId, "thread-1");
    assert.equal(host.harness.inspection.sdk.callsTo("threads.spawn").length, 1);

    const listed = await host.harness.behavior.callRpc("listIssues", {
      connectionId: "work",
      projectSlug: "web",
    });
    assert.equal(listed.issues[0].triage.isRunning, false);
    assert.equal(listed.issues[0].triage.runCount, 1);
    assert.equal(listed.issues[0].triage.lastStatus, "idle");
    assert.equal(typeof listed.issues[0].triage.lastRunAt, "string");

    const triageThreads = await host.harness.behavior.callRpc("getTriageThreads", {
      connectionId: "work",
      projectSlug: "web",
      issueId: "42",
    });
    assert.equal(triageThreads.threads[0].status, "active");
    const signalsAfterStatusRefresh = host.harness.realtimeSignals.length;
    const repeatedTriageThreads = await host.harness.behavior.callRpc("getTriageThreads", {
      connectionId: "work",
      projectSlug: "web",
      issueId: "42",
    });
    assert.equal(repeatedTriageThreads.threads[0].status, "active");
    assert.equal(host.harness.realtimeSignals.length, signalsAfterStatusRefresh);

    await host.harness.behavior.emitThreadEvent("thread.idle", {
      thread: makeThreadResponse({ id: "thread-1", status: "idle", runtime: { displayStatus: "idle" } }),
      lastAssistantText: "Triage complete",
    });
    const storedStatus = host.bb.storage.database().prepare(
      "SELECT status FROM triage_thread_links WHERE thread_id = ?",
    ).get("thread-1");
    assert.equal(storedStatus.status, "idle");

    await host.harness.behavior.callRpc("removeConnection", {
      connectionId: "work",
      confirmation: "REMOVE",
    });
    assert.deepEqual(await host.bb.storage.kv.get("sentry-connections"), []);
    assert.equal(host.harness.inspection.sdk.callsTo("plugins.updateSettings").at(-1)[0].values.connectionTokens, "{}");
    const db = host.bb.storage.database();
    for (const table of ["issue_snapshots", "issue_details", "connection_health", "triage_thread_links"]) {
      assert.equal(db.prepare("SELECT COUNT(*) AS count FROM " + table).get().count, 0);
    }
  } finally {
    await loaded.cleanup();
  }
});

test("auto-links a unique BB repository and lets a manual link override it", async () => {
  const repositoryProject = {
    id: "auto-project",
    name: "Automatically detected",
    sources: [{ type: "local_path", path: process.cwd() }],
  };
  const manualProject = {
    id: "manual-project",
    name: "Manually selected",
    sources: [{ type: "local_path", path: "/tmp/manual-project" }],
  };
  const projects = [repositoryProject, manualProject];
  const loaded = await loadHost({
    connections: [connection("work", "bb-sentry-issues")],
    tokens: { work: "triage-token" },
    fetchResponse: async (url) => url.pathname.endsWith("/events/")
      ? response([])
      : response({
        ...issue("42", "bb-sentry-issues"),
        project: { id: "9", slug: "bb-sentry-issues", name: "Sentry issues" },
      }),
    sdk: {
      projects: {
        list: () => projects,
        get: ({ projectId }) => projects.find((project) => project.id === projectId),
      },
      threads: {
        spawn: () => ({ id: "auto-thread", title: "Triage", status: "idle" }),
      },
    },
  });
  try {
    const localProjects = await loaded.host.harness.behavior.callRpc("getLocalProjects", null);
    assert.deepEqual(localProjects.projects.find((project) => project.id === "auto-project")?.repositories, [
      "MacHatter1/bb-sentry-issues",
    ]);
    await loaded.host.harness.behavior.callRpc("triageIssue", {
      connectionId: "work",
      projectSlug: "bb-sentry-issues",
      issueId: "42",
      newRun: true,
    });
    assert.equal(loaded.host.harness.inspection.sdk.callsTo("threads.spawn")[0][0].projectId, "auto-project");
  } finally {
    await loaded.cleanup();
  }

  const manualLoaded = await loadHost({
    connections: [connection("work", "bb-sentry-issues", [{
      projectSlug: "bb-sentry-issues",
      localProjectId: "manual-project",
    }])],
    tokens: { work: "triage-token" },
    fetchResponse: async (url) => url.pathname.endsWith("/events/")
      ? response([])
      : response({
        ...issue("43", "bb-sentry-issues"),
        project: { id: "9", slug: "bb-sentry-issues", name: "Sentry issues" },
      }),
    sdk: {
      projects: {
        list: () => [repositoryProject],
        get: ({ projectId }) => projects.find((project) => project.id === projectId),
      },
      threads: {
        spawn: () => ({ id: "manual-thread", title: "Triage", status: "idle" }),
      },
    },
  });
  try {
    await manualLoaded.host.harness.behavior.callRpc("triageIssue", {
      connectionId: "work",
      projectSlug: "bb-sentry-issues",
      issueId: "43",
      newRun: true,
    });
    assert.equal(manualLoaded.host.harness.inspection.sdk.callsTo("threads.spawn")[0][0].projectId, "manual-project");
  } finally {
    await manualLoaded.cleanup();
  }
});
