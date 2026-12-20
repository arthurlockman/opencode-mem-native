"use strict";

const {
  MEMORY_TYPES,
  TYPE_LABELS,
  fmtDateTime,
  asArray,
  normalizeProfileData,
  profileIndexedItems,
  confidencePercent,
  evidenceList,
  truncate,
} = require("./util.js");
const { allTags, renderModelSelectors, renderKeyValue } = require("./views.js");

function label(ui, text) {
  return ui.text(text, { size: 11, color: "text-weak", weight: "medium" });
}

function footer(ui, children) {
  return ui.row({ w: "full", gap: 8, justify: "end", align: "center", wrap: true }, children.filter(Boolean));
}

function typeOptions(current) {
  const options = MEMORY_TYPES.map((type) => ({
    value: type,
    label: TYPE_LABELS[type] || type || "other",
  }));
  if (current && !MEMORY_TYPES.includes(current)) {
    options.push({ value: String(current), label: String(current) });
  }
  return options;
}

function renderDialog(id, view, props, env) {
  switch (id) {
    case "add-memory":
      return renderAddMemoryDialog(env);
    case "edit-memory":
      return renderEditMemoryDialog(env);
    case "trash":
      return renderTrashDialog(env);
    case "changelog":
      return renderChangelogDialog(env);
    case "skill":
      return renderSkillDialog(env);
    case "skill-preview":
      return renderSkillPreviewDialog(env);
    case "profile-edit":
      return renderProfileEditDialog(env);
    case "ai-cleanup":
      return renderAICleanupDialog(env);
    case "migration":
      return renderMigrationDialog(env);
    default:
      return ui.col({ pad: 16 }, [ui.text("Unknown dialog: " + id)]);
  }
}

function renderAddMemoryDialog(env) {
  const ui = env.ui;
  const state = env.state;
  const actions = env.actions;
  const tags = allTags(state.tags);
  const add = state.addMemory || { tag: "", type: "", saving: false };
  const children = [
    ui.dialogHeader({
      title: "Add New Memory",
      description: "Save a new memory directly into opencode-mem.",
    }),
  ];

  if (tags.length === 0) {
    children.push(
      ui.text(
        "No container tags available yet. opencode-mem creates tags automatically when sessions are captured.",
        { size: 12, color: "text-weak", wrap: true }
      )
    );
  } else {
    children.push(
      label(ui, "Tag"),
      ui.select({
        w: "full",
        value: add.tag || undefined,
        placeholder: "Select tag",
        options: tags.map((info) => ({ value: info.tag, label: info.displayName || info.tag })),
        onChange: (ev) => actions.setAddMemoryTag(ev.value || ""),
      }),
      label(ui, "Type"),
      ui.select({
        w: "full",
        value: add.type || "",
        placeholder: "other",
        options: typeOptions(add.type),
        onChange: (ev) => actions.setAddMemoryType(ev.value || ""),
      }),
      label(ui, "Tags"),
      ui.field({
        editor: env.editors.addTags,
        placeholder: "react, hooks, auth (comma separated)",
        w: "full",
        size: "small",
      }),
      label(ui, "Content"),
      ui.field({
        editor: env.editors.addContent,
        placeholder: "Enter memory content…",
        multiline: true,
        w: "full",
        minH: 110,
      })
    );
  }

  children.push(
    footer(ui, [
      ui.button({ text: "Cancel", variant: "outline", onPress: () => actions.closeDialog() }),
      tags.length > 0
        ? ui.button({
            text: "Add Memory",
            variant: "primary",
            loading: !!add.saving,
            disabled: !!add.saving,
            onPress: () => actions.saveAddMemory(),
          })
        : null,
    ])
  );
  return ui.col({ w: "full", gap: 10 }, children);
}

function renderEditMemoryDialog(env) {
  const ui = env.ui;
  const state = env.state;
  const actions = env.actions;
  const edit = state.editMemory || { type: "", saving: false };
  return ui.col({ w: "full", gap: 10 }, [
    ui.dialogHeader({ title: "Edit Memory" }),
    label(ui, "Type"),
    ui.select({
      w: "full",
      value: edit.type || "",
      placeholder: "other",
      options: typeOptions(edit.type),
      onChange: (ev) => actions.setEditMemoryType(ev.value || ""),
    }),
    label(ui, "Tags"),
    ui.field({
      editor: env.editors.editTags,
      placeholder: "react, hooks, auth (comma separated)",
      w: "full",
      size: "small",
    }),
    label(ui, "Content"),
    ui.field({
      editor: env.editors.editContent,
      placeholder: "Enter memory content…",
      multiline: true,
      w: "full",
      minH: 140,
      readOnly: !!edit.saving,
    }),
    footer(ui, [
      ui.button({ text: "Cancel", variant: "outline", onPress: () => actions.closeDialog() }),
      ui.button({
        text: "Save Changes",
        variant: "primary",
        loading: !!edit.saving,
        disabled: !!edit.saving,
        onPress: () => actions.saveEditMemory(),
      }),
    ]),
  ]);
}

function renderTrashDialog(env) {
  const ui = env.ui;
  const state = env.state;
  const actions = env.actions;
  const trash = state.trash || { loading: false, items: [], error: "" };
  const children = [ui.dialogHeader({ title: "Memory Trash" })];

  if (trash.loading) {
    children.push(
      ui.row({ w: "full", pad: 16, gap: 8, align: "center", justify: "center" }, [
        ui.loader({ size: 16 }),
        ui.text("Loading trash…", { size: 12, color: "text-weak" }),
      ])
    );
  } else if (trash.error) {
    children.push(
      ui.col(
        { w: "full", fill: "status-danger-bg", border: "status-danger", borderWidth: 1, radius: 6, pad: 10, gap: 6 },
        [
          ui.text(trash.error, { size: 12, color: "status-danger", wrap: true }),
          ui.button({
            text: "Retry",
            size: "small",
            variant: "outline",
            onPress: () => actions.loadTrash(),
          }),
        ]
      )
    );
  } else if (asArray(trash.items).length === 0) {
    children.push(ui.text("Trash is empty", { size: 12, color: "text-weak", textAlign: "center", w: "full" }));
  } else {
    for (const item of trash.items) {
      const metaParts = [fmtDateTime(item.deletedAt)];
      if (item.projectName) metaParts.push(String(item.projectName));
      if (item.mergedInto) metaParts.push("Merged into " + item.mergedInto);
      if (item.supersededBy) metaParts.push("Superseded by " + item.supersededBy);
      children.push(
        ui.col(
          {
            key: "trash-" + item.id,
            w: "full",
            fill: "surface-1",
            border: "border-weak",
            borderWidth: 1,
            radius: 6,
            pad: 10,
            gap: 6,
          },
          [
            ui.text(item.content || "", { size: 12, wrap: true, selectable: true, maxLines: 4 }),
            ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
              ui.text(metaParts.join(" · "), { size: 10, color: "text-weaker", wrap: true, grow: 1 }),
              ui.button({
                text: "Restore",
                size: "small",
                variant: "outline",
                onPress: () => actions.restoreTrashItem(item.id),
              }),
            ]),
          ]
        )
      );
    }
  }

  children.push(footer(ui, [ui.button({ text: "Close", variant: "outline", onPress: () => actions.closeDialog() })]));
  return ui.col({ w: "full", gap: 10 }, children);
}

function renderChangelogDialog(env) {
  const ui = env.ui;
  const state = env.state;
  const actions = env.actions;
  const cl = state.changelog || { loading: false, items: [], error: "" };
  const children = [ui.dialogHeader({ title: "Profile Version History" })];

  if (cl.loading) {
    children.push(
      ui.row({ w: "full", pad: 16, gap: 8, align: "center", justify: "center" }, [
        ui.loader({ size: 16 }),
        ui.text("Loading changelog…", { size: 12, color: "text-weak" }),
      ])
    );
  } else if (cl.error) {
    children.push(
      ui.col(
        { w: "full", fill: "status-danger-bg", border: "status-danger", borderWidth: 1, radius: 6, pad: 10, gap: 6 },
        [
          ui.text(cl.error, { size: 12, color: "status-danger", wrap: true }),
          ui.button({ text: "Retry", size: "small", variant: "outline", onPress: () => actions.openChangelog() }),
        ]
      )
    );
  } else if (asArray(cl.items).length === 0) {
    children.push(ui.text("No changelog available", { size: 12, color: "text-weak", textAlign: "center", w: "full" }));
  } else {
    for (const entry of cl.items) {
      children.push(
        ui.col(
          {
            key: "changelog-" + entry.id + "-" + entry.version,
            w: "full",
            fill: "surface-1",
            border: "border-weak",
            borderWidth: 1,
            radius: 6,
            pad: 10,
            gap: 4,
          },
          [
            ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
              ui.badge({ text: "v" + entry.version, variant: "accent", mono: true }),
              entry.changeType ? ui.badge({ text: String(entry.changeType), variant: "subtle" }) : null,
              ui.spacer(),
              ui.text(fmtDateTime(entry.createdAt), { size: 10, color: "text-weaker" }),
            ].filter(Boolean)),
            ui.text(entry.changeSummary || "", { size: 12, wrap: true, selectable: true }),
          ]
        )
      );
    }
  }
  children.push(footer(ui, [ui.button({ text: "Close", variant: "outline", onPress: () => actions.closeDialog() })]));
  return ui.col({ w: "full", gap: 10 }, children);
}

function renderSkillDialog(env) {
  const ui = env.ui;
  const state = env.state;
  const actions = env.actions;
  const skill = state.skillDialog || { mode: "create", autoinvoke: true, enabled: true, saving: false };
  return ui.col({ w: "full", gap: 10 }, [
    ui.dialogHeader({ title: skill.mode === "edit" ? "Edit Skill" : "Create Skill" }),
    label(ui, "Name"),
    ui.field({
      editor: env.editors.skillName,
      placeholder: "Git Release",
      w: "full",
      size: "small",
    }),
    label(ui, "Description"),
    ui.field({
      editor: env.editors.skillDescription,
      placeholder: "When to use this skill…",
      multiline: true,
      w: "full",
      minH: 60,
    }),
    label(ui, "Instructions (Markdown)"),
    ui.field({
      editor: env.editors.skillContent,
      placeholder: "## What I do\n\n- …",
      multiline: true,
      mono: true,
      lineNumbers: true,
      w: "full",
      minH: 200,
    }),
    ui.row({ w: "full", gap: 14, align: "center", wrap: true }, [
      ui.checkbox({
        text: "Enabled",
        checked: !!skill.enabled,
        onChange: (ev) => actions.setSkillDialogField("enabled", !!ev.checked),
      }),
      ui.checkbox({
        text: "Auto-invoke",
        checked: !!skill.autoinvoke,
        onChange: (ev) => actions.setSkillDialogField("autoinvoke", !!ev.checked),
      }),
    ]),
    footer(ui, [
      ui.button({ text: "Cancel", variant: "outline", onPress: () => actions.closeDialog() }),
      ui.button({
        text: "Save",
        variant: "primary",
        loading: !!skill.saving,
        disabled: !!skill.saving,
        onPress: () => actions.saveSkill(),
      }),
    ]),
  ]);
}

function renderSkillPreviewDialog(env) {
  const ui = env.ui;
  const actions = env.actions;
  const skill = (env.state.skillPreview && env.state.skillPreview.skill) || {};
  return ui.col({ w: "full", gap: 10 }, [
    ui.dialogHeader({
      title: skill.name || "Skill",
      description: skill.description || undefined,
      badge: !skill.enabled ? "Disabled" : undefined,
    }),
    ui.row({ w: "full", gap: 6, wrap: true, align: "center" }, [
      ui.badge({ text: skill.id || "", variant: "subtle", mono: true }),
      ui.badge({
        text: skill.autoinvoke ? "Auto-invoke" : "Manual invoke",
        variant: skill.autoinvoke ? "accent" : "neutral",
      }),
      ui.badge({
        text: skill.enabled ? "Enabled" : "Disabled",
        variant: skill.enabled ? "success" : "warning",
      }),
    ]),
    ui.col({ w: "full", fill: "surface-1", border: "border-weak", borderWidth: 1, radius: 6, pad: 10 }, [
      ui.markdown({ source: String(skill.content || ""), size: "normal", selectable: true }),
    ]),
    footer(ui, [ui.button({ text: "Close", variant: "outline", onPress: () => actions.closeDialog() })]),
  ]);
}

function renderProfileEditDialog(env) {
  const ui = env.ui;
  const state = env.state;
  const actions = env.actions;
  const edit = state.profileEdit || { type: "preferences", saving: false };
  const isWorkflow = edit.type === "workflows";
  const children = [
    ui.dialogHeader({
      title: "Edit Profile Item",
      description: edit.type === "preferences" ? "Preference" : edit.type === "patterns" ? "Pattern" : "Workflow",
    }),
  ];
  if (!isWorkflow) {
    children.push(
      label(ui, "Category"),
      ui.field({
        editor: env.editors.profileCategory,
        placeholder: "Category",
        w: "full",
        size: "small",
      })
    );
  }
  children.push(
    label(ui, "Description"),
    ui.field({
      editor: env.editors.profileDescription,
      placeholder: "Description",
      multiline: true,
      w: "full",
      minH: 80,
    })
  );
  if (isWorkflow) {
    children.push(
      label(ui, "Steps"),
      ui.text("One step per line", { size: 10, color: "text-weaker" }),
      ui.field({
        editor: env.editors.profileSteps,
        placeholder: "Step 1\nStep 2",
        multiline: true,
        w: "full",
        minH: 100,
        lineNumbers: true,
      })
    );
  }
  children.push(
    footer(ui, [
      ui.button({ text: "Cancel", variant: "outline", onPress: () => actions.closeDialog() }),
      ui.button({
        text: "Save Changes",
        variant: "primary",
        loading: !!edit.saving,
        disabled: !!edit.saving,
        onPress: () => actions.saveProfileEdit(),
      }),
    ])
  );
  return ui.col({ w: "full", gap: 10 }, children);
}

function sectionLabel(section) {
  if (section === "preferences") return "Preferences";
  if (section === "patterns") return "Patterns";
  return "Workflows";
}

function shortType(type) {
  if (type === "preferences") return "pref";
  if (type === "patterns") return "pat";
  return "wf";
}

function renderAICleanupDialog(env) {
  const ui = env.ui;
  const state = env.state;
  const actions = env.actions;
  const cleanup = state.cleanup || {};
  const stage = cleanup.stage || "select";
  const profile = state.profile && state.profile.data;
  const data = profile ? normalizeProfileData(profile.profileData) : { preferences: [], patterns: [], workflows: [] };
  const indexed = profileIndexedItems(profile ? profile.profileData : null);
  const byId = new Map(indexed.map((entry) => [entry.id, entry]));

  const children = [];
  if (stage === "loading") {
    children.push(
      ui.dialogHeader({ title: "AI Profile Cleanup", description: "AI is analyzing profile…" }),
      ui.col({ w: "full", pad: 22, gap: 10, align: "center" }, [
        ui.loader({ size: 22 }),
        ui.text("AI is analyzing profile…", { size: 12, color: "text-weak" }),
      ])
    );
    return ui.col({ w: "full", gap: 10 }, children);
  }

  if (stage === "diff") {
    const result = cleanup.result || { changes: {} };
    const changes = result.changes || {};
    const merged = asArray(changes.merged);
    const removed = asArray(changes.removed);
    const kept = asArray(changes.kept);
    const selectedMerged = cleanup.mergedChecked || new Set();
    const selectedRemoved = cleanup.removedChecked || new Set();
    const selectedCount = selectedMerged.size + selectedRemoved.size;
    children.push(
      ui.dialogHeader({
        title: "AI Profile Cleanup",
        description: merged.length + " merge group(s) · " + removed.length + " removal(s) · " + kept.length + " kept",
      })
    );
    children.push(
      ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
        ui.badge({ text: "Merged " + merged.length, variant: "accent" }),
        ui.badge({ text: "Removed " + removed.length, variant: "warning" }),
        ui.badge({ text: "Remaining " + kept.length, variant: "subtle" }),
        ui.spacer(),
        ui.text(selectedCount + "/" + (merged.length + removed.length) + " changes selected", {
          size: 11,
          color: "text-weak",
          mono: true,
        }),
      ])
    );

    children.push(ui.text("Merged (" + merged.length + " groups)", { size: 12, weight: "semibold" }));
    if (merged.length === 0) {
      children.push(ui.text("None", { size: 11, color: "text-weak" }));
    } else {
      merged.forEach((group, index) => {
        const ids = asArray(group && group.ids);
        const checked = selectedMerged.has(index);
        children.push(
          ui.col(
            {
              key: "cleanup-merged-" + index,
              w: "full",
              fill: "surface-1",
              border: "border-weak",
              borderWidth: 1,
              radius: 6,
              pad: 8,
              gap: 4,
            },
            [
              ui.checkbox({
                text: "Merge",
                checked,
                onChange: (ev) => actions.toggleCleanupMerged(index, !!ev.checked),
              }),
              ui.text(String((group && group.result) || "(no description)"), {
                size: 12,
                wrap: true,
                selectable: true,
              }),
              ui.text("IDs: " + ids.join(", "), { size: 10, color: "text-weaker", mono: true, wrap: true }),
            ]
          )
        );
      });
    }

    children.push(ui.text("Removed (" + removed.length + " items)", { size: 12, weight: "semibold" }));
    if (removed.length === 0) {
      children.push(ui.text("None", { size: 11, color: "text-weak" }));
    } else {
      removed.forEach((entry, index) => {
        const id = entry && entry.id;
        const indexedEntry = byId.get(id);
        const desc = indexedEntry && indexedEntry.item && indexedEntry.item.description
          ? String(indexedEntry.item.description)
          : String(id || "Unknown item");
        const checked = selectedRemoved.has(index);
        children.push(
          ui.col(
            {
              key: "cleanup-removed-" + index,
              w: "full",
              fill: "surface-1",
              border: "border-weak",
              borderWidth: 1,
              radius: 6,
              pad: 8,
              gap: 4,
            },
            [
              ui.checkbox({
                text: "Remove",
                checked,
                onChange: (ev) => actions.toggleCleanupRemoved(index, !!ev.checked),
              }),
              ui.text(desc, { size: 12, wrap: true, selectable: true }),
              ui.text("ID: " + String(id || "") + (entry && entry.reason ? " · " + String(entry.reason) : ""), {
                size: 10,
                color: "text-weaker",
                wrap: true,
              }),
            ]
          )
        );
      });
    }

    if (cleanup.error) {
      children.push(
        ui.col(
          { w: "full", fill: "status-danger-bg", border: "status-danger", borderWidth: 1, radius: 6, pad: 8 },
          [ui.text(cleanup.error, { size: 11, color: "status-danger", wrap: true })]
        )
      );
    }

    children.push(
      footer(ui, [
        ui.button({
          text: "Back",
          variant: "outline",
          disabled: !!cleanup.applying,
          onPress: () => actions.backToCleanupSelect(),
        }),
        ui.button({
          text: "Cancel",
          variant: "outline",
          disabled: !!cleanup.applying,
          onPress: () => actions.closeDialog(),
        }),
        ui.button({
          text: "Apply Changes (" + selectedCount + ")",
          variant: "primary",
          loading: !!cleanup.applying,
          disabled: !!cleanup.applying || selectedCount === 0,
          onPress: () => actions.applyAICleanup(),
        }),
      ])
    );
    return ui.col({ w: "full", gap: 10 }, children);
  }

  // select stage
  const selected = cleanup.selected || new Set();
  const allIds = indexed.map((entry) => entry.id);
  children.push(
    ui.dialogHeader({
      title: "AI Profile Cleanup",
      description: "Select items for cleanup analysis",
    })
  );
  children.push(
    ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
      ui.button({
        text: "Select All",
        size: "small",
        variant: "outline",
        onPress: () => actions.selectAllCleanupItems(),
      }),
      ui.button({
        text: "Deselect All",
        size: "small",
        variant: "outline",
        onPress: () => actions.deselectAllCleanupItems(),
      }),
      ui.button({
        text: "Low Freq (≤3)",
        size: "small",
        variant: "outline",
        onPress: () => actions.selectLowFrequencyCleanupItems(),
      }),
      ui.button({
        text: "Same Category Pairs",
        size: "small",
        variant: "outline",
        onPress: () => actions.selectSameCategoryCleanupItems(),
      }),
      ui.spacer(),
      ui.text(selected.size + " selected", { size: 11, color: "text-weak", mono: true }),
    ])
  );

  if (indexed.length === 0) {
    children.push(ui.text("No profile items available to clean up.", { size: 12, color: "text-weak" }));
  } else {
    for (const type of ["preferences", "patterns", "workflows"]) {
      const entries = indexed.filter((entry) => entry.section === type);
      if (entries.length === 0) continue;
      children.push(
        ui.text(sectionLabel(type) + " · " + entries.length + " items", { size: 12, weight: "semibold" })
      );
      for (const entry of entries) {
        const item = entry.item || {};
        const checked = selected.has(entry.id);
        const evidence = evidenceList(item);
        children.push(
          ui.row(
            {
              key: "cleanup-item-" + entry.id,
              w: "full",
              gap: 8,
              align: "start",
              pad: 6,
              radius: 6,
              fill: "surface-1",
              border: "border-weak",
              borderWidth: 1,
            },
            [
              ui.checkbox({
                text: "",
                label: "Select " + entry.id,
                checked,
                onChange: (ev) => actions.toggleCleanupItem(entry.id, !!ev.checked),
              }),
              ui.col({ grow: 1, minW: 0, gap: 2 }, [
                ui.row({ w: "full", gap: 4, wrap: true, align: "center" }, [
                  ui.badge({ text: item.category ? String(item.category) : shortType(type), variant: "accent" }),
                  ui.badge({ text: confidencePercent(item) + "%", variant: "subtle", mono: true }),
                  ui.badge({
                    text: "×" + (Number(item.frequency) || 1),
                    variant: "neutral",
                    mono: true,
                    help: evidence.length ? evidence.join("\n") : undefined,
                  }),
                  ui.text(entry.id, { size: 9, color: "text-weaker", mono: true }),
                ]),
                ui.text(truncate(String(item.description || ""), 180), {
                  size: 11,
                  wrap: true,
                  color: "text-base",
                  selectable: true,
                }),
              ]),
            ]
          )
        );
      }
    }
  }

  if (cleanup.error) {
    children.push(
      ui.col(
        { w: "full", fill: "status-danger-bg", border: "status-danger", borderWidth: 1, radius: 6, pad: 8 },
        [ui.text(cleanup.error, { size: 11, color: "status-danger", wrap: true })]
      )
    );
  }

  children.push(
    footer(ui, [
      ui.button({ text: "Cancel", variant: "outline", onPress: () => actions.closeDialog() }),
      ui.button({
        text: "Analyze Selected",
        variant: "primary",
        disabled: selected.size === 0,
        onPress: () => actions.analyzeAICleanup(),
      }),
    ])
  );
  return ui.col({ w: "full", gap: 10 }, children);
}

function renderMigrationDialog(env) {
  const ui = env.ui;
  const state = env.state;
  const actions = env.actions;
  const migration = state.migration || {};
  const data = migration.data || {};
  const mismatches = asArray(data.shardMismatches);
  const modelData = migration.modelData;
  const modelReady = !!modelData && (modelData.configured || modelData.externalConfigured || modelData.available === false);
  const running = !!migration.running;
  const children = [
    ui.dialogHeader({
      title: "Model dimension mismatch detected!",
      description: migration.message || undefined,
    }),
  ];

  children.push(
    ui.text(migration.message || "", { size: 12, color: "text-weak", wrap: true })
  );

  if (mismatches.length > 0) {
    for (const shard of mismatches) {
      children.push(
        ui.col(
          {
            key: "mismatch-" + String(shard.shardId) + "-" + String(shard.dbPath),
            w: "full",
            fill: "surface-1",
            border: "border-weak",
            borderWidth: 1,
            radius: 6,
            pad: 8,
            gap: 3,
          },
          [
            ui.text("Shard #" + shard.shardId, { size: 11, weight: "semibold", mono: true }),
            ui.text(
              "Stored: " +
                String(shard.storedModel || "unknown") +
                " (" +
                String(shard.storedDimensions || 0) +
                "D), " +
                String(shard.vectorCount || 0) +
                " vectors",
              { size: 11, color: "text-weak", wrap: true }
            ),
            ui.text("Reason: " + String(shard.reason || "unknown"), { size: 10, color: "text-weaker", wrap: true }),
            ui.text(String(shard.dbPath || ""), { size: 10, color: "text-weaker", mono: true, wrap: true, selectable: true }),
          ]
        )
      );
    }
  }

  if (!modelData) {
    children.push(
      ui.row({ w: "full", gap: 8, align: "center" }, [
        ui.loader({ size: 14 }),
        ui.text("Loading model provider settings…", { size: 11, color: "text-weak" }),
      ])
    );
  } else if (modelData.available === false) {
    children.push(
      ui.text(
        "Provider list unavailable (" +
          String(modelData.reason || "unknown reason") +
          "). Set opencodeProvider/opencodeModel in your config file instead.",
        { size: 11, color: "status-warning", wrap: true }
      )
    );
  } else if (!modelReady) {
    children.push(
      ui.col(
        {
          w: "full",
          fill: "status-warning-bg",
          border: "status-warning",
          borderWidth: 1,
          radius: 6,
          pad: 10,
          gap: 8,
        },
        [
          ui.text(
            'Background LLM tasks need an explicit model: "inherit" only works with a live session. Pick a provider and model, then save.',
            { size: 11, color: "text-weak", wrap: true }
          ),
          renderModelSelectors(env, {
            data: modelData,
            providerID: migration.providerID || "",
            modelID: migration.modelID || "",
            disabled: running,
            onProviderChange: (value) => actions.setMigrationProvider(value),
            onModelChange: (value) => actions.setMigrationModel(value),
            onModelPick: () => actions.pickMigrationModel(),
            modelButtonKey: "migration-choose-model",
          }),
          ui.row({ w: "full", justify: "end" }, [
            ui.button({
              text: "Save model",
              size: "small",
              variant: "outline",
              loading: !!migration.modelSaving,
              disabled: !!migration.modelSaving || !migration.providerID || !migration.modelID,
              onPress: () => actions.saveMigrationModel(),
            }),
          ]),
        ]
      )
    );
  } else {
    children.push(
      ui.badge({
        text: "Model configured: " + String(modelData.providerID || "") + " / " + String(modelData.modelID || ""),
        variant: "success",
        mono: true,
      })
    );
  }

  children.push(
    ui.checkbox({
      text: "I understand this operation is irreversible and will affect all stored memories",
      checked: !!migration.confirmed,
      onChange: (ev) => actions.setMigrationConfirmed(!!ev.checked),
    })
  );

  if (migration.error) {
    children.push(
      ui.col(
        { w: "full", fill: "status-danger-bg", border: "status-danger", borderWidth: 1, radius: 6, pad: 8 },
        [ui.text(migration.error, { size: 11, color: "status-danger", wrap: true })]
      )
    );
  }

  const canRun = !!migration.confirmed && modelReady && !running;
  children.push(
    footer(ui, [
      ui.button({
        text: "Close",
        variant: "outline",
        disabled: running,
        onPress: () => actions.closeDialog(),
      }),
      ui.button({
        text: "Fresh Start (Delete All)",
        variant: "danger",
        loading: running && migration.strategy === "fresh-start",
        disabled: !canRun,
        onPress: () => actions.runMigration("fresh-start"),
      }),
      ui.button({
        text: "Re-embed (Preserve Data)",
        variant: "primary",
        loading: running && migration.strategy === "re-embed",
        disabled: !canRun,
        onPress: () => actions.runMigration("re-embed"),
      }),
    ])
  );
  return ui.col({ w: "full", gap: 10 }, children);
}

module.exports = { renderDialog };
