"use strict";

const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");
const { createMemApi } = require("./api.js");
const util = require("./util.js");
const { renderPanel, allTags, tagLabel } = require("./views.js");
const { renderDialog } = require("./dialogs.js");

module.exports = plugin.defineWindow((ctx) => {
  const Http = ctx.GetService("Http");
  const Layout = ctx.GetService("Layout");
  const Dialog = ctx.GetService("Dialog");
  const Toast = ctx.GetService("Toast");
  const Links = ctx.GetService("Links");
  const changed = ctx.CreateSignal();

  const options = ctx.options || {};
  let baseUrl = "http://127.0.0.1:4747";
  if (typeof options.baseUrl === "string" && options.baseUrl.trim()) {
    baseUrl = util.normalizeBaseUrl(options.baseUrl);
  } else if (options.port !== undefined) {
    const host = typeof options.host === "string" && options.host.trim() ? options.host.trim() : "127.0.0.1";
    baseUrl = util.normalizeBaseUrl("http://" + host + ":" + String(options.port));
  }
  const tokenOption = typeof options.token === "string" ? options.token : "";

  const api = createMemApi({
    baseUrl,
    token: tokenOption,
    fetch: (req) => Http.FetchAsync(req),
  });

  let disposed = false;
  ctx.Disposing.Connect(() => {
    disposed = true;
  });

  function commit() {
    if (!disposed) changed.Fire();
  }

  const state = {
    view: "memories",
    initialLoadStarted: false,
    refreshingAll: false,
    connected: null,
    connectionError: "",
    tags: { project: [], user: [] },
    tagsLoaded: false,
    memories: { items: [], total: 0, page: 1, pageSize: 20, totalPages: 0 },
    memoriesLoading: false,
    memoriesError: "",
    searchQuery: "",
    searchInput: "",
    isSearching: false,
    selectedTags: [],
    selectedIds: new Set(),
    statsTotal: 0,
    busy: { cleanup: false, dedup: false, dreaming: false },
    addMemory: { open: false, tag: "", type: "", saving: false },
    editMemory: { open: false, id: "", type: "", saving: false },
    trash: { open: false, loading: false, items: [], error: "" },
    profile: { loading: false, loaded: false, error: "", data: null },
    profileSections: { preferences: true, patterns: true, workflows: true },
    profilePages: { preferences: 1, patterns: 1, workflows: 1 },
    profileEdit: { open: false, type: "preferences", index: -1, saving: false },
    changelog: { open: false, loading: false, items: [], error: "", profileId: "", attempt: 0 },
    cleanup: {
      open: false,
      stage: "select",
      selected: new Set(),
      result: null,
      mergedChecked: new Set(),
      removedChecked: new Set(),
      applying: false,
      error: "",
      attempt: 0,
    },
    skills: { loading: false, loaded: false, items: [], error: "" },
    skillSearch: "",
    skillDialog: { open: false, mode: "create", id: "", autoinvoke: true, enabled: true, saving: false },
    skillPreview: { open: false, skill: null },
    markdown: {
      loading: false,
      loaded: false,
      error: "",
      reindexing: false,
      status: {
        enabled: false,
        path: null,
        fileCount: 0,
        lastReconcileAt: null,
        watcherActive: false,
        files: [],
      },
    },
    markdownSearch: "",
    stats: { loading: false, loaded: false, data: null, error: "" },
    model: { loading: false, loaded: false, data: null, error: "", providerID: "", modelID: "", saving: false },
    migration: {
      needed: false,
      open: false,
      userClosed: false,
      data: null,
      message: "",
      confirmed: false,
      running: false,
      strategy: "",
      error: "",
      modelData: null,
      modelLoading: false,
      modelSaving: false,
      providerID: "",
      modelID: "",
    },
  };

  const editors = {
    search: ctx.CreateEditor(""),
    addContent: ctx.CreateEditor(""),
    addTags: ctx.CreateEditor(""),
    editContent: ctx.CreateEditor(""),
    editTags: ctx.CreateEditor(""),
    markdownSearch: ctx.CreateEditor(""),
    skillSearch: ctx.CreateEditor(""),
    skillName: ctx.CreateEditor(""),
    skillDescription: ctx.CreateEditor(""),
    skillContent: ctx.CreateEditor(""),
    profileCategory: ctx.CreateEditor(""),
    profileDescription: ctx.CreateEditor(""),
    profileSteps: ctx.CreateEditor(""),
  };

  editors.search.Changed.Connect((text) => {
    if (state.searchInput !== text) {
      state.searchInput = text;
      commit();
    }
  });
  editors.markdownSearch.Changed.Connect((text) => {
    if (state.markdownSearch !== text) {
      state.markdownSearch = text;
      commit();
    }
  });
  editors.skillSearch.Changed.Connect((text) => {
    if (state.skillSearch !== text) {
      state.skillSearch = text;
      commit();
    }
  });

  function noteConnection(res) {
    if (res && res.ok) {
      state.connected = true;
      if (state.connectionError) state.connectionError = "";
      return true;
    }
    if (res && (res.status === 0 || res.status === 401)) {
      state.connected = false;
      state.connectionError = res.error || "Could not connect to opencode-mem";
    }
    return false;
  }

  function errorText(res, fallback) {
    return (res && res.error) || fallback || "Request failed";
  }

  function closeDialog() {
    Dialog.Close();
    resetDialogFlags();
    commit();
  }

  function resetDialogFlags() {
    state.addMemory.open = false;
    state.editMemory.open = false;
    state.trash.open = false;
    state.changelog.open = false;
    state.skillDialog.open = false;
    state.skillPreview.open = false;
    state.profileEdit.open = false;
    state.cleanup.open = false;
    state.migration.open = false;
  }

  function dialogDismissed(id) {
    if (id === "add-memory") state.addMemory.open = false;
    else if (id === "edit-memory") state.editMemory.open = false;
    else if (id === "trash") state.trash.open = false;
    else if (id === "changelog") state.changelog.open = false;
    else if (id === "skill") state.skillDialog.open = false;
    else if (id === "skill-preview") state.skillPreview.open = false;
    else if (id === "profile-edit") state.profileEdit.open = false;
    else if (id === "ai-cleanup") state.cleanup.open = false;
    else if (id === "migration") {
      state.migration.open = false;
      state.migration.userClosed = true;
    }
    commit();
  }

  // ---------------------------------------------------------------------------
  // Loaders
  // ---------------------------------------------------------------------------

  async function loadTags() {
    const res = await api.getTags();
    if (noteConnection(res) && res.ok) {
      const data = res.data || {};
      state.tags = { project: util.asArray(data.project), user: util.asArray(data.user) };
      state.tagsLoaded = true;
    }
    commit();
    return res;
  }

  async function loadMemories(params) {
    const p = params || {};
    const page = Math.max(1, Number(p.page) || state.memories.page || 1);
    const keepSelection = !!p.keepSelection;
    state.memoriesLoading = true;
    state.memoriesError = "";
    commit();

    const tags = util.asArray(state.selectedTags);
    let res;
    if (state.isSearching && state.searchQuery) {
      res = await api.searchMemories({ query: state.searchQuery, page, pageSize: 20, tags });
    } else {
      res = await api.listMemories({ page, pageSize: 20, tags });
    }

    state.memoriesLoading = false;
    if (res.ok) {
      noteConnection(res);
      const data = res.data || {};
      state.memories = {
        items: util.asArray(data.items),
        total: Number(data.total) || 0,
        page: Number(data.page) || page,
        pageSize: Number(data.pageSize) || 20,
        totalPages: Number(data.totalPages) || 0,
      };
      if (!keepSelection) state.selectedIds = new Set();
      state.memoriesError = "";
    } else {
      noteConnection(res);
      state.memoriesError = errorText(res, "Failed to load memories");
    }
    commit();
    return res;
  }

  async function loadStats() {
    state.stats.loading = true;
    commit();
    const res = await api.getStats();
    state.stats.loading = false;
    if (res.ok) {
      noteConnection(res);
      state.stats.data = res.data || null;
      state.stats.error = "";
      state.stats.loaded = true;
      if (res.data && typeof res.data.total === "number") state.statsTotal = res.data.total;
    } else {
      noteConnection(res);
      state.stats.error = errorText(res, "Could not load stats.");
    }
    commit();
    return res;
  }

  async function loadMarkdownStatus() {
    state.markdown.loading = true;
    commit();
    const res = await api.getMarkdownStatus();
    state.markdown.loading = false;
    if (res.ok) {
      noteConnection(res);
      const data = res.data || {};
      state.markdown.status = {
        enabled: !!data.enabled,
        path: data.path || null,
        fileCount: Number(data.fileCount) || 0,
        lastReconcileAt: data.lastReconcileAt || null,
        watcherActive: !!data.watcherActive,
        files: util.asArray(data.files),
      };
      state.markdown.error = "";
      state.markdown.loaded = true;
      if (!state.markdown.status.enabled && state.view === "markdown") state.view = "memories";
    } else {
      noteConnection(res);
      state.markdown.error = errorText(res, "Failed to load Markdown status");
    }
    commit();
    return res;
  }

  async function loadProfile() {
    state.profile.loading = true;
    commit();
    const res = await api.getUserProfile();
    state.profile.loading = false;
    if (res.ok) {
      noteConnection(res);
      state.profile.data = res.data || null;
      state.profile.error = "";
      state.profile.loaded = true;
      state.profilePages = { preferences: 1, patterns: 1, workflows: 1 };
    } else {
      noteConnection(res);
      state.profile.error = errorText(res, "Failed to load profile");
    }
    commit();
    return res;
  }

  async function loadSkills() {
    state.skills.loading = true;
    commit();
    const res = await api.listSkills();
    state.skills.loading = false;
    if (res.ok) {
      noteConnection(res);
      const data = res.data || {};
      const items = util.asArray(data.items).slice();
      items.sort(
        (a, b) =>
          String((a && a.name) || "").localeCompare(String((b && b.name) || "")) ||
          String((a && a.id) || "").localeCompare(String((b && b.id) || ""))
      );
      state.skills.items = items;
      state.skills.error = "";
      state.skills.loaded = true;
    } else {
      noteConnection(res);
      state.skills.error = errorText(res, "Failed to load skills");
      Toast.Error("Failed to load skills", errorText(res, ""));
    }
    commit();
    return res;
  }

  async function loadModelProvider() {
    state.model.loading = true;
    commit();
    const res = await api.getModelProvider();
    state.model.loading = false;
    if (res.ok) {
      noteConnection(res);
      const data = res.data || {};
      state.model.data = data;
      state.model.error = "";
      state.model.loaded = true;
      state.model.providerID = data.providerID || "";
      state.model.modelID = data.modelID || "";
    } else {
      noteConnection(res);
      state.model.error = errorText(res, "Failed to load model settings");
    }
    commit();
    return res;
  }

  async function loadTrash() {
    state.trash.loading = true;
    state.trash.error = "";
    commit();
    const res = await api.listTrash(200);
    state.trash.loading = false;
    if (res.ok) {
      noteConnection(res);
      state.trash.items = util.asArray(res.data);
      state.trash.error = "";
    } else {
      noteConnection(res);
      state.trash.error = errorText(res, "Failed to load trash");
      Toast.Error("Failed to load trash", errorText(res, ""));
    }
    commit();
    return res;
  }

  async function loadChangelog() {
    const id = state.changelog.profileId;
    if (!id) return null;
    const attempt = ++state.changelog.attempt;
    state.changelog.loading = true;
    state.changelog.error = "";
    commit();
    const res = await api.getProfileChangelog(id, 10);
    if (attempt !== state.changelog.attempt) return res;
    state.changelog.loading = false;
    if (res.ok) {
      noteConnection(res);
      state.changelog.items = util.asArray(res.data);
      state.changelog.error = "";
    } else {
      noteConnection(res);
      state.changelog.error = errorText(res, "Failed to load changelog");
    }
    commit();
    return res;
  }

  async function loadMigrationModelData() {
    state.migration.modelLoading = true;
    commit();
    const res = await api.getModelProvider();
    state.migration.modelLoading = false;
    if (res.ok) {
      noteConnection(res);
      const data = res.data || {};
      state.migration.modelData = data;
      state.migration.providerID = data.providerID || "";
      state.migration.modelID = data.modelID || "";
    } else {
      noteConnection(res);
      state.migration.modelData = {
        available: false,
        reason: errorText(res, "provider directory not loaded"),
        providers: [],
      };
    }
    commit();
    return res;
  }

  async function checkMigration() {
    const res = await api.detectMigration();
    if (res.ok && res.data) {
      noteConnection(res);
      const data = res.data;
      if (data.needsMigration) {
        const mismatches = util.asArray(data.shardMismatches);
        const hasDimensions = mismatches.some((s) => s && s.reason === "dimensions");
        const count = mismatches.length;
        const shardInfo =
          count > 0
            ? hasDimensions
              ? count + " shard(s) have different dimensions"
              : count + " shard(s) have a different embedding config (prefixes/pooling)"
            : hasDimensions
              ? "dimension mismatch detected"
              : "embedding config mismatch detected";
        const message = hasDimensions
          ? "Model mismatch: Config uses " +
            String(data.configDimensions) +
            "D (" +
            String(data.configModel) +
            "), but " +
            shardInfo +
            "."
          : "Embedding config mismatch for " +
            String(data.configModel) +
            " (" +
            String(data.configDimensions) +
            "D): " +
            shardInfo +
            ". Re-embed to align prefixes/pooling.";
        state.migration.data = data;
        state.migration.message = message;
        state.migration.needed = true;
        if (!state.migration.open && !state.migration.userClosed) {
          openMigrationDialog();
        }
      } else {
        state.migration.needed = false;
        state.migration.data = data;
        state.migration.message = "";
      }
    } else if (!res.ok) {
      noteConnection(res);
    }
    commit();
    return res;
  }

  async function refreshAll() {
    if (state.refreshingAll) return;
    state.refreshingAll = true;
    commit();
    try {
      await Promise.all([loadTags(), loadStats(), loadMarkdownStatus(), checkMigration()]);
      await loadMemories({ page: state.memories.page || 1 });
      if (state.view === "profile") await loadProfile();
      else if (state.view === "skills") await loadSkills();
      else if (state.view === "model") await loadModelProvider();
    } finally {
      state.refreshingAll = false;
      commit();
    }
  }

  async function refreshCurrentView() {
    try {
      if (state.view === "memories") await loadMemories({ page: state.memories.page || 1 });
      else if (state.view === "profile") await loadProfile();
      else if (state.view === "skills") await loadSkills();
      else if (state.view === "markdown") await loadMarkdownStatus();
      else if (state.view === "stats") await loadStats();
      else if (state.view === "model") await loadModelProvider();
    } catch (_) {
      // loaders report errors through state
    }
  }

  async function loadInitial() {
    try {
      await loadTags();
      await Promise.all([loadMemories({ page: 1 }), loadStats(), loadMarkdownStatus(), checkMigration()]);
    } catch (_) {
      // loaders report errors through state
    }
  }

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------

  function setView(viewName) {
    if (state.view === viewName) return;
    state.view = viewName;
    commit();
    task.spawn(async () => {
      await refreshCurrentView();
    });
  }

  function performSearch(query) {
    const q = String(query || "").trim();
    if (!q) {
      clearSearch();
      return;
    }
    state.searchInput = q;
    state.searchQuery = q;
    state.isSearching = true;
    state.selectedIds = new Set();
    commit();
    task.spawn(async () => {
      await loadMemories({ page: 1 });
    });
  }

  function clearSearch() {
    state.searchQuery = "";
    state.searchInput = "";
    state.isSearching = false;
    state.selectedIds = new Set();
    editors.search.SetText("");
    commit();
    task.spawn(async () => {
      await loadMemories({ page: 1 });
    });
  }

  function applyTagFilter(tags) {
    state.selectedTags = util.asArray(tags);
    state.isSearching = false;
    state.searchQuery = "";
    state.searchInput = "";
    state.selectedIds = new Set();
    editors.search.SetText("");
    commit();
    task.spawn(async () => {
      await loadMemories({ page: 1 });
    });
  }

  function toggleTagFilter(tag) {
    const next = state.selectedTags.slice();
    const idx = next.indexOf(tag);
    if (idx >= 0) next.splice(idx, 1);
    else next.push(tag);
    applyTagFilter(next);
  }

  function setTagFilter(tags) {
    applyTagFilter(tags);
  }

  async function renameTag() {
    const tags = allTags(state.tags);
    if (tags.length === 0) return;
    const picked = await Dialog.SelectAsync({
      title: "Rename tag",
      body: "Choose the tag whose label you want to change.",
      placeholder: "Filter tags…",
      options: tags.map((info) => ({
        value: info.tag,
        label: tagLabel(info),
        description: info.projectPath || info.userEmail || info.tag,
      })),
    });
    if (!picked) return;
    const info = tags.find((t) => t.tag === picked);
    const next = await Dialog.PromptAsync({
      title: "Rename tag",
      body: "Enter a new label for this tag.",
      initial: info ? tagLabel(info) : picked,
      placeholder: "New tag…",
      confirmLabel: "Save",
      cancelLabel: "Cancel",
    });
    if (next === null || next === undefined) return;
    const label = String(next).trim();
    if (!label) {
      Toast.Error("Failed to update memory", "Label is required");
      return;
    }
    const res = await api.renameTag(picked, label);
    if (res.ok) {
      Toast.Success("Tag label saved");
      await Promise.all([loadTags(), loadMemories({ page: state.memories.page || 1 })]);
    } else {
      noteConnection(res);
      Toast.Error("Failed to update memory", errorText(res, ""));
      commit();
    }
  }

  function toggleSelected(id, checked) {
    const next = new Set(state.selectedIds);
    if (checked) next.add(id);
    else next.delete(id);
    state.selectedIds = next;
    commit();
  }

  function setPageSelected(checked) {
    const groups = util.buildMemoryGroups(state.memories.items);
    const next = new Set(state.selectedIds);
    for (const group of groups) {
      const id = group.kind === "pair" ? group.memory.id : group.item.id;
      if (checked) next.add(id);
      else next.delete(id);
    }
    state.selectedIds = next;
    commit();
  }

  async function togglePin(memory) {
    const res = memory.isPinned ? await api.unpinMemory(memory.id) : await api.pinMemory(memory.id);
    if (res.ok) {
      Toast.Success("Memory updated successfully");
      await Promise.all([
        loadMemories({ page: state.memories.page || 1, keepSelection: true }),
        loadStats(),
      ]);
    } else {
      noteConnection(res);
      Toast.Error("Failed to update memory", errorText(res, ""));
      commit();
    }
  }

  function openAddMemory() {
    state.addMemory = { open: true, tag: "", type: "", saving: false };
    editors.addContent.SetText("");
    editors.addTags.SetText("");
    commit();
    Dialog.Open("add-memory");
  }

  function setAddMemoryTag(tag) {
    state.addMemory.tag = tag;
    commit();
  }

  function setAddMemoryType(type) {
    state.addMemory.type = type;
    commit();
  }

  async function saveAddMemory() {
    if (state.addMemory.saving) return;
    const content = editors.addContent.Text().trim();
    const tag = state.addMemory.tag;
    if (!content || !tag) {
      Toast.Error("Content and tag are required");
      return;
    }
    const tags = util.splitTags(editors.addTags.Text());
    state.addMemory.saving = true;
    commit();
    const res = await api.addMemory({
      content,
      containerTag: tag,
      type: state.addMemory.type || undefined,
      tags,
    });
    state.addMemory.saving = false;
    if (res.ok) {
      Toast.Success("Memory added successfully");
      closeDialog();
      editors.addContent.SetText("");
      editors.addTags.SetText("");
      await Promise.all([loadMemories({ page: 1 }), loadStats(), loadTags()]);
      if (state.markdown.status.enabled) await loadMarkdownStatus();
    } else {
      noteConnection(res);
      Toast.Error("Failed to add memory", errorText(res, ""));
      commit();
    }
  }

  function normalizedMemoryType(memory) {
    if (memory.memoryType) return String(memory.memoryType);
    if (memory.type && memory.type !== "memory" && memory.type !== "prompt") return String(memory.type);
    return "";
  }

  function openEditMemory(memory) {
    state.editMemory = {
      open: true,
      id: memory.id,
      type: normalizedMemoryType(memory),
      saving: false,
    };
    editors.editContent.SetText(String(memory.content || ""));
    editors.editTags.SetText(util.asArray(memory.tags).join(", "));
    commit();
    Dialog.Open("edit-memory");
  }

  function setEditMemoryType(type) {
    state.editMemory.type = type;
    commit();
  }

  async function saveEditMemory() {
    if (state.editMemory.saving) return;
    const id = state.editMemory.id;
    const content = editors.editContent.Text().trim();
    if (!content) {
      Toast.Error("Failed to update memory", "Content is required");
      return;
    }
    const tags = util.splitTags(editors.editTags.Text());
    state.editMemory.saving = true;
    commit();
    const res = await api.updateMemory(id, {
      content,
      tags,
      type: state.editMemory.type || undefined,
    });
    state.editMemory.saving = false;
    if (res.ok) {
      Toast.Success("Memory updated successfully");
      closeDialog();
      await loadMemories({ page: state.memories.page || 1, keepSelection: true });
      await loadStats();
      if (state.markdown.status.enabled) await loadMarkdownStatus();
    } else {
      noteConnection(res);
      Toast.Error("Failed to update memory", errorText(res, ""));
      commit();
    }
  }

  async function confirmDeleteMemory(memory, linked) {
    const ok = await Dialog.ConfirmAsync({
      title: "Confirm Delete",
      body: linked ? "Delete this memory AND its linked prompt?" : "Delete this memory?",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
      destructive: true,
    });
    if (!ok) return;
    const res = await api.deleteMemory(memory.id, true);
    if (res.ok) {
      Toast.Success("Memory deleted successfully");
      state.selectedIds.delete(memory.id);
      await Promise.all([
        loadMemories({ page: state.memories.page || 1 }),
        loadStats(),
        loadTags(),
      ]);
      if (state.markdown.status.enabled) await loadMarkdownStatus();
    } else {
      noteConnection(res);
      Toast.Error("Failed to delete memory", errorText(res, ""));
      commit();
    }
  }

  async function confirmDeletePrompt(prompt, linked) {
    const ok = await Dialog.ConfirmAsync({
      title: "Confirm Delete",
      body: linked ? "Delete this prompt AND its linked memory?" : "Delete this prompt?",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
      destructive: true,
    });
    if (!ok) return;
    const res = await api.deletePrompt(prompt.id, true);
    if (res.ok) {
      Toast.Success("Memory deleted successfully");
      state.selectedIds.delete(prompt.id);
      await Promise.all([
        loadMemories({ page: state.memories.page || 1 }),
        loadStats(),
        loadTags(),
      ]);
      if (state.markdown.status.enabled) await loadMarkdownStatus();
    } else {
      noteConnection(res);
      Toast.Error("Failed to delete memory", errorText(res, ""));
      commit();
    }
  }

  async function bulkDeleteSelected() {
    const ids = Array.from(state.selectedIds);
    if (ids.length === 0) return;
    const ok = await Dialog.ConfirmAsync({
      title: "Delete Selected",
      body: "Delete " + ids.length + " selected memories?",
      confirmLabel: "Delete Selected",
      cancelLabel: "Cancel",
      destructive: true,
    });
    if (!ok) return;
    const byId = new Map();
    for (const item of util.asArray(state.memories.items)) {
      if (item && item.id) byId.set(item.id, item);
    }
    const promptIds = [];
    const memoryIds = [];
    for (const id of ids) {
      const item = byId.get(id);
      if (item && item.type === "prompt") promptIds.push(id);
      else if (item && item.type === "memory") memoryIds.push(id);
      else if (String(id).indexOf("mem_") === 0) memoryIds.push(id);
      else promptIds.push(id);
    }
    let failed = null;
    if (promptIds.length > 0) {
      const res = await api.bulkDeletePrompts(promptIds, true);
      if (!res.ok) {
        noteConnection(res);
        failed = res;
      }
    }
    if (!failed && memoryIds.length > 0) {
      const res = await api.bulkDeleteMemories(memoryIds, true);
      if (!res.ok) {
        noteConnection(res);
        failed = res;
      }
    }
    if (!failed) {
      Toast.Success("Selected memories deleted successfully");
      state.selectedIds = new Set();
    } else {
      Toast.Error("Failed to delete selected memories", errorText(failed, ""));
    }
    await Promise.all([
      loadMemories({ page: state.memories.page || 1 }),
      loadStats(),
      loadTags(),
    ]);
    if (state.markdown.status.enabled) await loadMarkdownStatus();
  }

  function openTrash() {
    state.trash = { open: true, loading: true, items: [], error: "" };
    commit();
    Dialog.Open("trash");
    task.spawn(async () => {
      await loadTrash();
    });
  }

  async function restoreTrashItem(id) {
    const res = await api.restoreMemory(id);
    if (res.ok) {
      Toast.Success("Memory restored");
      state.trash.items = util.asArray(state.trash.items).filter((item) => item.id !== id);
      commit();
      await Promise.all([
        loadMemories({ page: state.memories.page || 1 }),
        loadStats(),
        loadTags(),
      ]);
      if (state.markdown.status.enabled) await loadMarkdownStatus();
    } else {
      noteConnection(res);
      Toast.Error("Failed to restore memory", errorText(res, ""));
      commit();
    }
  }

  async function runCleanup() {
    if (state.busy.cleanup) return;
    const ok = await Dialog.ConfirmAsync({
      title: "Cleanup Memories",
      body: "This will remove all memories that are no longer relevant. Continue?",
      confirmLabel: "Cleanup",
      cancelLabel: "Cancel",
      destructive: true,
    });
    if (!ok) return;
    state.busy.cleanup = true;
    commit();
    Toast.Info("Running cleanup…");
    const res = await api.runCleanup();
    state.busy.cleanup = false;
    if (res.ok) {
      Toast.Success("Cleanup completed successfully");
      await Promise.all([
        loadMemories({ page: state.memories.page || 1 }),
        loadStats(),
        loadTags(),
      ]);
      if (state.markdown.status.enabled) await loadMarkdownStatus();
    } else {
      noteConnection(res);
      Toast.Error("Cleanup failed", errorText(res, ""));
      commit();
    }
  }

  async function runDeduplication() {
    if (state.busy.dedup) return;
    const ok = await Dialog.ConfirmAsync({
      title: "Deduplicate Memories",
      body: "This will merge duplicate or highly similar memories. Continue?",
      confirmLabel: "Deduplicate",
      cancelLabel: "Cancel",
      destructive: true,
    });
    if (!ok) return;
    state.busy.dedup = true;
    commit();
    Toast.Info("Running deduplication…");
    const res = await api.runDeduplication();
    state.busy.dedup = false;
    if (res.ok) {
      Toast.Success("Deduplication completed successfully");
      await Promise.all([
        loadMemories({ page: state.memories.page || 1 }),
        loadStats(),
        loadTags(),
      ]);
      if (state.markdown.status.enabled) await loadMarkdownStatus();
    } else {
      noteConnection(res);
      Toast.Error("Deduplication failed", errorText(res, ""));
      commit();
    }
  }

  async function runDreaming() {
    if (state.busy.dreaming) return;
    const ok = await Dialog.ConfirmAsync({
      title: "Run Dreaming",
      body: "Merge near-duplicate memories with the configured LLM? Superseded rows go to trash.",
      confirmLabel: "Dream",
      cancelLabel: "Cancel",
      destructive: true,
    });
    if (!ok) return;
    state.busy.dreaming = true;
    commit();
    Toast.Info("Running dreaming…");
    const res = await api.runDreaming();
    state.busy.dreaming = false;
    if (res.ok) {
      const data = res.data || {};
      const failed = Number(data.groupsFailed) || 0;
      const considered = Number(data.groupsConsidered) || 0;
      const merged = Number(data.groupsMerged) || 0;
      if (failed > 0) {
        const text = "Dreaming finished with " + failed + " of " + considered + " groups failed";
        if (merged === 0) Toast.Error(text);
        else Toast.Show({ title: "Dreaming partially completed", description: text, variant: "default" });
      } else {
        Toast.Success("Dreaming completed");
      }
      await Promise.all([
        loadMemories({ page: state.memories.page || 1 }),
        loadStats(),
        loadTags(),
      ]);
      if (state.markdown.status.enabled) await loadMarkdownStatus();
    } else if (res.error === "already_running") {
      Toast.Info("Dreaming is already running");
      commit();
    } else if (res.error === "dreaming_provider_unavailable") {
      Toast.Error("Dreaming failed", "Configure an AI provider to run dreaming.");
      commit();
    } else {
      noteConnection(res);
      Toast.Error("Dreaming failed", errorText(res, ""));
      commit();
    }
  }

  // ---------------------------------------------------------------------------
  // Profile actions
  // ---------------------------------------------------------------------------

  async function refreshProfile() {
    Toast.Info("Loading profile…");
    const res = await api.refreshProfile();
    if (res.ok) {
      const msg = res.data && res.data.message ? String(res.data.message) : "";
      Toast.Success("Memory updated successfully", msg || undefined);
      await loadProfile();
    } else {
      noteConnection(res);
      Toast.Error("Failed to update memory", errorText(res, ""));
      commit();
    }
  }

  function toggleProfileSection(type, open) {
    state.profileSections[type] = open;
    commit();
  }

  function setProfilePage(type, page) {
    state.profilePages[type] = Math.max(1, Number(page) || 1);
    commit();
  }

  function openProfileEdit(type, index, item) {
    state.profileEdit = { open: true, type, index, saving: false };
    editors.profileCategory.SetText(item && item.category ? String(item.category) : "");
    editors.profileDescription.SetText(item && item.description ? String(item.description) : "");
    editors.profileSteps.SetText(
      type === "workflows" && item ? util.asArray(item.steps).join("\n") : ""
    );
    commit();
    Dialog.Open("profile-edit");
  }

  async function saveProfileEdit() {
    if (state.profileEdit.saving) return;
    const type = state.profileEdit.type;
    const index = state.profileEdit.index;
    const description = editors.profileDescription.Text().trim();
    if (!description) {
      Toast.Error("Failed to update memory", "Description is required");
      return;
    }
    const payload = { type, index, action: "edit", description };
    if (type === "workflows") {
      payload.steps = editors.profileSteps
        .Text()
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
    } else {
      payload.category = editors.profileCategory.Text().trim();
    }
    state.profileEdit.saving = true;
    commit();
    const res = await api.updateProfileItem(payload);
    state.profileEdit.saving = false;
    if (res.ok) {
      Toast.Success("Memory updated successfully");
      closeDialog();
      await loadProfile();
    } else {
      noteConnection(res);
      Toast.Error("Failed to update memory", errorText(res, ""));
      commit();
    }
  }

  async function deleteProfileItem(type, index) {
    const noun = type === "preferences" ? "preference" : type === "patterns" ? "pattern" : "workflow";
    const ok = await Dialog.ConfirmAsync({
      title: "Confirm Delete",
      body: "Delete this " + noun + "?",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
      destructive: true,
    });
    if (!ok) return;
    const res = await api.updateProfileItem({ type, index, action: "delete" });
    if (res.ok) {
      Toast.Success("Memory updated successfully");
      await loadProfile();
    } else {
      noteConnection(res);
      Toast.Error("Failed to update memory", errorText(res, ""));
      commit();
    }
  }

  function openChangelog() {
    const profile = state.profile && state.profile.data;
    if (!profile || !profile.exists || !profile.id) return;
    state.changelog = {
      open: true,
      loading: true,
      items: [],
      error: "",
      profileId: profile.id,
      attempt: (state.changelog.attempt || 0) + 1,
    };
    commit();
    Dialog.Open("changelog");
    task.spawn(async () => {
      await loadChangelog();
    });
  }

  function openAICleanup() {
    const profile = state.profile && state.profile.data;
    if (!profile || !profile.exists) return;
    const indexed = util.profileIndexedItems(profile.profileData);
    state.cleanup = {
      open: true,
      stage: "select",
      selected: new Set(indexed.map((entry) => entry.id)),
      result: null,
      mergedChecked: new Set(),
      removedChecked: new Set(),
      applying: false,
      error: "",
      attempt: (state.cleanup.attempt || 0) + 1,
    };
    commit();
    Dialog.Open("ai-cleanup");
  }

  function toggleCleanupItem(id, checked) {
    const next = new Set(state.cleanup.selected);
    if (checked) next.add(id);
    else next.delete(id);
    state.cleanup.selected = next;
    commit();
  }

  function selectAllCleanupItems() {
    const profile = state.profile && state.profile.data;
    const indexed = util.profileIndexedItems(profile ? profile.profileData : null);
    state.cleanup.selected = new Set(indexed.map((entry) => entry.id));
    commit();
  }

  function deselectAllCleanupItems() {
    state.cleanup.selected = new Set();
    commit();
  }

  function selectLowFrequencyCleanupItems() {
    const profile = state.profile && state.profile.data;
    const indexed = util.profileIndexedItems(profile ? profile.profileData : null);
    state.cleanup.selected = util.lowFrequencyProfileIds(indexed);
    commit();
  }

  function selectSameCategoryCleanupItems() {
    const profile = state.profile && state.profile.data;
    const indexed = util.profileIndexedItems(profile ? profile.profileData : null);
    state.cleanup.selected = util.sameCategoryProfileIds(indexed);
    commit();
  }

  async function analyzeAICleanup() {
    const profile = state.profile && state.profile.data;
    if (!profile || !profile.exists) return;
    if (state.cleanup.selected.size === 0) return;
    const attempt = ++state.cleanup.attempt;
    state.cleanup.stage = "loading";
    state.cleanup.error = "";
    commit();
    const res = await api.runAICleanup({
      includeIds: Array.from(state.cleanup.selected),
      profileVersion: profile.version,
    });
    if (attempt !== state.cleanup.attempt) return;
    if (res.ok) {
      noteConnection(res);
      const result = res.data || { changes: {} };
      const changes = result.changes || {};
      const merged = util.asArray(changes.merged);
      const removed = util.asArray(changes.removed);
      state.cleanup.result = result;
      state.cleanup.mergedChecked = new Set(merged.map((_, i) => i));
      state.cleanup.removedChecked = new Set(removed.map((_, i) => i));
      state.cleanup.stage = "diff";
      state.cleanup.error = "";
    } else {
      noteConnection(res);
      state.cleanup.stage = "select";
      state.cleanup.error = errorText(res, "AI cleanup failed");
      Toast.Error("AI cleanup failed", errorText(res, ""));
    }
    commit();
  }

  function toggleCleanupMerged(index, checked) {
    const next = new Set(state.cleanup.mergedChecked);
    if (checked) next.add(index);
    else next.delete(index);
    state.cleanup.mergedChecked = next;
    commit();
  }

  function toggleCleanupRemoved(index, checked) {
    const next = new Set(state.cleanup.removedChecked);
    if (checked) next.add(index);
    else next.delete(index);
    state.cleanup.removedChecked = next;
    commit();
  }

  function backToCleanupSelect() {
    state.cleanup.stage = "select";
    state.cleanup.error = "";
    commit();
  }

  async function applyAICleanup() {
    if (state.cleanup.applying) return;
    const result = state.cleanup.result;
    if (!result) return;
    const changes = result.changes || {};
    const merged = util.asArray(changes.merged);
    const removed = util.asArray(changes.removed);
    const acceptedMerged = Array.from(state.cleanup.mergedChecked)
      .sort((a, b) => a - b)
      .map((i) => util.asArray(merged[i] && merged[i].ids))
      .filter((ids) => ids.length > 0);
    const acceptedRemoved = Array.from(state.cleanup.removedChecked)
      .sort((a, b) => a - b)
      .map((i) => removed[i] && removed[i].id)
      .filter(Boolean);
    state.cleanup.applying = true;
    state.cleanup.error = "";
    commit();
    const res = await api.applyAICleanup({
      profile: result.new,
      acceptedMerged,
      acceptedRemoved,
    });
    state.cleanup.applying = false;
    if (res.ok) {
      noteConnection(res);
      Toast.Success("Profile cleanup completed");
      closeDialog();
      await loadProfile();
    } else {
      noteConnection(res);
      state.cleanup.error = errorText(res, "Apply cleanup failed");
      Toast.Error("Apply cleanup failed", errorText(res, ""));
      commit();
    }
  }

  // ---------------------------------------------------------------------------
  // Skills actions
  // ---------------------------------------------------------------------------

  function openSkillCreate() {
    state.skillDialog = {
      open: true,
      mode: "create",
      id: "",
      autoinvoke: true,
      enabled: true,
      saving: false,
    };
    editors.skillName.SetText("");
    editors.skillDescription.SetText("");
    editors.skillContent.SetText("");
    commit();
    Dialog.Open("skill");
  }

  function openSkillEdit(skill) {
    state.skillDialog = {
      open: true,
      mode: "edit",
      id: skill.id,
      autoinvoke: !!skill.autoinvoke,
      enabled: !!skill.enabled,
      saving: false,
    };
    editors.skillName.SetText(String(skill.name || ""));
    editors.skillDescription.SetText(String(skill.description || ""));
    editors.skillContent.SetText(String(skill.content || ""));
    commit();
    Dialog.Open("skill");
  }

  function setSkillDialogField(field, value) {
    state.skillDialog[field] = value;
    commit();
  }

  async function saveSkill() {
    if (state.skillDialog.saving) return;
    const name = editors.skillName.Text().trim();
    const description = editors.skillDescription.Text().trim();
    const content = editors.skillContent.Text();
    if (!name || !content.trim()) {
      Toast.Error("Failed to save skill", "Name and instructions are required");
      return;
    }
    const payload = {
      name,
      description,
      content,
      autoinvoke: !!state.skillDialog.autoinvoke,
      enabled: !!state.skillDialog.enabled,
    };
    state.skillDialog.saving = true;
    commit();
    let res;
    if (state.skillDialog.mode === "edit") {
      res = await api.updateSkill(state.skillDialog.id, payload);
    } else {
      const id = util.makeSkillId(
        name,
        util.asArray(state.skills.items).map((skill) => skill.id)
      );
      res = await api.createSkill(Object.assign({ id }, payload));
    }
    state.skillDialog.saving = false;
    if (res.ok) {
      Toast.Success("Skill saved");
      closeDialog();
      await loadSkills();
    } else {
      noteConnection(res);
      Toast.Error("Failed to save skill", errorText(res, ""));
      commit();
    }
  }

  async function deleteSkill(skill) {
    const name = (skill && (skill.name || skill.id)) || "skill";
    const ok = await Dialog.ConfirmAsync({
      title: "Confirm Delete",
      body: "Delete skill “" + name + "”?",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
      destructive: true,
    });
    if (!ok) return;
    const res = await api.deleteSkill(skill.id);
    if (res.ok) {
      Toast.Success("Skill deleted");
      await loadSkills();
    } else {
      noteConnection(res);
      Toast.Error("Failed to delete skill", errorText(res, ""));
      commit();
    }
  }

  function openSkillPreview(skill) {
    state.skillPreview = { open: true, skill };
    commit();
    Dialog.Open("skill-preview");
  }

  // ---------------------------------------------------------------------------
  // Markdown actions
  // ---------------------------------------------------------------------------

  async function reindexMarkdown() {
    if (state.markdown.reindexing) return;
    state.markdown.reindexing = true;
    commit();
    const res = await api.reindexMarkdown();
    state.markdown.reindexing = false;
    if (res.ok) {
      Toast.Success("Vault reindexed");
      await loadMarkdownStatus();
    } else {
      noteConnection(res);
      Toast.Error("Reindex failed", errorText(res, ""));
      commit();
    }
  }

  async function openVaultFile(file) {
    const res = await api.getMemory(file.id);
    if (res.ok && res.data) {
      noteConnection(res);
      openEditMemory({
        id: res.data.id || file.id,
        content: res.data.content || "",
        type: res.data.type,
        memoryType: res.data.memoryType || res.data.type,
        tags: res.data.tags,
      });
    } else {
      noteConnection(res);
      Toast.Error("Could not open vault file", errorText(res, ""));
      commit();
    }
  }

  // ---------------------------------------------------------------------------
  // Model actions
  // ---------------------------------------------------------------------------

  function setModelProviderSelection(value) {
    state.model.providerID = value || "";
    state.model.modelID = "";
    commit();
  }

  function setModelSelection(value) {
    state.model.modelID = value || "";
    commit();
  }

  async function pickModel() {
    const data = state.model && state.model.data;
    if (!data) return;
    const providerID = state.model.providerID;
    const provider = util.asArray(data.providers).find((p) => p && p.id === providerID);
    if (!provider) return;
    const models = util.uniqueModels(provider.models);
    if (models.length === 0) return;
    const picked = await Dialog.SelectAsync({
      title: "Select Model",
      body: "Provider: " + String(provider.name || provider.id),
      placeholder: "Search models…",
      value: state.model.modelID || undefined,
      options: models.map((model) => ({
        value: model.id,
        label: model.name || model.id,
        description: model.id,
      })),
    });
    if (picked === null || picked === undefined) return;
    state.model.modelID = String(picked);
    commit();
  }

  async function saveModelProvider() {
    if (state.model.saving) return;
    if (!state.model.providerID || !state.model.modelID) return;
    state.model.saving = true;
    commit();
    const res = await api.setModelProvider({
      providerID: state.model.providerID,
      modelID: state.model.modelID,
    });
    state.model.saving = false;
    if (res.ok) {
      await loadModelProvider();
      if (state.model.data && state.model.data.configured) {
        Toast.Success("Model saved.");
      } else {
        Toast.Error("Could not save the model.");
      }
    } else {
      noteConnection(res);
      Toast.Error("Could not save the model.", errorText(res, ""));
      commit();
    }
  }

  // ---------------------------------------------------------------------------
  // Migration actions
  // ---------------------------------------------------------------------------

  function openMigrationDialog() {
    state.migration.open = true;
    state.migration.error = "";
    state.migration.running = false;
    state.migration.strategy = "";
    commit();
    Dialog.Open("migration");
    task.spawn(async () => {
      await loadMigrationModelData();
    });
  }

  function setMigrationProvider(value) {
    state.migration.providerID = value || "";
    state.migration.modelID = "";
    commit();
  }

  function setMigrationModel(value) {
    state.migration.modelID = value || "";
    commit();
  }

  async function pickMigrationModel() {
    const data = state.migration && state.migration.modelData;
    if (!data) return;
    const providerID = state.migration.providerID;
    const provider = util.asArray(data.providers).find((p) => p && p.id === providerID);
    if (!provider) return;
    const models = util.uniqueModels(provider.models);
    if (models.length === 0) return;
    const picked = await Dialog.SelectAsync({
      title: "Select Model",
      body: "Provider: " + String(provider.name || provider.id),
      placeholder: "Search models…",
      value: state.migration.modelID || undefined,
      options: models.map((model) => ({
        value: model.id,
        label: model.name || model.id,
        description: model.id,
      })),
    });
    if (picked === null || picked === undefined) return;
    state.migration.modelID = String(picked);
    commit();
  }

  function setMigrationConfirmed(checked) {
    state.migration.confirmed = checked;
    commit();
  }

  async function saveMigrationModel() {
    if (state.migration.modelSaving) return;
    if (!state.migration.providerID || !state.migration.modelID) return;
    state.migration.modelSaving = true;
    commit();
    const res = await api.setModelProvider({
      providerID: state.migration.providerID,
      modelID: state.migration.modelID,
    });
    state.migration.modelSaving = false;
    if (res.ok) {
      await loadMigrationModelData();
      if (state.migration.modelData && state.migration.modelData.configured) {
        Toast.Success("Model saved.");
      } else {
        Toast.Error("Could not save the model.");
      }
    } else {
      noteConnection(res);
      Toast.Error("Could not save the model.", errorText(res, ""));
      commit();
    }
  }

  async function runMigration(strategy) {
    if (state.migration.running) return;
    const strategyLabel = strategy === "fresh-start" ? "Fresh Start (Delete All)" : "Re-embed (Preserve Data)";
    const ok = await Dialog.ConfirmAsync({
      title: "Confirm Migration",
      body: "Run " + strategyLabel + "?\n\nThis operation is irreversible.",
      confirmLabel: "Start Migration",
      cancelLabel: "Cancel",
      destructive: true,
    });
    if (!ok) return;
    state.migration.running = true;
    state.migration.strategy = strategy;
    state.migration.error = "";
    commit();
    Toast.Info("Initializing migration…");
    const res = await api.runMigration(strategy);
    state.migration.running = false;
    if (res.ok) {
      Toast.Success("Migration completed successfully");
      state.migration.needed = false;
      state.migration.data = null;
      state.migration.message = "";
      closeDialog();
      await Promise.all([loadMemories({ page: 1 }), loadStats(), loadTags(), loadMarkdownStatus()]);
    } else {
      noteConnection(res);
      state.migration.error = errorText(res, "Migration failed");
      Toast.Error("Migration failed", errorText(res, ""));
      commit();
    }
  }

  function openWebUi() {
    try {
      Links.Open({ href: baseUrl + "/project-memories" });
    } catch (_) {
      // optional convenience only
    }
  }

  const actions = {
    setView,
    refreshAll,
    performSearch,
    clearSearch,
    toggleTagFilter,
    setTagFilter,
    renameTag,
    toggleSelected,
    setPageSelected,
    togglePin,
    openAddMemory,
    setAddMemoryTag,
    setAddMemoryType,
    saveAddMemory,
    openEditMemory,
    setEditMemoryType,
    saveEditMemory,
    confirmDeleteMemory,
    confirmDeletePrompt,
    bulkDeleteSelected,
    loadMemories,
    loadStats,
    loadProfile,
    loadSkills,
    loadModelProvider,
    loadTrash,
    openTrash,
    restoreTrashItem,
    runCleanup,
    runDeduplication,
    runDreaming,
    refreshProfile,
    toggleProfileSection,
    setProfilePage,
    openProfileEdit,
    saveProfileEdit,
    deleteProfileItem,
    openChangelog,
    openAICleanup,
    toggleCleanupItem,
    selectAllCleanupItems,
    deselectAllCleanupItems,
    selectLowFrequencyCleanupItems,
    selectSameCategoryCleanupItems,
    analyzeAICleanup,
    toggleCleanupMerged,
    toggleCleanupRemoved,
    backToCleanupSelect,
    applyAICleanup,
    openSkillCreate,
    openSkillEdit,
    setSkillDialogField,
    saveSkill,
    deleteSkill,
    openSkillPreview,
    reindexMarkdown,
    openVaultFile,
    setModelProviderSelection,
    setModelSelection,
    pickModel,
    saveModelProvider,
    openMigrationDialog,
    setMigrationProvider,
    setMigrationModel,
    pickMigrationModel,
    setMigrationConfirmed,
    saveMigrationModel,
    runMigration,
    closeDialog,
    openWebUi,
  };

  const env = { ui, state, actions, editors, changed };

  ctx.AddCommand({
    id: "open",
    title: "Memory Explorer: Toggle panel",
    description: "Browse and manage opencode-mem memories",
    keywords: "memory memories opencode-mem explorer",
    group: "View",
    bind: "mod+alt+m",
    slash: { name: "memory" },
    run: () => Layout.TogglePanel("main"),
  });

  const dialogIds = [
    "add-memory",
    "edit-memory",
    "trash",
    "changelog",
    "skill",
    "skill-preview",
    "profile-edit",
    "ai-cleanup",
    "migration",
  ];
  for (const id of dialogIds) {
    ctx.AddDialog({
      id,
      render: (view, props) => renderDialog(id, view, props, env),
      onDismiss: () => dialogDismissed(id),
    });
  }

  ctx.AddPanel({
    id: "main",
    title: "Memory Explorer",
    description: "Browse opencode-mem memories, profile, skills, stats, and settings",
    icon: "opencode-mem-explorer:brain",
    order: 40,
    width: 600,
    wide: true,
    mobile: {
      title: "Memories",
      order: 55,
      kind: "drawer",
      icon: "opencode-mem-explorer:brain",
    },
    onFocus: () => {
      if (!state.initialLoadStarted) {
        state.initialLoadStarted = true;
        task.spawn(async () => {
          await loadInitial();
        });
      } else {
        task.spawn(async () => {
          await refreshCurrentView();
        });
      }
    },
    render: (view, props) => renderPanel(view, props, env),
  });

  task.spawn(async () => {
    if (state.initialLoadStarted) return;
    state.initialLoadStarted = true;
    await loadInitial();
  });
});
