"use strict";

const assert = require("assert");
const util = require("../gui/util.js");
const { createMemApi } = require("../gui/api.js");
const {
  createHarness,
  findButton,
  findTab,
  findNodes,
  treeHasText,
  textOf,
} = require("./harness.js");

const BASE = "http://127.0.0.1:4747";

function responseJson(payload, status) {
  const code = status || 200;
  return {
    ok: code >= 200 && code < 300,
    status: code,
    headers: {},
    text: JSON.stringify(payload),
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createFakeApi(overrides) {
  const opts = overrides || {};
  const db = {
    tags: {
      project: [
        {
          tag: "proj_project_0123456789abcdef",
          displayName: "Demo Project",
          projectPath: "/Users/demo/app",
          projectName: "app",
        },
      ],
      user: [
        {
          tag: "user_user_fedcba9876543210",
          displayName: "Arthur",
          userName: "Arthur",
          userEmail: "arthur@example.com",
        },
      ],
    },
    memories: [
      {
        id: "mem_1",
        type: "memory",
        content: "Never use browser confirm() for destructive actions.",
        memoryType: "rule",
        tags: ["react", "auth"],
        createdAt: "2026-12-19T10:00:00.000Z",
        updatedAt: "2026-12-19T11:00:00.000Z",
        isPinned: true,
        linkedPromptId: "prm_1",
        projectName: "app",
        containerTag: "proj_project_0123456789abcdef",
      },
      {
        id: "prm_1",
        type: "prompt",
        content: "Please never use the browser confirm dialog.",
        createdAt: "2026-12-19T09:59:00.000Z",
        linkedMemoryId: "mem_1",
      },
      {
        id: "mem_2",
        type: "memory",
        content: "Use pnpm instead of npm in this workspace.",
        memoryType: "preference",
        tags: ["tooling"],
        createdAt: "2026-12-18T08:00:00.000Z",
        isPinned: false,
        containerTag: "proj_project_0123456789abcdef",
      },
      {
        id: "prm_2",
        type: "prompt",
        content: "Remember that CI runs Node 24.",
        createdAt: "2026-12-17T08:00:00.000Z",
      },
    ],
    trash: [
      {
        id: "mem_trash_1",
        content: "Old superseded memory",
        deletedAt: 1797700000000,
        mergedInto: "mem_1",
        projectName: "app",
        containerTag: "proj_project_0123456789abcdef",
      },
    ],
    stats: {
      total: 2,
      byScope: { user: 0, project: 2 },
      byType: { rule: 1, preference: 1 },
      generatedAt: "2026-12-20T18:00:00.000Z",
      shards: [
        {
          shardId: 1,
          scope: "project",
          scopeHash: "0123456789abcdef0123456789abcdef",
          shardIndex: 0,
          fileName: "project-0.db",
          fileExists: true,
          isActive: true,
          registeredVectorCount: 3,
          memoryCount: 2,
          oldestCreatedAt: "2026-12-17T08:00:00.000Z",
          newestCreatedAt: "2026-12-19T10:00:00.000Z",
          duplicateTagCount: 1,
        },
      ],
      profile: {
        exists: true,
        version: 3,
        counts: { preferences: 2, patterns: 1, workflows: 1 },
        lastAnalyzedAt: "2026-12-20T12:00:00.000Z",
        totalPromptsAnalyzed: 42,
      },
      daily: [
        {
          date: "2026-12-19",
          captures: 3,
          captureSkipped: 1,
          profileInjections: 2,
          compactionInjections: 1,
          errors: {},
        },
        {
          date: "2026-12-20",
          captures: 1,
          captureSkipped: 0,
          profileInjections: 0,
          compactionInjections: 0,
          errors: { provider: 1 },
        },
      ],
    },
    markdown: {
      enabled: true,
      path: "/Users/demo/vault",
      fileCount: 2,
      lastReconcileAt: 1797700000000,
      watcherActive: true,
      files: [
        { id: "mem_1", relPath: "memories/mem_1.md", title: "Confirm dialog rule", mtimeMs: 1797700000000, source: "api" },
        { id: "notes/intro.md", relPath: "notes/intro.md", title: "Intro", mtimeMs: 1797600000000, source: "vault" },
      ],
    },
    profile: {
      exists: true,
      id: "profile_1",
      userId: "arthur@example.com",
      displayName: "Arthur",
      userName: "Arthur",
      userEmail: "arthur@example.com",
      version: 3,
      createdAt: "2026-12-01T00:00:00.000Z",
      lastAnalyzedAt: "2026-12-20T12:00:00.000Z",
      totalPromptsAnalyzed: 42,
      profileData: {
        preferences: [
          {
            category: "communication",
            description: "Prefers concise answers",
            confidence: 0.9,
            frequency: 5,
            evidence: ["ev1", "ev2"],
            lastSeen: 1797700000000,
          },
          {
            category: "communication",
            description: "Prefers direct feedback",
            confidence: 0.7,
            frequency: 2,
            evidence: ["ev3"],
            lastSeen: 1797700000000,
          },
        ],
        patterns: [
          {
            category: "testing",
            description: "Runs tests before committing",
            confidence: 0.8,
            frequency: 4,
            evidence: "ev4",
            lastSeen: 1797700000000,
          },
        ],
        workflows: [
          {
            description: "Release flow",
            steps: ["Run tests", "Bump version", "Publish"],
            confidence: 0.75,
            frequency: 3,
            evidence: ["ev5"],
            lastSeen: 1797700000000,
          },
        ],
      },
    },
    changelog: [
      {
        id: "cl_1",
        profileId: "profile_1",
        version: 3,
        changeType: "AI cleanup",
        changeSummary: "Merged duplicate preferences",
        createdAt: "2026-12-20T12:00:00.000Z",
      },
    ],
    cleanupResult: {
      old: { preferences: [], patterns: [], workflows: [] },
      new: {
        preferences: [{ category: "communication", description: "Prefers concise, direct answers", confidence: 0.9, frequency: 7 }],
        patterns: [{ category: "testing", description: "Runs tests before committing", confidence: 0.8, frequency: 4 }],
        workflows: [],
      },
      changes: {
        merged: [{ ids: ["pref_0", "pref_1"], result: "Prefers concise, direct answers" }],
        removed: [{ id: "wf_0", reason: "redundant" }],
        kept: ["pref_0", "pat_0"],
      },
    },
    model: {
      configured: true,
      externalConfigured: false,
      providerID: "openrouter",
      modelID: "anthropic/claude-haiku",
      available: true,
      providers: [
        {
          id: "openrouter",
          name: "OpenRouter",
          connected: true,
          models: [
            { id: "anthropic/claude-haiku", name: "Claude Haiku" },
            { id: "openai/gpt-5", name: "GPT-5" },
          ],
        },
        {
          id: "other",
          name: "Other Provider",
          connected: false,
          models: [{ id: "m1", name: "Model 1" }],
        },
      ],
    },
    migrationDetect: { needsMigration: false, configDimensions: 768, configModel: "Xenova/nomic-embed-text-v1", shardMismatches: [] },
    skills: [
      {
        id: "git-release",
        name: "Git Release",
        description: "Cut a release",
        content: "## Steps\n\n- Tag",
        autoinvoke: true,
        enabled: true,
        containerTag: null,
        createdAt: "2026-12-20T00:00:00.000Z",
        updatedAt: "2026-12-20T00:00:00.000Z",
      },
      {
        id: "old-skill",
        name: "Old Skill",
        description: "Disabled",
        content: "old",
        autoinvoke: false,
        enabled: false,
        containerTag: null,
        createdAt: "2026-12-20T00:00:00.000Z",
        updatedAt: "2026-12-20T00:00:00.000Z",
      },
    ],
    cleanupRuns: opts.cleanupRuns || 0,
  };

  const calls = [];
  let idCounter = 1;

  function tagDisplay(tag) {
    const all = [...db.tags.project, ...db.tags.user];
    const info = all.find((t) => t.tag === tag);
    return info ? info.displayName || info.tag : tag;
  }

  function publicMemory(m) {
    const out = Object.assign({}, m);
    delete out.containerTag;
    return out;
  }

  function listResponse(memories, url) {
    const page = Number(url.searchParams.get("page") || 1);
    const pageSize = Number(url.searchParams.get("pageSize") || 20);
    const tags = url.searchParams.getAll("tag").filter(Boolean);
    let items = memories.slice();
    if (tags.length > 0) {
      items = items.filter((item) => {
        if (item.type === "prompt") return false;
        return tags.includes(item.containerTag);
      });
    }
    const total = items.length;
    const start = (page - 1) * pageSize;
    return responseJson({
      success: true,
      data: {
        items: items.slice(start, start + pageSize).map(publicMemory),
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  }

  async function fetchImpl(request) {
    const method = (request.method || "GET").toUpperCase();
    const url = new URL(request.url);
    const path = url.pathname;
    const body = request.json !== undefined ? clone(request.json) : undefined;
    const call = {
      method,
      path,
      query: Object.fromEntries(url.searchParams.entries()),
      tags: url.searchParams.getAll("tag"),
      body,
      headers: request.headers || {},
    };
    calls.push(call);

    const ok = (data) => responseJson({ success: true, data });
    const fail = (error, status) => responseJson({ success: false, error }, status || 200);

    if (method === "GET" && (path === "/" || path === "/index.html")) {
      return {
        ok: true,
        status: 200,
        headers: {},
        text: '<html><script>window.__OPENCODE_MEM_TOKEN__="test-token";</script></html>',
      };
    }
    if (method === "GET" && path === "/api/v2/health") {
      return responseJson({ success: true, status: "ok", authEnabled: false });
    }
    if (method === "GET" && path === "/api/v2/tags") return ok(clone(db.tags));
    if (method === "PUT" && path === "/api/v2/tags") {
      for (const list of [db.tags.project, db.tags.user]) {
        for (const info of list) {
          if (info.tag === body.containerTag) info.displayName = body.displayName;
        }
      }
      return ok({ tag: body.containerTag, displayName: body.displayName });
    }
    if (method === "GET" && path === "/api/v2/memories") return listResponse(db.memories, url);
    if (method === "GET" && path === "/api/v2/search") {
      const copy = db.memories.slice();
      return listResponse(copy, url);
    }
    if (method === "GET" && path === "/api/v2/memories/trash") return ok(clone(db.trash));
    if (method === "POST" && path === "/api/v2/memories/bulk-delete") {
      db.memories = db.memories.filter((m) => !body.ids.includes(m.id));
      return ok({ deleted: body.ids.length });
    }
    if (method === "POST" && path === "/api/v2/prompts/bulk-delete") {
      db.memories = db.memories.filter((m) => !body.ids.includes(m.id));
      return ok({ deleted: body.ids.length });
    }
    if (method === "POST" && path === "/api/v2/memories") {
      const id = "mem_new_" + idCounter++;
      db.memories.unshift({
        id,
        type: "memory",
        content: body.content,
        memoryType: body.type,
        tags: body.tags || [],
        createdAt: "2026-12-20T18:00:00.000Z",
        isPinned: false,
        containerTag: body.containerTag,
      });
      return ok({ id });
    }

    let m = path.match(/^\/api\/v2\/memories\/([^/]+)\/restore$/);
    if (method === "POST" && m) {
      const id = decodeURIComponent(m[1]);
      db.trash = db.trash.filter((item) => item.id !== id);
      return ok({ restored: true });
    }
    m = path.match(/^\/api\/v2\/memories\/([^/]+)\/(pin|unpin)$/);
    if (method === "POST" && m) {
      const id = decodeURIComponent(m[1]);
      const target = db.memories.find((item) => item.id === id);
      if (target) target.isPinned = m[2] === "pin";
      return ok(undefined);
    }
    m = path.match(/^\/api\/v2\/memories\/([^/]+)$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      if (method === "GET") {
        const target = db.memories.find((item) => item.id === id);
        if (!target) return fail("Memory not found");
        return ok({
          id: target.id,
          content: target.content,
          type: target.memoryType || target.type,
          tags: target.tags || [],
          createdAt: target.createdAt,
          updatedAt: target.updatedAt,
          isPinned: !!target.isPinned,
        });
      }
      if (method === "PUT") {
        const target = db.memories.find((item) => item.id === id);
        if (!target) return fail("Memory not found");
        if (body.content !== undefined) target.content = body.content;
        if (body.tags !== undefined) target.tags = body.tags;
        if (body.type !== undefined) target.memoryType = body.type;
        return ok(undefined);
      }
      if (method === "DELETE") {
        const index = db.memories.findIndex((item) => item.id === id);
        if (index >= 0) {
          const [removed] = db.memories.splice(index, 1);
          db.trash.unshift({
            id: removed.id,
            content: removed.content,
            deletedAt: Date.now(),
            projectName: removed.projectName,
            containerTag: removed.containerTag,
          });
          if (url.searchParams.get("cascade") === "true" && removed.linkedPromptId) {
            db.memories = db.memories.filter((item) => item.id !== removed.linkedPromptId);
          }
        }
        return ok({ deletedPrompt: false });
      }
    }
    m = path.match(/^\/api\/v2\/prompts\/([^/]+)$/);
    if (method === "DELETE" && m) {
      const id = decodeURIComponent(m[1]);
      const target = db.memories.find((item) => item.id === id);
      if (target) {
        db.memories = db.memories.filter((item) => item.id !== id);
        if (url.searchParams.get("cascade") === "true" && target.linkedMemoryId) {
          db.memories = db.memories.filter((item) => item.id !== target.linkedMemoryId);
        }
      }
      return ok({ deletedMemory: false });
    }

    if (method === "POST" && path === "/api/v2/cleanup") return ok({ removed: 1 });
    if (method === "POST" && path === "/api/v2/deduplicate") return ok({ merged: 1 });
    if (method === "POST" && path === "/api/v2/dreaming/run") {
      if (opts.dreamingResult) return opts.dreamingResult;
      return ok({ groupsConsidered: 2, groupsMerged: 1, groupsFailed: 0, groupsSkipped: 1 });
    }
    if (method === "GET" && path === "/api/v2/migration/detect") return ok(clone(db.migrationDetect));
    if (method === "POST" && path === "/api/v2/migration/run") {
      return ok({ success: true, strategy: body.strategy, deletedShards: 1, reEmbeddedMemories: 2, duration: 5 });
    }
    if (method === "GET" && path === "/api/v2/stats") return ok(clone(db.stats));
    if (method === "GET" && path === "/api/v2/markdown/status") return ok(clone(db.markdown));
    if (method === "POST" && path === "/api/v2/markdown/reindex") {
      return ok({ scanned: 2, upserted: 1, unchanged: 1, deleted: 0, errors: [], finishedAt: Date.now() });
    }
    if (method === "GET" && path === "/api/v2/user-profile") return ok(clone(db.profile));
    if (method === "POST" && path === "/api/v2/user-profile/refresh") {
      return ok({ message: "Profile confidence decay applied", profileExists: true, decayApplied: true, unanalyzedPrompts: 0 });
    }
    if (method === "GET" && path === "/api/v2/user-profile/changelog") return ok(clone(db.changelog));
    if (method === "PATCH" && path === "/api/v2/user-profile/item") {
      const items = db.profile.profileData[body.type];
      if (body.action === "delete") items.splice(body.index, 1);
      else {
        const item = items[body.index];
        if (body.description !== undefined) item.description = body.description;
        if (body.category !== undefined && body.type !== "workflows") item.category = body.category;
        if (body.steps !== undefined && body.type === "workflows") item.steps = body.steps;
      }
      return ok({ message: body.action + " successful", version: 4 });
    }
    if (method === "POST" && path === "/api/v2/user-profile/ai-cleanup") {
      return ok(clone(db.cleanupResult));
    }
    if (method === "POST" && path === "/api/v2/user-profile/ai-cleanup/apply") {
      return ok({ message: "Cleanup applied successfully", version: 4 });
    }
    if (method === "GET" && path === "/api/v2/config/model-provider") return ok(clone(db.model));
    if (method === "PUT" && path === "/api/v2/config/model-provider") {
      db.model.providerID = body.providerID;
      db.model.modelID = body.modelID;
      db.model.configured = body.modelID !== "inherit";
      return ok({ writtenTo: "/tmp/opencode-mem.jsonc", providerID: body.providerID, modelID: body.modelID, requiresReload: false });
    }
    if (method === "GET" && path === "/api/v2/skills") return ok({ items: clone(db.skills) });
    if (method === "POST" && path === "/api/v2/skills") {
      const skill = Object.assign(
        {
          autoinvoke: true,
          enabled: true,
          containerTag: null,
          createdAt: "2026-12-20T00:00:00.000Z",
          updatedAt: "2026-12-20T00:00:00.000Z",
        },
        body
      );
      db.skills.push(skill);
      return ok(skill);
    }
    m = path.match(/^\/api\/v2\/skills\/([^/]+)$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const index = db.skills.findIndex((skill) => skill.id === id);
      if (method === "PUT") {
        if (index >= 0) db.skills[index] = Object.assign({}, db.skills[index], body);
        return ok(db.skills[index]);
      }
      if (method === "DELETE") {
        if (index >= 0) db.skills.splice(index, 1);
        return ok({ deleted: true });
      }
    }
    if (method === "GET" && path === "/api/v2/migration/status") return ok({});
    return fail("Not Found: " + method + " " + path, 404);
  }

  return { fetchImpl, calls, db };
}

const EDITOR = {
  search: 0,
  addContent: 1,
  addTags: 2,
  editContent: 3,
  editTags: 4,
  markdownSearch: 5,
  skillSearch: 6,
  skillName: 7,
  skillDescription: 8,
  skillContent: 9,
  profileCategory: 10,
  profileDescription: 11,
  profileSteps: 12,
};

async function press(h, getTree, text) {
  const tree = getTree();
  const button = findButton(tree, text);
  await button.props.onPress();
  await h.flush();
}

async function runUiTests() {
  const fake = createFakeApi();
  const h = createHarness(fake.fetchImpl, {
    onTaskError: (error) => {
      throw error;
    },
  });
  await h.flush();

  // --- initial memories view ---
  let tree = h.renderPanel();
  assert.ok(treeHasText(tree, "Never use browser confirm()"), "pair memory should render");
  assert.ok(treeHasText(tree, "Please never use the browser confirm dialog."), "pair prompt should render");
  assert.ok(treeHasText(tree, "Use pnpm instead of npm"), "standalone memory should render");
  assert.ok(treeHasText(tree, "Remember that CI runs Node 24"), "standalone prompt should render");
  assert.ok(fake.calls.some((c) => c.path === "/" && c.headers["x-opencode-mem-token"] === undefined), "token fetch is made without token header");
  assert.ok(fake.calls.some((c) => c.path === "/api/v2/memories" && c.headers["x-opencode-mem-token"] === "test-token"), "API calls use token");

  // --- search ---
  const searchField = findNodes(tree, (n) => n.type === "field" && n.props.placeholder === "Search memories…")[0];
  assert.ok(searchField, "search field exists");
  await searchField.props.onSubmit({ text: "auth" });
  await h.flush();
  const searchCall = fake.calls.find((c) => c.path === "/api/v2/search");
  assert.ok(searchCall && searchCall.query.q === "auth", "search request sent");
  tree = h.renderPanel();
  assert.ok(findButton(tree, "Clear"), "clear search button appears");
  await press(h, () => h.renderPanel(), "Clear");
  assert.ok(fake.calls.filter((c) => c.path === "/api/v2/memories").length >= 2, "clear search reloads memories");

  // --- tag filter and rename tag ---
  tree = h.renderPanel();
  const tagChip = findNodes(tree, (n) => n.props && n.props.label === "Filter Demo Project")[0];
  assert.ok(tagChip, "tag filter chip exists");
  await tagChip.props.onPress();
  await h.flush();
  tree = h.renderPanel();
  const tagCall = fake.calls.filter((c) => c.path === "/api/v2/memories").slice(-1)[0];
  assert.deepStrictEqual(tagCall.tags, ["proj_project_0123456789abcdef"]);
  assert.ok(treeHasText(tree, "Never use browser confirm()"), "tag-filtered memories still render");
  await press(h, () => h.renderPanel(), "Rename tag");
  const tagPut = fake.calls.find((c) => c.method === "PUT" && c.path === "/api/v2/tags");
  assert.ok(tagPut, "tag rename PUT sent");
  assert.strictEqual(tagPut.body.displayName, "New Label");

  // clear filter so we see all items again
  tree = h.renderPanel();
  const allChip = findNodes(tree, (n) => n.props && n.props.label === "All Tags" || (n.props && n.props.onPress && textOf(n) === "All Tags"))[0];
  if (allChip && allChip.props && allChip.props.onPress) {
    await allChip.props.onPress();
    await h.flush();
  }

  // --- pin/unpin ---
  tree = h.renderPanel();
  await press(h, () => h.renderPanel(), "Unpin");
  assert.ok(fake.calls.some((c) => c.path === "/api/v2/memories/mem_1/unpin"), "unpin request sent");

  // --- edit memory ---
  tree = h.renderPanel();
  await press(h, () => h.renderPanel(), "Edit");
  let dialogTree = h.renderDialog("edit-memory");
  assert.ok(dialogTree, "edit dialog renders");
  h.editors[EDITOR.editContent].SetText("Updated memory content");
  h.editors[EDITOR.editTags].SetText("alpha, beta");
  await press(h, () => h.renderDialog("edit-memory"), "Save Changes");
  const memoryPut = fake.calls.find((c) => c.method === "PUT" && c.path === "/api/v2/memories/mem_1");
  assert.ok(memoryPut, "memory PUT sent");
  assert.strictEqual(memoryPut.body.content, "Updated memory content");
  assert.deepStrictEqual(memoryPut.body.tags, ["alpha", "beta"]);

  // --- add memory ---
  tree = h.renderPanel();
  await press(h, () => h.renderPanel(), "Add Memory");
  let addTree = h.renderDialog("add-memory");
  const tagSelect = findNodes(addTree, (n) => n.type === "select")[0];
  tagSelect.props.onChange({ value: "user_user_fedcba9876543210" });
  h.editors[EDITOR.addContent].SetText("A brand new memory");
  h.editors[EDITOR.addTags].SetText("one, two");
  await press(h, () => h.renderDialog("add-memory"), "Add Memory");
  const addCall = fake.calls.find((c) => c.method === "POST" && c.path === "/api/v2/memories");
  assert.ok(addCall, "memory POST sent");
  assert.strictEqual(addCall.body.content, "A brand new memory");
  assert.strictEqual(addCall.body.containerTag, "user_user_fedcba9876543210");
  assert.deepStrictEqual(addCall.body.tags, ["one", "two"]);

  // --- trash + restore ---
  tree = h.renderPanel();
  await press(h, () => h.renderPanel(), "Trash");
  let trashTree = h.renderDialog("trash");
  assert.ok(treeHasText(trashTree, "Old superseded memory"), "trash item renders");
  await press(h, () => h.renderDialog("trash"), "Restore");
  assert.ok(fake.calls.some((c) => c.path === "/api/v2/memories/mem_trash_1/restore"), "restore request sent");

  // --- cleanup / deduplicate / dream ---
  tree = h.renderPanel();
  await press(h, () => h.renderPanel(), "Cleanup");
  assert.ok(fake.calls.some((c) => c.method === "POST" && c.path === "/api/v2/cleanup"), "cleanup POST sent");
  tree = h.renderPanel();
  await press(h, () => h.renderPanel(), "Deduplicate");
  assert.ok(fake.calls.some((c) => c.method === "POST" && c.path === "/api/v2/deduplicate"), "dedup POST sent");
  tree = h.renderPanel();
  await press(h, () => h.renderPanel(), "Dream");
  assert.ok(fake.calls.some((c) => c.method === "POST" && c.path === "/api/v2/dreaming/run"), "dreaming POST sent");

  // --- delete pair ---
  tree = h.renderPanel();
  await press(h, () => h.renderPanel(), "Delete Pair");
  assert.ok(fake.calls.some((c) => c.method === "DELETE" && c.path === "/api/v2/memories/mem_1" && c.query.cascade === "true"), "cascade delete sent");

  // --- bulk delete ---
  tree = h.renderPanel();
  const checkboxes = findNodes(tree, (n) => n.type === "checkbox" && n.props.label === "Select memory");
  assert.ok(checkboxes.length > 0, "memory checkboxes exist");
  checkboxes[0].props.onChange({ checked: true });
  tree = h.renderPanel();
  await press(h, () => h.renderPanel(), "Delete Selected");
  assert.ok(fake.calls.some((c) => c.method === "POST" && c.path === "/api/v2/memories/bulk-delete"), "bulk memory delete sent");

  // --- profile view ---
  tree = h.renderPanel();
  findTab(tree, "Profile").props.onPress();
  await h.flush();
  tree = h.renderPanel();
  assert.ok(treeHasText(tree, "Prefers concise answers"), "profile preference renders");
  assert.ok(treeHasText(tree, "Run tests"), "workflow editable or pattern renders");

  // edit profile item
  const editProfileButtons = findNodes(tree, (n) => n.type === "button" && n.props.text === "Edit");
  assert.ok(editProfileButtons.length > 0, "profile edit button exists");
  await editProfileButtons[0].props.onPress();
  await h.flush();
  let editProfileTree = h.renderDialog("profile-edit");
  assert.ok(editProfileTree);
  h.editors[EDITOR.profileDescription].SetText("Prefers very concise answers");
  await press(h, () => h.renderDialog("profile-edit"), "Save Changes");
  const patchCall = fake.calls.find((c) => c.method === "PATCH" && c.path === "/api/v2/user-profile/item");
  assert.ok(patchCall, "profile item PATCH sent");
  assert.strictEqual(patchCall.body.description, "Prefers very concise answers");

  // refresh + history
  tree = h.renderPanel();
  await press(h, () => h.renderPanel(), "Refresh");
  assert.ok(fake.calls.some((c) => c.method === "POST" && c.path === "/api/v2/user-profile/refresh"), "profile refresh POST sent");
  tree = h.renderPanel();
  await press(h, () => h.renderPanel(), "History");
  const historyTree = h.renderDialog("changelog");
  assert.ok(treeHasText(historyTree, "Merged duplicate preferences"), "changelog entry renders");

  // AI cleanup flow
  tree = h.renderPanel();
  await press(h, () => h.renderPanel(), "AI Cleanup");
  let cleanupTree = h.renderDialog("ai-cleanup");
  assert.ok(treeHasText(cleanupTree, "Prefers very concise answers"), "cleanup select list renders");
  await press(h, () => h.renderDialog("ai-cleanup"), "Low Freq (≤3)");
  cleanupTree = h.renderDialog("ai-cleanup");
  await press(h, () => h.renderDialog("ai-cleanup"), "Analyze Selected");
  const cleanupCall = fake.calls.find((c) => c.method === "POST" && c.path === "/api/v2/user-profile/ai-cleanup");
  assert.ok(cleanupCall, "AI cleanup POST sent");
  assert.ok(Array.isArray(cleanupCall.body.includeIds) && cleanupCall.body.includeIds.includes("pref_1"), "low-frequency selection includes pref_1");
  let diffTree = h.renderDialog("ai-cleanup");
  assert.ok(treeHasText(diffTree, "Prefers concise, direct answers"), "cleanup diff renders merged result");
  await press(h, () => h.renderDialog("ai-cleanup"), "Apply Changes");
  const applyCall = fake.calls.find((c) => c.method === "POST" && c.path === "/api/v2/user-profile/ai-cleanup/apply");
  assert.ok(applyCall, "AI cleanup apply POST sent");
  assert.deepStrictEqual(applyCall.body.acceptedMerged, [["pref_0", "pref_1"]]);
  assert.deepStrictEqual(applyCall.body.acceptedRemoved, ["wf_0"]);

  // --- skills view ---
  tree = h.renderPanel();
  findTab(tree, "Skills").props.onPress();
  await h.flush();
  tree = h.renderPanel();
  assert.ok(treeHasText(tree, "Git Release"), "skill renders");
  const skillSearch = findNodes(tree, (n) => n.type === "field" && n.props.placeholder === "Search skills…")[0];
  h.editors[EDITOR.skillSearch].SetText("release");
  tree = h.renderPanel();
  assert.ok(treeHasText(tree, "Git Release"));
  assert.ok(!treeHasText(tree, "Old Skill"), "skill search filters out Old Skill");
  // add skill
  await press(h, () => h.renderPanel(), "Add Skill");
  h.editors[EDITOR.skillName].SetText("Deploy Check");
  h.editors[EDITOR.skillDescription].SetText("Verify deploy");
  h.editors[EDITOR.skillContent].SetText("## Steps\n\n- Check");
  await press(h, () => h.renderDialog("skill"), "Save");
  const skillCreate = fake.calls.find((c) => c.method === "POST" && c.path === "/api/v2/skills");
  assert.ok(skillCreate, "skill create POST sent");
  assert.strictEqual(skillCreate.body.id, "deploy-check");
  // preview
  tree = h.renderPanel();
  await press(h, () => h.renderPanel(), "Preview");
  const previewTree = h.renderDialog("skill-preview");
  assert.ok(previewTree);
  // delete skill
  h.editors[EDITOR.skillSearch].SetText("");
  tree = h.renderPanel();
  await press(h, () => h.renderPanel(), "Delete");
  assert.ok(fake.calls.some((c) => c.method === "DELETE" && c.path.startsWith("/api/v2/skills/")), "skill delete sent");

  // --- markdown view ---
  tree = h.renderPanel();
  findTab(tree, "Markdown").props.onPress();
  await h.flush();
  tree = h.renderPanel();
  assert.ok(treeHasText(tree, "/Users/demo/vault"), "vault path renders");
  assert.ok(treeHasText(tree, "Confirm dialog rule"), "vault file renders");
  await press(h, () => h.renderPanel(), "Reindex");
  assert.ok(fake.calls.some((c) => c.method === "POST" && c.path === "/api/v2/markdown/reindex"), "reindex POST sent");
  tree = h.renderPanel();
  const vaultRow = findNodes(tree, (n) => n.props && typeof n.props.onPress === "function" && textOf(n).includes("Confirm dialog rule"))[0];
  assert.ok(vaultRow, "vault row pressable");
  await vaultRow.props.onPress();
  await h.flush();
  assert.ok(h.state.dialogLog.some((entry) => entry[0] === "open" && entry[1] === "edit-memory"), "vault file opens edit dialog");

  // --- stats view ---
  tree = h.renderPanel();
  findTab(tree, "Stats").props.onPress();
  await h.flush();
  tree = h.renderPanel();
  assert.ok(treeHasText(tree, "Counts differ"), "shard count mismatch badge renders");
  const dailyTable = findNodes(tree, (n) => n.type === "table")[0];
  assert.ok(dailyTable, "daily activity table renders");
  assert.ok(dailyTable.props.rows.some((row) => row.errors === "provider: 1"), "daily error summary renders");
  assert.ok(treeHasText(tree, "/Users/demo/vault") === false);

  // --- model view ---
  tree = h.renderPanel();
  findTab(tree, "Model").props.onPress();
  await h.flush();
  tree = h.renderPanel();
  assert.ok(treeHasText(tree, "opencodeProvider and opencodeModel"), "model note renders");
  const selects = findNodes(tree, (n) => n.type === "select");
  assert.strictEqual(selects.length, 1, "provider select renders");
  selects[0].props.onChange({ value: "openrouter" });
  tree = h.renderPanel();
  h.state.selectAnswer = "openai/gpt-5";
  await press(h, () => h.renderPanel(), "Choose model…");
  tree = h.renderPanel();
  assert.ok(treeHasText(tree, "Selected: GPT-5"), "picked model is shown");
  assert.ok(
    h.state.dialogLog.some(
      (entry) => entry[0] === "select" && entry[1].placeholder === "Search models…"
    ),
    "model picker uses searchable select dialog"
  );
  await press(h, () => h.renderPanel(), "Save");
  const modelPut = fake.calls.find((c) => c.method === "PUT" && c.path === "/api/v2/config/model-provider");
  assert.ok(modelPut, "model provider PUT sent");
  assert.strictEqual(modelPut.body.modelID, "openai/gpt-5");

}

async function runMigrationTest() {
  const fake = createFakeApi();
  fake.db.migrationDetect = {
    needsMigration: true,
    configDimensions: 768,
    configModel: "Xenova/nomic-embed-text-v1",
    shardMismatches: [
      {
        shardId: 2,
        dbPath: "/tmp/shard-2.db",
        storedDimensions: 384,
        storedModel: "Xenova/all-MiniLM-L6-v2",
        storedFingerprint: "fp",
        reason: "dimensions",
        vectorCount: 10,
      },
    ],
  };
  fake.db.model.configured = false;
  fake.db.model.modelID = "inherit";
  const h = createHarness(fake.fetchImpl, {
    onTaskError: (error) => {
      throw error;
    },
  });
  await h.flush();
  assert.ok(h.state.dialogLog.some((entry) => entry[0] === "open" && entry[1] === "migration"), "migration dialog opens automatically");
  let tree = h.renderDialog("migration");
  assert.ok(treeHasText(tree, "Model dimension mismatch detected!"), "migration title renders");
  assert.ok(treeHasText(tree, "Xenova/all-MiniLM-L6-v2"), "mismatch shard details render");
  assert.ok(treeHasText(tree, "Background LLM tasks need an explicit model"), "model requirement renders");
  const selects = findNodes(tree, (n) => n.type === "select");
  assert.strictEqual(selects.length, 1, "migration provider select renders");
  selects[0].props.onChange({ value: "openrouter" });
  tree = h.renderDialog("migration");
  h.state.selectAnswer = "anthropic/claude-haiku";
  await press(h, () => h.renderDialog("migration"), "Choose model…");
  assert.ok(
    h.state.dialogLog.some(
      (entry) => entry[0] === "select" && entry[1].placeholder === "Search models…"
    ),
    "migration model picker uses searchable select dialog"
  );
  tree = h.renderDialog("migration");
  await press(h, () => h.renderDialog("migration"), "Save model");
  tree = h.renderDialog("migration");
  const checkbox = findNodes(tree, (n) => n.type === "checkbox")[0];
  checkbox.props.onChange({ checked: true });
  tree = h.renderDialog("migration");
  await press(h, () => h.renderDialog("migration"), "Re-embed (Preserve Data)");
  const migrationCall = fake.calls.find((c) => c.method === "POST" && c.path === "/api/v2/migration/run");
  assert.ok(migrationCall, "migration POST sent");
  assert.strictEqual(migrationCall.body.strategy, "re-embed");
}

async function runUnitTests() {
  assert.strictEqual(util.normalizeBaseUrl("127.0.0.1:4747/"), "http://127.0.0.1:4747");
  assert.strictEqual(util.parseTokenFromHtml('window.__OPENCODE_MEM_TOKEN__="abc123";'), "abc123");
  assert.strictEqual(util.parseTokenFromHtml("nope"), "");
  assert.strictEqual(util.makeSkillId("Git Release!", []), "git-release");
  assert.strictEqual(util.makeSkillId("Git Release", ["git-release"]), "git-release-2");
  assert.strictEqual(util.makeSkillId("!!!", []), "skill");
  assert.deepStrictEqual(util.splitTags(" a, b ,, c "), ["a", "b", "c"]);
  assert.strictEqual(util.fmtDate("2026-12-20T18:00:00.000Z").length, 10);

  const grouped = util.buildMemoryGroups([
    { id: "m1", type: "memory", linkedPromptId: "p1", content: "m" },
    { id: "p1", type: "prompt", linkedMemoryId: "m1", content: "p" },
    { id: "m2", type: "memory", content: "m2" },
  ]);
  assert.strictEqual(grouped.length, 2);
  assert.strictEqual(grouped[0].kind, "pair");
  assert.strictEqual(grouped[1].kind, "memory");

  const indexed = util.profileIndexedItems({
    preferences: [{ category: "c", description: "a", frequency: 1 }, { category: "c", description: "b", frequency: 9 }],
    patterns: [{ category: "p", description: "c", frequency: 2 }],
    workflows: [],
  });
  assert.deepStrictEqual(Array.from(util.lowFrequencyProfileIds(indexed)).sort(), ["pat_0", "pref_0"]);
  assert.deepStrictEqual(Array.from(util.sameCategoryProfileIds(indexed)).sort(), ["pref_0", "pref_1"]);

  // API token retry on 401
  let htmlCalls = 0;
  let apiCalls = 0;
  const fakeFetch = async (req) => {
    if (req.method === "GET" && req.url === BASE + "/") {
      htmlCalls++;
      const token = htmlCalls === 1 ? "stale-token" : "fresh-token";
      return {
        ok: true,
        status: 200,
        headers: {},
        text: 'window.__OPENCODE_MEM_TOKEN__="' + token + '";',
      };
    }
    apiCalls++;
    const token = req.headers["x-opencode-mem-token"];
    if (token !== "fresh-token") return responseJson({ success: false, error: "Unauthorized" }, 401);
    return responseJson({ success: true, data: { project: [], user: [] } });
  };
  const api = createMemApi({ fetch: fakeFetch });
  const result = await api.getTags();
  assert.ok(result.ok, "API retries token after 401");
  assert.strictEqual(htmlCalls, 2, "index fetched twice (initial + retry)");
  assert.strictEqual(apiCalls, 2, "API called twice");

  // API error envelope
  const apiError = createMemApi({
    fetch: async () => responseJson({ success: false, error: "Boom" }),
  });
  const errRes = await apiError.getStats();
  assert.strictEqual(errRes.ok, false);
  assert.strictEqual(errRes.error, "Boom");

  // connection failure message
  const apiOffline = createMemApi({
    fetch: async () => ({ ok: false, status: 0, text: "", error: "connect ECONNREFUSED" }),
  });
  const offRes = await apiOffline.getTags();
  assert.strictEqual(offRes.ok, false);
  assert.ok(String(offRes.error).length > 0);
}

(async () => {
  await runUnitTests();
  await runUiTests();
  await runMigrationTest();
  console.log("All tests passed");
})().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
