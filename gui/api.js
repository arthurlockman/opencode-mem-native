"use strict";

const { normalizeBaseUrl, parseTokenFromHtml } = require("./util.js");

/**
 * Create an HTTP client for the opencode-mem web API.
 *
 * `fetchImpl` must accept an HttpRequest-shaped object:
 *   { url, method, headers, json?, timeout?, responseType? }
 * and resolve to an HttpResponse-shaped object:
 *   { ok, status, text, json?, error? }
 * On desktop this is wired to the host Http service (`FetchAsync`).
 */
function createMemApi(options) {
  const opts = options || {};
  const fetchImpl = opts.fetch;
  if (typeof fetchImpl !== "function") throw new Error("createMemApi requires a fetch function");

  const baseUrl = normalizeBaseUrl(opts.baseUrl);
  const configuredToken = typeof opts.token === "string" && opts.token ? opts.token : "";
  let token = configuredToken;
  let tokenResolved = !!configuredToken;
  let tokenPromise = null;

  function errorResult(error, status) {
    return { ok: false, error: String(error || "Request failed"), status: status || 0 };
  }

  async function rawFetch(request) {
    try {
      const res = await fetchImpl(request);
      if (!res || typeof res !== "object") {
        return { ok: false, status: 0, text: "", error: "No response from opencode-mem" };
      }
      return res;
    } catch (error) {
      return {
        ok: false,
        status: 0,
        text: "",
        error: error && error.message ? String(error.message) : String(error),
      };
    }
  }

  async function loadToken(force) {
    if (!force && tokenResolved) return token;
    if (!force && tokenPromise) return tokenPromise;
    tokenPromise = (async () => {
      const res = await rawFetch({
        url: baseUrl + "/",
        method: "GET",
        headers: {},
        timeout: 10,
        responseType: "text",
      });
      if (res.ok) {
        const text = typeof res.text === "string" && res.text ? res.text : "";
        const found = parseTokenFromHtml(text);
        if (found) {
          token = found;
          tokenResolved = true;
          return token;
        }
        // No token embedded: keep going with whatever we have; the request
        // may still succeed against an unauthenticated/older server.
        token = "";
        tokenResolved = true;
        return token;
      }
      token = configuredToken;
      tokenResolved = !!configuredToken;
      return token;
    })();
    try {
      return await tokenPromise;
    } finally {
      tokenPromise = null;
    }
  }

  function decodeBody(res) {
    if (res && res.json !== undefined && res.json !== null) return res.json;
    const text = res && typeof res.text === "string" ? res.text : "";
    if (!text) return undefined;
    try {
      return JSON.parse(text);
    } catch (_) {
      return undefined;
    }
  }

  async function requestOnce(method, path, body, requestOptions) {
    const reqOpts = requestOptions || {};
    const tok = await loadToken(false);
    const headers = { "x-opencode-mem-token": tok };
    const req = {
      url: baseUrl + path,
      method: method || "GET",
      headers,
      timeout: reqOpts.timeout || 30,
    };
    if (body !== undefined) req.json = body;
    const res = await rawFetch(req);
    const parsed = decodeBody(res);
    return { res, parsed };
  }

  async function request(method, path, body, requestOptions) {
    let { res, parsed } = await requestOnce(method, path, body, requestOptions);
    if (res.status === 401 && !configuredToken) {
      const refreshed = await loadToken(true);
      if (refreshed) {
        const retry = await requestOnce(method, path, body, requestOptions);
        res = retry.res;
        parsed = retry.parsed;
      }
    }
    if (res.status === 0 || res.error) {
      return errorResult(
        res.error || "Could not connect to opencode-mem at " + baseUrl + ". Is the web UI running?",
        0
      );
    }
    if (parsed && typeof parsed === "object" && parsed.success === false) {
      return errorResult(parsed.error || parsed.message || "Request failed", res.status);
    }
    if (!res.ok) {
      const message =
        (parsed && typeof parsed === "object" && (parsed.error || parsed.message)) ||
        res.error ||
        "HTTP " + res.status;
      return errorResult(message, res.status);
    }
    if (parsed && typeof parsed === "object" && Object.prototype.hasOwnProperty.call(parsed, "data")) {
      return { ok: true, data: parsed.data, status: res.status };
    }
    return { ok: true, data: parsed, status: res.status };
  }

  function q(value) {
    return encodeURIComponent(String(value));
  }

  const api = {
    baseUrl,
    request,
    token: () => token,

    health() {
      return request("GET", "/api/v2/health");
    },

    getTags() {
      return request("GET", "/api/v2/tags");
    },
    renameTag(containerTag, displayName) {
      return request("PUT", "/api/v2/tags", { containerTag, displayName });
    },

    listMemories(params) {
      const p = params || {};
      const page = p.page || 1;
      const pageSize = p.pageSize || 20;
      const tags = Array.isArray(p.tags) ? p.tags : p.tags ? [p.tags] : [];
      let path = "/api/v2/memories?page=" + page + "&pageSize=" + pageSize + "&includePrompts=true";
      for (const tag of tags) path += "&tag=" + q(tag);
      return request("GET", path);
    },
    searchMemories(params) {
      const p = params || {};
      const page = p.page || 1;
      const pageSize = p.pageSize || 20;
      const tags = Array.isArray(p.tags) ? p.tags : p.tags ? [p.tags] : [];
      let path = "/api/v2/search?q=" + q(p.query || "") + "&page=" + page + "&pageSize=" + pageSize;
      for (const tag of tags) path += "&tag=" + q(tag);
      return request("GET", path);
    },
    getMemory(id) {
      return request("GET", "/api/v2/memories/" + q(id));
    },
    addMemory(payload) {
      return request("POST", "/api/v2/memories", payload, { timeout: 120 });
    },
    updateMemory(id, payload) {
      return request("PUT", "/api/v2/memories/" + q(id), payload, { timeout: 120 });
    },
    deleteMemory(id, cascade) {
      return request("DELETE", "/api/v2/memories/" + q(id) + (cascade ? "?cascade=true" : ""));
    },
    deletePrompt(id, cascade) {
      return request("DELETE", "/api/v2/prompts/" + q(id) + (cascade ? "?cascade=true" : ""));
    },
    bulkDeleteMemories(ids, cascade) {
      return request(
        "POST",
        "/api/v2/memories/bulk-delete",
        { ids: ids || [], cascade: cascade !== false },
        { timeout: 120 }
      );
    },
    bulkDeletePrompts(ids, cascade) {
      return request(
        "POST",
        "/api/v2/prompts/bulk-delete",
        { ids: ids || [], cascade: cascade !== false },
        { timeout: 120 }
      );
    },
    pinMemory(id) {
      return request("POST", "/api/v2/memories/" + q(id) + "/pin");
    },
    unpinMemory(id) {
      return request("POST", "/api/v2/memories/" + q(id) + "/unpin");
    },

    listTrash(limit) {
      return request("GET", "/api/v2/memories/trash" + (limit ? "?limit=" + limit : ""));
    },
    restoreMemory(id) {
      return request("POST", "/api/v2/memories/" + q(id) + "/restore");
    },

    runCleanup() {
      return request("POST", "/api/v2/cleanup", undefined, { timeout: 180 });
    },
    runDeduplication() {
      return request("POST", "/api/v2/deduplicate", undefined, { timeout: 180 });
    },
    runDreaming() {
      return request("POST", "/api/v2/dreaming/run", undefined, { timeout: 300 });
    },
    detectMigration() {
      return request("GET", "/api/v2/migration/detect");
    },
    runMigration(strategy) {
      return request("POST", "/api/v2/migration/run", { strategy }, { timeout: 600 });
    },

    getStats() {
      return request("GET", "/api/v2/stats");
    },

    getMarkdownStatus() {
      return request("GET", "/api/v2/markdown/status");
    },
    reindexMarkdown() {
      return request("POST", "/api/v2/markdown/reindex", undefined, { timeout: 180 });
    },

    getUserProfile(userId) {
      const suffix = userId ? "?userId=" + q(userId) : "";
      return request("GET", "/api/v2/user-profile" + suffix);
    },
    refreshProfile() {
      return request("POST", "/api/v2/user-profile/refresh", {}, { timeout: 120 });
    },
    getProfileChangelog(profileId, limit) {
      return request(
        "GET",
        "/api/v2/user-profile/changelog?profileId=" +
          q(profileId) +
          "&limit=" +
          (limit || 10)
      );
    },
    updateProfileItem(payload) {
      return request("PATCH", "/api/v2/user-profile/item", payload);
    },
    runAICleanup(payload) {
      return request("POST", "/api/v2/user-profile/ai-cleanup", payload || {}, { timeout: 630 });
    },
    applyAICleanup(payload) {
      return request("POST", "/api/v2/user-profile/ai-cleanup/apply", payload || {}, {
        timeout: 120,
      });
    },

    getModelProvider() {
      return request("GET", "/api/v2/config/model-provider");
    },
    setModelProvider(payload) {
      return request("PUT", "/api/v2/config/model-provider", payload);
    },

    listSkills() {
      return request("GET", "/api/v2/skills");
    },
    createSkill(payload) {
      return request("POST", "/api/v2/skills", payload);
    },
    updateSkill(id, payload) {
      return request("PUT", "/api/v2/skills/" + q(id), payload);
    },
    deleteSkill(id) {
      return request("DELETE", "/api/v2/skills/" + q(id));
    },
  };

  return api;
}

module.exports = { createMemApi };
