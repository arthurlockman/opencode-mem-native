"use strict";

const MEMORY_TYPES = [
  "",
  "feature",
  "bug-fix",
  "refactor",
  "architecture",
  "rule",
  "documentation",
  "discussion",
  "analysis",
  "configuration",
];

const TYPE_LABELS = {
  "": "other",
  feature: "feature",
  "bug-fix": "bug-fix",
  refactor: "refactor",
  architecture: "architecture",
  rule: "rule",
  documentation: "documentation",
  discussion: "discussion",
  analysis: "analysis",
  configuration: "configuration",
};

const SKILL_ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function normalizeBaseUrl(input) {
  let url = String(input || "http://127.0.0.1:4747").trim();
  if (!/^https?:\/\//i.test(url)) url = "http://" + url;
  return url.replace(/\/+$/, "");
}

function parseTokenFromHtml(html) {
  const text = String(html || "");
  const match = text.match(/window\.__OPENCODE_MEM_TOKEN__\s*=\s*["']([^"']*)["']/);
  return match ? match[1] : "";
}

function slugifySkillName(name) {
  const slug = String(name || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "");
  return SKILL_ID_RE.test(slug) ? slug : "";
}

function makeSkillId(name, existingIds) {
  const existing = new Set(existingIds || []);
  const base = slugifySkillName(name) || "skill";
  if (!existing.has(base)) return base;
  for (let i = 2; i < 10000; i++) {
    const suffix = "-" + i;
    const maxBase = Math.max(1, 64 - suffix.length);
    const candidate = base.slice(0, maxBase).replace(/-+$/g, "") + suffix;
    if (SKILL_ID_RE.test(candidate) && !existing.has(candidate)) return candidate;
  }
  return ("skill-" + Date.now().toString(36)).slice(0, 64);
}

function splitTags(text) {
  return String(text || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function pad2(n) {
  return n < 10 ? "0" + n : String(n);
}

function fmtDate(value) {
  if (value === null || value === undefined || value === "") return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
}

function fmtDateTime(value) {
  if (value === null || value === undefined || value === "") return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return (
    d.getFullYear() +
    "-" +
    pad2(d.getMonth() + 1) +
    "-" +
    pad2(d.getDate()) +
    " " +
    pad2(d.getHours()) +
    ":" +
    pad2(d.getMinutes())
  );
}

function safeJsonParse(value) {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch (_) {
    return null;
  }
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function normalizeProfileData(profileData) {
  let data = profileData;
  if (typeof data === "string") data = safeJsonParse(data);
  if (!data || typeof data !== "object") data = {};
  return {
    preferences: asArray(data.preferences).filter((item) => item && typeof item === "object"),
    patterns: asArray(data.patterns).filter((item) => item && typeof item === "object"),
    workflows: asArray(data.workflows).filter((item) => item && typeof item === "object"),
  };
}

function profileIndexedItems(profileData) {
  const data = normalizeProfileData(profileData);
  const out = [];
  data.preferences.forEach((item, index) => {
    out.push({ id: "pref_" + index, section: "preferences", type: "pref", index, item });
  });
  data.patterns.forEach((item, index) => {
    out.push({ id: "pat_" + index, section: "patterns", type: "pat", index, item });
  });
  data.workflows.forEach((item, index) => {
    out.push({ id: "wf_" + index, section: "workflows", type: "wf", index, item });
  });
  return out;
}

function lowFrequencyProfileIds(indexedItems) {
  const ids = new Set();
  for (const entry of indexedItems || []) {
    if ((Number(entry.item.frequency) || 0) <= 3) ids.add(entry.id);
  }
  return ids;
}

function sameCategoryProfileIds(indexedItems) {
  const groups = new Map();
  for (const entry of indexedItems || []) {
    const category = String(entry.item.category || "").trim().toLowerCase();
    if (!category) continue;
    const key = entry.section + "::" + category;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry.id);
  }
  const ids = new Set();
  for (const group of groups.values()) {
    if (group.length >= 2) {
      for (const id of group) ids.add(id);
    }
  }
  return ids;
}

function evidenceList(item) {
  const evidence = item && item.evidence;
  if (!evidence) return [];
  if (Array.isArray(evidence)) return evidence.map(String);
  if (typeof evidence === "string") {
    return evidence
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function confidencePercent(item) {
  const value = Math.round(((Number(item && item.confidence) || 0) * 1000) / 10) / 10;
  return String(value);
}

function buildMemoryGroups(items) {
  const list = asArray(items);
  const out = [];
  const consumed = new Set();
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || consumed.has(item.id)) continue;
    if (item.type === "memory" && item.linkedPromptId) {
      let promptIndex = -1;
      for (let j = i + 1; j < list.length; j++) {
        const candidate = list[j];
        if (
          candidate &&
          candidate.type === "prompt" &&
          !consumed.has(candidate.id) &&
          (candidate.id === item.linkedPromptId || candidate.linkedMemoryId === item.id)
        ) {
          promptIndex = j;
          break;
        }
      }
      if (promptIndex >= 0) {
        const prompt = list[promptIndex];
        consumed.add(item.id);
        consumed.add(prompt.id);
        out.push({ kind: "pair", key: "pair-" + item.id, memory: item, prompt });
        continue;
      }
    }
    consumed.add(item.id);
    if (item.type === "prompt") out.push({ kind: "prompt", key: "prompt-" + item.id, item });
    else out.push({ kind: "memory", key: "memory-" + item.id, item });
  }
  return out;
}

function truncate(text, max) {
  const str = String(text || "");
  if (str.length <= max) return str;
  return str.slice(0, Math.max(0, max - 1)) + "…";
}

function uniqueModels(models) {
  const seen = new Set();
  const out = [];
  for (const model of asArray(models)) {
    const id = String((model && model.id) || "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: String((model && model.name) || id) });
  }
  return out;
}

function prettyError(error) {
  if (!error) return "Request failed";
  if (typeof error === "string") return error;
  if (error.message) return String(error.message);
  try {
    return JSON.stringify(error);
  } catch (_) {
    return String(error);
  }
}

module.exports = {
  MEMORY_TYPES,
  TYPE_LABELS,
  normalizeBaseUrl,
  parseTokenFromHtml,
  slugifySkillName,
  makeSkillId,
  splitTags,
  fmtDate,
  fmtDateTime,
  safeJsonParse,
  asArray,
  normalizeProfileData,
  profileIndexedItems,
  lowFrequencyProfileIds,
  sameCategoryProfileIds,
  evidenceList,
  confidencePercent,
  buildMemoryGroups,
  truncate,
  uniqueModels,
  prettyError,
};
