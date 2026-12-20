"use strict";

const {
  MEMORY_TYPES,
  TYPE_LABELS,
  fmtDate,
  fmtDateTime,
  asArray,
  normalizeProfileData,
  confidencePercent,
  evidenceList,
  buildMemoryGroups,
  truncate,
  uniqueModels,
} = require("./util.js");

const PROFILE_SECTIONS = [
  { type: "preferences", short: "pref", label: "Preferences", empty: "No preferences learned yet" },
  { type: "patterns", short: "pat", label: "Patterns", empty: "No patterns detected yet" },
  { type: "workflows", short: "wf", label: "Workflows", empty: "No workflows identified yet" },
];

function allTags(tags) {
  const data = tags || {};
  return [...asArray(data.project), ...asArray(data.user)];
}

function tagLabel(tagInfo) {
  return (tagInfo && (tagInfo.displayName || tagInfo.tag)) || (tagInfo && tagInfo.tag) || "";
}

function renderPanel(view, props, env) {
  const ui = env.ui;
  const state = env.state;
  const version = env.changed.Version() + ":" + Math.round(props.width || 0) + ":" + Math.round(props.height || 0);
  return view.Memo("opencode-mem-explorer", version, () => {
    const tabs = [
      { id: "memories", label: "Memories" },
      { id: "profile", label: "Profile" },
      { id: "skills", label: "Skills" },
    ];
    if (state.markdown && state.markdown.status && state.markdown.status.enabled) {
      tabs.push({ id: "markdown", label: "Markdown" });
    }
    tabs.push({ id: "stats", label: "Stats" });
    tabs.push({ id: "model", label: "Model" });
    const activeView = state.view === "markdown" && !tabs.some((t) => t.id === "markdown") ? "memories" : state.view;

    const header = ui.frame(
      {
        direction: "row",
        w: "full",
        px: 12,
        py: 8,
        gap: 8,
        align: "center",
        fill: "bg-weak",
        border: "border-weak",
        borderSides: [0, 0, 1, 0],
      },
      [
        ui.col({ w: 28, h: 28, radius: 6, fill: "surface-2", center: true, shrink: false }, [
          ui.icon("opencode-mem-explorer:brain", { size: 18, color: "text-strong" }),
        ]),
        ui.col({ gap: 0, grow: 1, minW: 0 }, [
          ui.text("opencode-mem", { weight: "semibold", size: 14, noWrap: true, truncate: true }),
          ui.text(state.connected === false ? "Web UI offline" : "Memory Explorer", {
            size: 10,
            color: state.connected === false ? "status-danger" : "text-weak",
            noWrap: true,
            truncate: true,
          }),
        ]),
        ui.badge({
          text: "Total: " + (Number(state.statsTotal) || Number(state.memories.total) || 0),
          variant: "subtle",
          mono: true,
        }),
        ui.button({
          text: "Reload",
          label: "Reload all opencode-mem data",
          size: "small",
          variant: "ghost",
          loading: !!state.refreshingAll,
          onPress: () => env.actions.refreshAll(),
        }),
      ]
    );

    const tabRow = ui.row(
      { w: "full", px: 12, py: 6, gap: 4, wrap: true, fill: "bg-base" },
      tabs.map((tab) =>
        ui.col(
          {
            key: "tab-" + tab.id,
            px: 10,
            py: 5,
            radius: 6,
            selected: activeView === tab.id,
            hover: "surface-hover",
            cursor: "pointer",
            role: "tab",
            label: tab.label,
            onPress: () => env.actions.setView(tab.id),
          },
          [
            ui.text(tab.label, {
              size: 12,
              weight: activeView === tab.id ? "semibold" : "regular",
              color: activeView === tab.id ? "text-strong" : "text-weak",
              noWrap: true,
            }),
          ]
        )
      )
    );

    const bodyChildren = [];
    if (state.migration && state.migration.needed && !state.migration.open) {
      bodyChildren.push(renderMigrationBanner(env));
    }
    if (state.connectionError) {
      bodyChildren.push(
        ui.col(
          {
            w: "full",
            fill: "status-danger-bg",
            border: "status-danger",
            borderWidth: 1,
            radius: 8,
            pad: 10,
            gap: 6,
          },
          [
            ui.text("Could not reach opencode-mem", { size: 12, weight: "semibold", color: "status-danger" }),
            ui.text(state.connectionError, { size: 11, color: "text-weak", wrap: true, selectable: true }),
            ui.row({ gap: 6, wrap: true }, [
              ui.button({
                text: "Retry",
                size: "small",
                variant: "outline",
                onPress: () => env.actions.refreshAll(),
              }),
              ui.button({
                text: "Open web UI",
                size: "small",
                variant: "ghost",
                onPress: () => env.actions.openWebUi(),
              }),
            ]),
          ]
        )
      );
    }
    bodyChildren.push(renderActiveView(env, activeView));

    return ui.col({ w: "full", h: "full", fill: "bg-base", gap: 0 }, [
      header,
      tabRow,
      ui.col({ w: "full", grow: 1, minH: 0, scrollY: true, pad: 12, gap: 10 }, bodyChildren),
    ]);
  });
}

function renderMigrationBanner(env) {
  const ui = env.ui;
  return ui.col(
    {
      w: "full",
      fill: "status-warning-bg",
      border: "status-warning",
      borderWidth: 1,
      radius: 8,
      pad: 10,
      gap: 6,
    },
    [
      ui.row({ gap: 8, align: "center", wrap: true }, [
        ui.text("Embedding model mismatch detected", {
          size: 12,
          weight: "semibold",
          color: "status-warning",
          grow: 1,
        }),
        ui.button({
          text: "Resolve migration",
          size: "small",
          variant: "outline",
          onPress: () => env.actions.openMigrationDialog(),
        }),
      ]),
      ui.text(env.state.migration.message || "", { size: 11, color: "text-weak", wrap: true }),
    ]
  );
}

function renderActiveView(env, activeView) {
  switch (activeView) {
    case "profile":
      return renderProfileView(env);
    case "skills":
      return renderSkillsView(env);
    case "markdown":
      return renderMarkdownView(env);
    case "stats":
      return renderStatsView(env);
    case "model":
      return renderModelView(env);
    default:
      return renderMemoriesView(env);
  }
}

function renderErrorCard(env, message, retryAction) {
  const ui = env.ui;
  const children = [
    ui.text(message || "Request failed", { size: 12, color: "status-danger", wrap: true, selectable: true }),
  ];
  if (retryAction) {
    children.push(
      ui.button({
        text: "Retry",
        size: "small",
        variant: "outline",
        onPress: retryAction,
      })
    );
  }
  return ui.col(
    { w: "full", fill: "status-danger-bg", border: "status-danger", borderWidth: 1, radius: 8, pad: 10, gap: 6 },
    children
  );
}

function renderLoading(env, label) {
  const ui = env.ui;
  return ui.row({ w: "full", pad: 16, gap: 8, align: "center", justify: "center" }, [
    ui.loader({ size: 16 }),
    ui.text(label || "Loading…", { size: 12, color: "text-weak" }),
  ]);
}

function renderEmpty(env, label) {
  const ui = env.ui;
  return ui.col({ w: "full", pad: 18, center: true }, [
    ui.text(label || "Nothing here yet", { size: 12, color: "text-weak", textAlign: "center" }),
  ]);
}

function renderPager(env, page, totalPages, onPrev, onNext) {
  const ui = env.ui;
  const safeTotal = Math.max(1, Number(totalPages) || 1);
  const safePage = Math.max(1, Number(page) || 1);
  return ui.row({ gap: 4, align: "center" }, [
    ui.button({
      text: "‹",
      label: "Previous page",
      size: "small",
      variant: "ghost",
      disabled: safePage <= 1,
      onPress: onPrev,
    }),
    ui.text("Page " + safePage + " of " + safeTotal, {
      size: 11,
      color: "text-weak",
      tabular: true,
      noWrap: true,
    }),
    ui.button({
      text: "›",
      label: "Next page",
      size: "small",
      variant: "ghost",
      disabled: safePage >= safeTotal,
      onPress: onNext,
    }),
  ]);
}

function renderMemoriesView(env) {
  const ui = env.ui;
  const state = env.state;
  const actions = env.actions;
  const tags = allTags(state.tags);
  const items = asArray(state.memories.items);
  const groups = buildMemoryGroups(items);
  const selectedTags = asArray(state.selectedTags);
  const currentIds = groups.map((g) => (g.kind === "pair" ? g.memory.id : g.item.id));
  const selectedOnPage = currentIds.filter((id) => state.selectedIds.has(id)).length;
  const allSelected = currentIds.length > 0 && selectedOnPage === currentIds.length;
  const someSelected = selectedOnPage > 0 && !allSelected;

  const children = [];

  const toolbar = ui.row({ w: "full", gap: 6, wrap: true, align: "center" }, [
    ui.button({
      text: state.busy && state.busy.cleanup ? "Running cleanup…" : "Cleanup",
      size: "small",
      variant: "outline",
      loading: !!(state.busy && state.busy.cleanup),
      disabled: !!(state.busy && (state.busy.dedup || state.busy.dreaming)),
      onPress: () => actions.runCleanup(),
    }),
    ui.button({
      text: state.busy && state.busy.dedup ? "Running dedup…" : "Deduplicate",
      size: "small",
      variant: "outline",
      loading: !!(state.busy && state.busy.dedup),
      disabled: !!(state.busy && (state.busy.cleanup || state.busy.dreaming)),
      onPress: () => actions.runDeduplication(),
    }),
    ui.button({
      text: "Trash",
      size: "small",
      variant: "outline",
      onPress: () => actions.openTrash(),
    }),
    ui.button({
      text: state.busy && state.busy.dreaming ? "Dreaming…" : "Dream",
      size: "small",
      variant: "outline",
      loading: !!(state.busy && state.busy.dreaming),
      disabled: !!(state.busy && (state.busy.cleanup || state.busy.dedup)),
      onPress: () => actions.runDreaming(),
    }),
    ui.button({
      key: "open-add-memory",
      text: state.tagsLoaded && tags.length === 0 ? "Add Memory" : "Add Memory",
      size: "small",
      variant: "primary",
      disabled: state.tagsLoaded && tags.length === 0,
      onPress: () => actions.openAddMemory(),
    }),
  ]);
  children.push(toolbar);

  if (state.tagsLoaded && tags.length === 0) {
    children.push(
      ui.text("No container tags exist yet. opencode-mem creates tags as memories are captured.", {
        size: 11,
        color: "text-weak",
        wrap: true,
      })
    );
  }

  const searchChildren = [
    ui.col({ grow: 1, minW: 180 }, [
      ui.field({
        editor: env.editors.search,
        placeholder: "Search memories…",
        size: "small",
        clearable: !!state.searchInput,
        w: "full",
        onSubmit: (ev) => actions.performSearch(ev.text || env.editors.search.Text()),
      }),
    ]),
    ui.button({
      text: "Search",
      size: "small",
      variant: "outline",
      onPress: () => actions.performSearch(env.editors.search.Text()),
    }),
  ];
  if (state.isSearching || state.searchInput) {
    searchChildren.push(
      ui.button({
        text: "Clear",
        size: "small",
        variant: "ghost",
        onPress: () => actions.clearSearch(),
      })
    );
  }
  children.push(ui.row({ w: "full", gap: 6, align: "center", wrap: true }, searchChildren));

  if (tags.length > 0) {
    const filterChips = [];
    filterChips.push(
      ui.col(
        {
          px: 8,
          py: 3,
          radius: 999,
          selected: selectedTags.length === 0,
          hover: "surface-hover",
          cursor: "pointer",
          onPress: () => actions.setTagFilter([]),
        },
        [ui.text("All Tags", { size: 11, color: selectedTags.length === 0 ? "text-strong" : "text-weak" })]
      )
    );
    for (const info of tags) {
      const active = selectedTags.includes(info.tag);
      filterChips.push(
        ui.col(
          {
            key: "filter-" + info.tag,
            px: 8,
            py: 3,
            radius: 999,
            selected: active,
            hover: "surface-hover",
            cursor: "pointer",
            label: "Filter " + tagLabel(info),
            onPress: () => actions.toggleTagFilter(info.tag),
          },
          [
            ui.text(tagLabel(info), {
              size: 11,
              color: active ? "text-strong" : "text-weak",
              noWrap: true,
              truncate: true,
            }),
          ]
        )
      );
    }
    children.push(
      ui.col({ w: "full", gap: 4 }, [
        ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
          ui.text("Filter", { size: 11, color: "text-weak", weight: "medium" }),
          ui.button({
            text: "Rename tag",
            size: "small",
            variant: "ghost",
            onPress: () => actions.renameTag(),
          }),
          ui.text(selectedTags.length ? selectedTags.length + " selected" : "", {
            size: 10,
            color: "text-weaker",
          }),
        ]),
        ui.row({ w: "full", gap: 6, wrap: true, align: "center" }, filterChips),
      ])
    );
  }

  const selectionRow = ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
    ui.checkbox({
      text: "Select Page",
      checked: allSelected,
      indeterminate: someSelected,
      disabled: currentIds.length === 0,
      onChange: (ev) => actions.setPageSelected(!!ev.checked),
    }),
    state.selectedIds.size > 0
      ? ui.text(state.selectedIds.size + " selected", { size: 11, color: "text-weak", tabular: true })
      : null,
    state.selectedIds.size > 0
      ? ui.button({
          text: "Delete Selected",
          size: "small",
          variant: "danger",
          onPress: () => actions.bulkDeleteSelected(),
        })
      : null,
    ui.spacer(),
    renderPager(
      env,
      state.memories.page,
      state.memories.totalPages,
      () => actions.loadMemories({ page: Math.max(1, (state.memories.page || 1) - 1) }),
      () =>
        actions.loadMemories({
          page: Math.min(Math.max(1, state.memories.totalPages || 1), (state.memories.page || 1) + 1),
        })
    ),
  ]);
  children.push(selectionRow);

  if (state.memoriesError) {
    children.push(renderErrorCard(env, state.memoriesError, () => actions.loadMemories({ page: state.memories.page || 1 })));
  } else if (state.memoriesLoading && items.length === 0) {
    children.push(renderLoading(env, "Initializing…"));
  } else if (items.length === 0) {
    children.push(renderEmpty(env, "No memories found"));
  } else {
    for (const group of groups) {
      children.push(renderMemoryGroupCard(env, group));
    }
  }

  return ui.col({ w: "full", gap: 10 }, children.filter(Boolean));
}

function renderMemoryGroupCard(env, group) {
  const ui = env.ui;
  const state = env.state;
  const actions = env.actions;

  if (group.kind === "pair") {
    const memory = group.memory;
    const prompt = group.prompt;
    const selected = state.selectedIds.has(memory.id);
    return ui.col(
      {
        key: group.key,
        w: "full",
        fill: "surface-1",
        border: selected ? "accent" : "border-weak",
        borderWidth: 1,
        radius: 8,
        pad: 10,
        gap: 8,
      },
      [
        renderMemoryBody(env, memory, { selected, linked: true, pair: true }),
        ui.col(
          {
            w: "full",
            fill: "bg-weak",
            border: "border-weak",
            borderWidth: 1,
            radius: 6,
            pad: 8,
            gap: 4,
          },
          [
            ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
              ui.badge({ text: "User Prompt", variant: "subtle" }),
              ui.badge({ text: "Linked", variant: "neutral" }),
              ui.spacer(),
              ui.text(fmtDateTime(prompt.createdAt), { size: 10, color: "text-weaker", noWrap: true }),
            ]),
            ui.text(prompt.content || "", { size: 12, wrap: true, selectable: true }),
          ]
        ),
      ]
    );
  }

  if (group.kind === "prompt") {
    const item = group.item;
    const selected = state.selectedIds.has(item.id);
    const linked = !!item.linkedMemoryId;
    return ui.col(
      {
        key: group.key,
        w: "full",
        fill: "surface-1",
        border: selected ? "accent" : "border-weak",
        borderWidth: 1,
        radius: 8,
        pad: 10,
        gap: 6,
      },
      [
        ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
          ui.checkbox({
            text: "",
            label: "Select prompt",
            checked: selected,
            onChange: (ev) => actions.toggleSelected(item.id, !!ev.checked),
          }),
          ui.badge({ text: "User Prompt", variant: "subtle" }),
          linked ? ui.badge({ text: "Linked", variant: "neutral" }) : null,
          ui.spacer(),
          ui.text(fmtDateTime(item.createdAt), { size: 10, color: "text-weaker", noWrap: true }),
        ]),
        ui.text(item.content || "", { size: 13, wrap: true, selectable: true }),
        ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
          ui.text("Created: " + fmtDateTime(item.createdAt), { size: 10, color: "text-weaker" }),
          ui.spacer(),
          ui.button({
            text: linked ? "Delete Pair" : "Delete",
            size: "small",
            variant: "danger",
            onPress: () => actions.confirmDeletePrompt(item, linked),
          }),
        ]),
      ]
    );
  }

  const item = group.item;
  const selected = state.selectedIds.has(item.id);
  const linked = !!item.linkedPromptId;
  return ui.col(
    {
      key: group.key,
      w: "full",
      fill: "surface-1",
      border: selected ? "accent" : "border-weak",
      borderWidth: 1,
      radius: 8,
      pad: 10,
      gap: 6,
    },
    [renderMemoryBody(env, item, { selected, linked, pair: false })]
  );
}

function renderMemoryBody(env, memory, options) {
  const ui = env.ui;
  const actions = env.actions;
  const selected = options.selected;
  const linked = options.linked;
  const isPair = options.pair;
  const tags = asArray(memory.tags);
  const badges = [];
  badges.push(ui.badge({ text: memory.memoryType || "Memory", variant: "accent" }));
  if (memory.isPinned) badges.push(ui.badge({ text: "Pinned", variant: "warning" }));
  if (linked) badges.push(ui.badge({ text: "Linked", variant: "neutral" }));

  const children = [
    ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
      ui.checkbox({
        text: "",
        label: "Select memory",
        checked: selected,
        onChange: (ev) => actions.toggleSelected(memory.id, !!ev.checked),
      }),
      ...badges,
      ui.spacer(),
      ui.text(fmtDateTime(memory.createdAt), { size: 10, color: "text-weaker", noWrap: true }),
    ]),
    ui.text(memory.content || "", { size: 13, wrap: true, selectable: true }),
  ];

  if (tags.length > 0) {
    children.push(
      ui.row({ w: "full", gap: 4, wrap: true, align: "center" }, [
        ...tags.map((tag) =>
          ui.badge({ key: "tag-" + memory.id + "-" + tag, text: "#" + tag, variant: "neutral" })
        ),
      ])
    );
  }

  const metaParts = ["Created: " + fmtDateTime(memory.createdAt)];
  if (memory.updatedAt) metaParts.push("Updated: " + fmtDateTime(memory.updatedAt));
  if (memory.projectName) metaParts.push(memory.projectName);
  children.push(
    ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
      ui.text(metaParts.join(" · "), { size: 10, color: "text-weaker", wrap: true, grow: 1 }),
      ui.button({
        text: memory.isPinned ? "Unpin" : "Pin",
        size: "small",
        variant: "ghost",
        onPress: () => actions.togglePin(memory),
      }),
      ui.button({
        text: "Edit",
        size: "small",
        variant: "ghost",
        onPress: () => actions.openEditMemory(memory),
      }),
      ui.button({
        text: linked ? "Delete Pair" : "Delete",
        size: "small",
        variant: "danger",
        onPress: () => actions.confirmDeleteMemory(memory, linked),
      }),
    ])
  );

  if (!isPair && linked) {
    children.push(ui.text("From prompt below", { size: 10, color: "text-weaker" }));
  }

  return ui.col({ w: "full", gap: 6 }, children);
}

function renderProfileView(env) {
  const ui = env.ui;
  const state = env.state;
  const actions = env.actions;
  const profileState = state.profile || {};
  const profile = profileState.data;

  if (profileState.loading && !profile) return renderLoading(env, "Loading profile…");
  if (profileState.error && !profile) {
    return renderErrorCard(env, profileState.error, () => actions.loadProfile());
  }
  if (!profile) {
    return ui.col({ w: "full", gap: 10 }, [
      ui.button({
        text: "Load Profile",
        size: "small",
        variant: "outline",
        onPress: () => actions.loadProfile(),
      }),
    ]);
  }

  const children = [];
  const exists = !!profile.exists;
  children.push(
    ui.col(
      {
        w: "full",
        fill: "surface-1",
        border: "border-weak",
        borderWidth: 1,
        radius: 8,
        pad: 12,
        gap: 8,
      },
      [
        ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
          ui.text("User Profile", { size: 14, weight: "semibold" }),
          exists && profile.version !== undefined
            ? ui.badge({ text: "Version " + profile.version, variant: "accent" })
            : null,
          ui.spacer(),
          exists
            ? ui.button({
                text: "AI Cleanup",
                size: "small",
                variant: "outline",
                onPress: () => actions.openAICleanup(),
              })
            : null,
          ui.button({
            text: "Refresh",
            size: "small",
            variant: "outline",
            loading: !!profileState.loading,
            onPress: () => actions.refreshProfile(),
          }),
          exists
            ? ui.button({
                text: "History",
                size: "small",
                variant: "outline",
                onPress: () => actions.openChangelog(),
              })
            : null,
        ]),
        exists
          ? ui.col({ gap: 3 }, [
              ui.text(
                profile.displayName || profile.userName || profile.userEmail || profile.userId || "Unknown user",
                { size: 12, weight: "medium", wrap: true }
              ),
              ui.text(
                (profile.totalPromptsAnalyzed !== undefined
                  ? profile.totalPromptsAnalyzed + " prompts"
                  : "0 prompts") +
                  " · " +
                  fmtDateTime(profile.lastAnalyzedAt),
                { size: 11, color: "text-weak", wrap: true }
              ),
            ])
          : ui.text(profile.message || "No profile found. Keep chatting to build your profile.", {
              size: 12,
              color: "text-weak",
              wrap: true,
            }),
      ]
    )
  );

  if (profileState.error && profile) {
    children.push(renderErrorCard(env, profileState.error, () => actions.loadProfile()));
  }

  if (exists) {
    const data = normalizeProfileData(profile.profileData);
    for (const section of PROFILE_SECTIONS) {
      const items = data[section.type];
      const pageSize = 20;
      const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
      const page = Math.min(Math.max(1, state.profilePages[section.type] || 1), totalPages);
      const start = (page - 1) * pageSize;
      const pageItems = items.slice(start, start + pageSize);
      const sectionChildren = [];
      if (pageItems.length === 0) {
        sectionChildren.push(ui.text(section.empty, { size: 12, color: "text-weak" }));
      } else {
        pageItems.forEach((item, idx) => {
          const index = start + idx;
          sectionChildren.push(renderProfileItemCard(env, section, item, index));
        });
        if (totalPages > 1) {
          sectionChildren.push(
            ui.row({ w: "full", justify: "end", align: "center", gap: 4 }, [
              renderPager(
                env,
                page,
                totalPages,
                () => actions.setProfilePage(section.type, Math.max(1, page - 1)),
                () => actions.setProfilePage(section.type, Math.min(totalPages, page + 1))
              ),
            ])
          );
        }
      }
      const open = state.profileSections[section.type] !== false;
      children.push(
        ui.col(
          {
            key: "profile-section-" + section.type,
            w: "full",
            fill: "surface-1",
            border: "border-weak",
            borderWidth: 1,
            radius: 8,
            pad: 8,
            gap: 6,
          },
          [
            ui.collapsible(
              {
                w: "full",
                title: section.label,
                badge: String(items.length),
                open,
                onToggle: (ev) => actions.toggleProfileSection(section.type, !!ev.open),
              },
              [ui.col({ w: "full", gap: 6 }, sectionChildren)]
            ),
          ]
        )
      );
    }
  }

  return ui.col({ w: "full", gap: 10 }, children);
}

function renderProfileItemCard(env, section, item, index) {
  const ui = env.ui;
  const actions = env.actions;
  const category = item.category ? String(item.category) : section.short;
  const confidence = confidencePercent(item);
  const frequency = Number(item.frequency) || 1;
  const evidence = evidenceList(item);
  const evidenceHelp = evidence.length
    ? evidence.join("\n")
    : "AI analysis hit " + frequency + " times";

  const children = [
    ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
      ui.badge({ text: category, variant: "accent" }),
      ui.badge({ text: confidence + "%", variant: "subtle", mono: true, help: "Confidence" }),
      ui.badge({
        text: "×" + frequency,
        variant: "neutral",
        mono: true,
        help: evidenceHelp,
      }),
      ui.spacer(),
      ui.button({
        text: "Edit",
        size: "small",
        variant: "ghost",
        onPress: () => actions.openProfileEdit(section.type, index, item),
      }),
      ui.button({
        text: "Delete",
        size: "small",
        variant: "danger",
        onPress: () => actions.deleteProfileItem(section.type, index),
      }),
    ]),
    item.description
      ? ui.text(String(item.description), { size: 12, wrap: true, selectable: true })
      : null,
  ];
  if (section.type === "workflows" && asArray(item.steps).length > 0) {
    asArray(item.steps).forEach((step, stepIndex) => {
      children.push(
        ui.text(stepIndex + 1 + ". " + String(step), {
          size: 11,
          color: "text-weak",
          wrap: true,
          selectable: true,
        })
      );
    });
  }
  return ui.col(
    {
      key: "profile-item-" + section.type + "-" + index,
      w: "full",
      fill: "surface-2",
      border: "border-weak",
      borderWidth: 1,
      radius: 6,
      pad: 8,
      gap: 4,
    },
    children.filter(Boolean)
  );
}

function renderSkillsView(env) {
  const ui = env.ui;
  const state = env.state;
  const actions = env.actions;
  const skills = asArray(state.skills && state.skills.items);
  const query = String(state.skillSearch || "").trim().toLowerCase();
  const filtered = query
    ? skills.filter((skill) =>
        (String(skill.id) + " " + String(skill.name) + " " + String(skill.description))
          .toLowerCase()
          .includes(query)
      )
    : skills;

  const children = [];
  children.push(
    ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
      ui.col({ grow: 1, minW: 180 }, [
        ui.field({
          editor: env.editors.skillSearch,
          placeholder: "Search skills…",
          size: "small",
          clearable: !!state.skillSearch,
          w: "full",
        }),
      ]),
      ui.button({
        text: "Add Skill",
        size: "small",
        variant: "primary",
        onPress: () => actions.openSkillCreate(),
      }),
    ])
  );
  children.push(
    ui.text("Skills (" + skills.length + ")", { size: 11, color: "text-weak", weight: "medium" })
  );

  if (state.skills && state.skills.error) {
    children.push(renderErrorCard(env, state.skills.error, () => actions.loadSkills()));
  } else if (state.skills && state.skills.loading && skills.length === 0) {
    children.push(renderLoading(env, "Initializing…"));
  } else if (filtered.length === 0) {
    children.push(renderEmpty(env, "No skills found"));
  } else {
    for (const skill of filtered) {
      children.push(
        ui.col(
          {
            key: "skill-" + skill.id,
            w: "full",
            fill: "surface-1",
            border: "border-weak",
            borderWidth: 1,
            radius: 8,
            pad: 10,
            gap: 5,
          },
          [
            ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
              ui.text(skill.name || skill.id, {
                size: 13,
                weight: "semibold",
                wrap: true,
                grow: 1,
              }),
              !skill.enabled ? ui.badge({ text: "Disabled", variant: "warning" }) : null,
              skill.autoinvoke ? ui.badge({ text: "Auto-invoke", variant: "subtle" }) : null,
            ]),
            skill.description
              ? ui.text(skill.description, { size: 12, color: "text-weak", wrap: true })
              : null,
            ui.text(skill.id, { size: 10, color: "text-weaker", mono: true, wrap: true, selectable: true }),
            ui.row({ w: "full", gap: 4, align: "center", wrap: true }, [
              ui.spacer(),
              ui.button({
                text: "Preview",
                size: "small",
                variant: "ghost",
                onPress: () => actions.openSkillPreview(skill),
              }),
              ui.button({
                text: "Edit",
                size: "small",
                variant: "ghost",
                onPress: () => actions.openSkillEdit(skill),
              }),
              ui.button({
                text: "Delete",
                size: "small",
                variant: "danger",
                onPress: () => actions.deleteSkill(skill),
              }),
            ]),
          ].filter(Boolean)
        )
      );
    }
  }
  return ui.col({ w: "full", gap: 10 }, children);
}

function renderMarkdownView(env) {
  const ui = env.ui;
  const state = env.state;
  const actions = env.actions;
  const md = state.markdown || {};
  const status = md.status || { enabled: false, files: [] };

  if (!status.enabled) {
    return ui.col({ w: "full", gap: 10 }, [
      ui.col(
        {
          w: "full",
          fill: "surface-1",
          border: "border-weak",
          borderWidth: 1,
          radius: 8,
          pad: 12,
          gap: 6,
        },
        [
          ui.text("Markdown backend is off", { size: 13, weight: "semibold" }),
          ui.text('Set memoryBackend to "markdown" and markdownPath in config.', {
            size: 12,
            color: "text-weak",
            wrap: true,
          }),
        ]
      ),
    ]);
  }

  const files = asArray(status.files);
  const query = String(state.markdownSearch || "").trim().toLowerCase();
  const filtered = query
    ? files.filter((file) =>
        (String(file.id) + " " + String(file.relPath) + " " + String(file.title || "") + " " + String(file.source || ""))
          .toLowerCase()
          .includes(query)
      )
    : files;

  const children = [];
  children.push(
    ui.col(
      {
        w: "full",
        fill: "surface-1",
        border: "border-weak",
        borderWidth: 1,
        radius: 8,
        pad: 12,
        gap: 8,
      },
      [
        ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
          ui.text("Markdown Vault", { size: 14, weight: "semibold" }),
          ui.badge({ text: (status.fileCount || files.length || 0) + " files", variant: "subtle", mono: true }),
          ui.badge({
            text: status.watcherActive ? "Watcher on" : "Watcher off",
            variant: status.watcherActive ? "success" : "neutral",
          }),
          ui.spacer(),
          ui.button({
            text: "Add memory",
            size: "small",
            variant: "outline",
            disabled: state.tagsLoaded && allTags(state.tags).length === 0,
            onPress: () => actions.openAddMemory(),
          }),
          ui.button({
            text: "Reindex",
            size: "small",
            variant: "primary",
            loading: !!md.reindexing,
            onPress: () => actions.reindexMarkdown(),
          }),
        ]),
        ui.text("Vault path: " + (status.path || "—"), {
          size: 11,
          color: "text-weak",
          wrap: true,
          selectable: true,
          mono: true,
        }),
        ui.text("Last sync: " + fmtDateTime(status.lastReconcileAt), {
          size: 11,
          color: "text-weak",
        }),
      ]
    )
  );

  children.push(
    ui.col({ w: "full", grow: 1, minW: 180 }, [
      ui.field({
        editor: env.editors.markdownSearch,
        placeholder: "Search vault files…",
        size: "small",
        clearable: !!state.markdownSearch,
        w: "full",
      }),
    ])
  );

  if (md.error) children.push(renderErrorCard(env, md.error, () => actions.loadMarkdownStatus()));
  if (md.loading && files.length === 0) {
    children.push(renderLoading(env, "Loading vault…"));
  } else if (filtered.length === 0) {
    children.push(renderEmpty(env, query ? "No vault files match your search." : "No Markdown files in the vault yet."));
  } else {
    for (const file of filtered) {
      children.push(
        ui.col(
          {
            key: "vault-" + file.id + "-" + file.relPath,
            w: "full",
            fill: "surface-1",
            border: "border-weak",
            borderWidth: 1,
            radius: 6,
            pad: 8,
            gap: 2,
            hover: "surface-hover",
            cursor: "pointer",
            onPress: () => actions.openVaultFile(file),
          },
          [
            ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
              ui.text(file.title || file.relPath || file.id, {
                size: 12,
                weight: "medium",
                wrap: true,
                grow: 1,
              }),
              file.source ? ui.badge({ text: String(file.source), variant: "subtle" }) : null,
            ]),
            ui.text(file.relPath || file.id, {
              size: 10,
              color: "text-weaker",
              mono: true,
              wrap: true,
              selectable: true,
            }),
            ui.text(fmtDateTime(file.mtimeMs), { size: 10, color: "text-weaker" }),
          ].filter(Boolean)
        )
      );
    }
  }
  return ui.col({ w: "full", gap: 10 }, children);
}

function renderKeyValue(env, label, value) {
  const ui = env.ui;
  return ui.row({ w: "full", gap: 8, align: "start", wrap: true }, [
    ui.text(label, { size: 11, color: "text-weak", w: 120, shrink: false }),
    ui.text(String(value), { size: 11, color: "text-base", wrap: true, selectable: true, grow: 1 }),
  ]);
}

function renderStatTile(env, label, value, tone) {
  const ui = env.ui;
  return ui.col(
    {
      fill: "surface-1",
      border: "border-weak",
      borderWidth: 1,
      radius: 8,
      pad: 10,
      gap: 2,
      minH: 62,
    },
    [
      ui.text(label, { size: 10, color: "text-weak", wrap: true }),
      typeof value === "number"
        ? ui.metric({
            value,
            text: String(value),
            size: 20,
            weight: "semibold",
            color: tone || "text-strong",
          })
        : ui.text(String(value), {
            size: 14,
            weight: "semibold",
            color: tone || "text-strong",
            wrap: true,
          }),
    ]
  );
}

function errorSummary(errors) {
  if (!errors || typeof errors !== "object") return "No errors";
  const entries = Object.entries(errors).filter(([, count]) => Number(count) > 0);
  if (entries.length === 0) return "No errors";
  return entries.map(([name, count]) => name + ": " + count).join(", ");
}

function renderStatsView(env) {
  const ui = env.ui;
  const state = env.state;
  const actions = env.actions;
  const stats = state.stats || {};
  const data = stats.data;

  if (stats.loading && !data) return renderLoading(env, "Loading stats…");
  if (stats.error && !data) return renderErrorCard(env, stats.error, () => actions.loadStats());
  if (!data) {
    return ui.col({ w: "full", gap: 10 }, [
      ui.button({ text: "Load Stats", size: "small", variant: "outline", onPress: () => actions.loadStats() }),
    ]);
  }

  const children = [];
  if (stats.error) children.push(renderErrorCard(env, stats.error, () => actions.loadStats()));

  const shards = asArray(data.shards);
  const activeShards = data.shards ? shards.filter((s) => s && s.isActive).length : "—";
  const byScope = data.byScope || {};
  const profile = data.profile || {};

  children.push(
    ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
      ui.text("Overview", { size: 13, weight: "semibold", grow: 1 }),
      ui.button({
        text: "Refresh",
        size: "small",
        variant: "ghost",
        loading: !!stats.loading,
        onPress: () => actions.loadStats(),
      }),
    ])
  );

  children.push(
    ui.col({ w: "full", cols: 2, gap: 8 }, [
      renderStatTile(env, "Total memories", Number(data.total) || 0),
      renderStatTile(env, "Active shards", activeShards),
      renderStatTile(env, "User / Project", (byScope.user ?? "—") + " / " + (byScope.project ?? "—")),
      renderStatTile(env, "Last generated", fmtDateTime(data.generatedAt)),
    ])
  );

  const profileRows = [];
  if (profile.error) {
    profileRows.push(ui.text("Data unavailable", { size: 12, color: "status-danger", weight: "medium" }));
    profileRows.push(ui.text(String(profile.error), { size: 11, color: "text-weak", wrap: true }));
  } else if (profile.exists) {
    profileRows.push(renderKeyValue(env, "Version", profile.version ?? "—"));
    const counts = profile.counts || {};
    if (profile.counts) {
      profileRows.push(renderKeyValue(env, "Preferences", counts.preferences ?? 0));
      profileRows.push(renderKeyValue(env, "Patterns", counts.patterns ?? 0));
      profileRows.push(renderKeyValue(env, "Workflows", counts.workflows ?? 0));
    }
    if (profile.totalPromptsAnalyzed !== undefined) {
      profileRows.push(renderKeyValue(env, "Prompts", profile.totalPromptsAnalyzed));
    }
    if (profile.lastAnalyzedAt) {
      profileRows.push(renderKeyValue(env, "Last analyzed", fmtDateTime(profile.lastAnalyzedAt)));
    }
  } else {
    profileRows.push(ui.text("No profile yet", { size: 12, color: "text-weak" }));
  }
  children.push(
    ui.col(
      {
        w: "full",
        fill: "surface-1",
        border: "border-weak",
        borderWidth: 1,
        radius: 8,
        pad: 10,
        gap: 6,
      },
      [
        ui.text("User Profile", { size: 12, weight: "semibold" }),
        ui.col({ w: "full", gap: 4 }, profileRows),
      ]
    )
  );

  children.push(ui.text("Daily activity · last 14 days", { size: 13, weight: "semibold" }));
  if (data.dailyError) {
    children.push(renderErrorCard(env, data.dailyError));
  }
  const daily = asArray(data.daily);
  if (!data.daily && !data.dailyError) {
    children.push(ui.text("Data unavailable", { size: 12, color: "text-weak" }));
  } else if (daily.length === 0) {
    children.push(ui.text("No daily activity recorded yet.", { size: 12, color: "text-weak" }));
  } else {
    const rows = daily.map((day, index) => ({
      key: "day-" + index,
      date: fmtDate(day.date),
      captures: String(Number(day.captures) || 0),
      skipped: String(Number(day.captureSkipped) || 0),
      profile: String(Number(day.profileInjections) || 0),
      compaction: String(Number(day.compactionInjections) || 0),
      errors: errorSummary(day.errors),
    }));
    children.push(
      ui.table({
        w: "full",
        compact: true,
        striped: true,
        rowKey: "key",
        columns: [
          { key: "date", title: "Date", width: 82, mono: true },
          { key: "captures", title: "Captures", width: 58, align: "end", mono: true },
          { key: "skipped", title: "Skipped", width: 54, align: "end", mono: true },
          { key: "profile", title: "Profile", width: 52, align: "end", mono: true },
          { key: "compaction", title: "Compaction", width: 76, align: "end", mono: true },
          { key: "errors", title: "Errors", width: "full" },
        ],
        rows,
      })
    );
  }

  children.push(ui.text("Storage shards", { size: 13, weight: "semibold" }));
  if (!data.shards) {
    children.push(ui.text("Data unavailable", { size: 12, color: "text-weak" }));
  } else if (shards.length === 0) {
    children.push(ui.text("No storage shards yet.", { size: 12, color: "text-weak" }));
  } else {
    for (const shard of shards) {
      if (!shard) continue;
      const countMismatch =
        Number(shard.memoryCount) !== Number(shard.registeredVectorCount) && shard.error === undefined;
      children.push(
        ui.col(
          {
            key: "shard-" + String(shard.scope) + "-" + String(shard.scopeHash) + "-" + String(shard.shardIndex),
            w: "full",
            fill: "surface-1",
            border: "border-weak",
            borderWidth: 1,
            radius: 8,
            pad: 10,
            gap: 4,
          },
          [
            ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
              ui.text(
                String(shard.scope || "—") + " / " + truncate(String(shard.scopeHash || ""), 12),
                { size: 11, weight: "semibold", mono: true, grow: 1, wrap: true, selectable: true }
              ),
              ui.badge({
                text: shard.fileExists ? "File present" : "File missing",
                variant: shard.fileExists ? "success" : "danger",
              }),
              ui.badge({
                text: shard.isActive ? "Active" : "Inactive",
                variant: shard.isActive ? "success" : "neutral",
              }),
              countMismatch ? ui.badge({ text: "Counts differ", variant: "warning" }) : null,
              shard.error ? ui.badge({ text: "Error", variant: "danger" }) : null,
            ]),
            renderKeyValue(env, "File", shard.fileName || "—"),
            renderKeyValue(env, "Index", shard.shardIndex ?? "—"),
            renderKeyValue(
              env,
              "Memories / vectors",
              (shard.memoryCount ?? "—") + " / " + (shard.registeredVectorCount ?? "—")
            ),
            renderKeyValue(
              env,
              "Memory dates",
              fmtDate(shard.oldestCreatedAt) + " → " + fmtDate(shard.newestCreatedAt)
            ),
            renderKeyValue(env, "Duplicate tags", shard.duplicateTagCount ?? 0),
            shard.error
              ? ui.text("Error: " + String(shard.error), { size: 11, color: "status-danger", wrap: true })
              : null,
          ].filter(Boolean)
        )
      );
    }
  }

  return ui.col({ w: "full", gap: 10 }, children);
}

function renderModelSelectors(env, options) {
  const ui = env.ui;
  const opts = options || {};
  const data = opts.data || {};
  const providers = asArray(data.providers);
  const providerID = opts.providerID || "";
  const modelID = opts.modelID || "";
  const disabled = !!opts.disabled;
  const selectedProvider = providers.find((p) => p && p.id === providerID);
  const models = selectedProvider ? uniqueModels(selectedProvider.models) : [];
  const selectedModel = models.find((model) => model.id === modelID);
  const selectedModelLabel = selectedModel
    ? selectedModel.name || selectedModel.id
    : modelID || "";
  const providerOptions = providers.map((provider) => ({
    value: String(provider.id),
    label: String(provider.name || provider.id) + (provider.connected ? "" : " (disconnected)"),
  }));
  const modelOptions = models.map((model) => ({
    value: model.id,
    label: model.name || model.id,
  }));
  const modelControl = opts.onModelPick
    ? ui.col({ w: "full", gap: 4 }, [
        selectedModelLabel
          ? ui.text("Selected: " + selectedModelLabel, {
              size: 11,
              color: "text-base",
              wrap: true,
              truncate: true,
            })
          : null,
        ui.button({
          key: opts.modelButtonKey || "choose-model",
          text: "Choose model…",
          label: selectedModelLabel
            ? "Choose model (currently " + selectedModelLabel + ")"
            : "Choose model",
          variant: "outline",
          w: "full",
          disabled: disabled || !providerID || modelOptions.length === 0,
          onPress: opts.onModelPick,
        }),
        ui.text("Opens a searchable model picker", { size: 10, color: "text-weaker" }),
      ].filter(Boolean))
    : ui.select({
        w: "full",
        value: modelID || undefined,
        placeholder: "Select model",
        disabled: disabled || !providerID || modelOptions.length === 0,
        options: modelOptions,
        onChange: (ev) => opts.onModelChange(ev.value || ""),
      });
  return ui.col({ w: "full", gap: 6 }, [
    ui.text("Provider", { size: 11, color: "text-weak", weight: "medium" }),
    ui.select({
      w: "full",
      value: providerID || undefined,
      placeholder: "Select provider",
      disabled: disabled || providerOptions.length === 0,
      options: providerOptions,
      onChange: (ev) => opts.onProviderChange(ev.value || ""),
    }),
    ui.text("Model", { size: 11, color: "text-weak", weight: "medium" }),
    modelControl,
  ]);
}

function renderModelView(env) {
  const ui = env.ui;
  const state = env.state;
  const actions = env.actions;
  const modelState = state.model || {};
  const data = modelState.data;

  const children = [];
  children.push(
    ui.text(
      "opencodeProvider and opencodeModel are used for auto-capture, profile learning, and other background LLM tasks.",
      { size: 12, color: "text-weak", wrap: true }
    )
  );

  if (modelState.loading && !data) {
    children.push(renderLoading(env, "Loading model settings…"));
    return ui.col({ w: "full", gap: 10 }, children);
  }
  if (modelState.error && !data) {
    children.push(renderErrorCard(env, modelState.error, () => actions.loadModelProvider()));
    return ui.col({ w: "full", gap: 10 }, children);
  }
  if (!data) {
    children.push(
      ui.button({ text: "Load Model Settings", size: "small", variant: "outline", onPress: () => actions.loadModelProvider() })
    );
    return ui.col({ w: "full", gap: 10 }, children);
  }

  if (modelState.error) children.push(renderErrorCard(env, modelState.error, () => actions.loadModelProvider()));

  if (data.available === false) {
    children.push(
      ui.col(
        {
          w: "full",
          fill: "status-warning-bg",
          border: "status-warning",
          borderWidth: 1,
          radius: 8,
          pad: 10,
          gap: 6,
        },
        [
          ui.text("Provider list unavailable", { size: 12, weight: "semibold", color: "status-warning" }),
          ui.text(
            "Provider list unavailable (" +
              String(data.reason || "unknown reason") +
              "). Set opencodeProvider/opencodeModel in your config file instead.",
            { size: 11, color: "text-weak", wrap: true }
          ),
        ]
      )
    );
  }

  children.push(
    ui.col(
      {
        w: "full",
        fill: "surface-1",
        border: "border-weak",
        borderWidth: 1,
        radius: 8,
        pad: 12,
        gap: 10,
      },
      [
        ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
          ui.text("Model Settings", { size: 13, weight: "semibold", grow: 1 }),
          ui.badge({
            text: data.configured ? "Configured" : "Not configured",
            variant: data.configured ? "success" : "warning",
          }),
          data.externalConfigured ? ui.badge({ text: "External configured", variant: "subtle" }) : null,
        ].filter(Boolean)),
        renderModelSelectors(env, {
          data,
          providerID: modelState.providerID,
          modelID: modelState.modelID,
          disabled: !!modelState.saving || data.available === false,
          onProviderChange: (value) => actions.setModelProviderSelection(value),
          onModelChange: (value) => actions.setModelSelection(value),
          onModelPick: () => actions.pickModel(),
          modelButtonKey: "model-choose",
        }),
        ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
          ui.spacer(),
          ui.button({
            text: "Save",
            size: "small",
            variant: "primary",
            loading: !!modelState.saving,
            disabled: !!modelState.saving || !modelState.providerID || !modelState.modelID,
            onPress: () => actions.saveModelProvider(),
          }),
        ]),
      ]
    )
  );

  return ui.col({ w: "full", gap: 10 }, children);
}

module.exports = {
  allTags,
  tagLabel,
  renderPanel,
  renderMigrationBanner,
  renderErrorCard,
  renderLoading,
  renderEmpty,
  renderPager,
  renderKeyValue,
  renderModelSelectors,
};
