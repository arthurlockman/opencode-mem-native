"use strict";

const Module = require("module");

function flatten(value, out) {
  if (Array.isArray(value)) {
    for (const item of value) flatten(item, out);
  } else if (value !== undefined && value !== null && value !== false) {
    out.push(value);
  }
  return out;
}

function createMockUi() {
  const container = (type) => (props, children) => ({
    type,
    props: props || {},
    children: flatten(children || [], []),
  });
  const leaf = (type) => (props) => ({ type, props: props || {}, children: [] });
  return {
    col: container("col"),
    row: container("row"),
    box: container("box"),
    frame: container("frame"),
    collapsible: container("collapsible"),
    tabs: leaf("tabs"),
    slider: leaf("slider"),
    text: (content, props) => ({ type: "text", content, props: props || {}, children: [] }),
    rich: (items, props) => ({ type: "rich", items, props: props || {}, children: [] }),
    button: leaf("button"),
    iconButton: leaf("iconButton"),
    checkbox: leaf("checkbox"),
    switch: leaf("switch"),
    radio: leaf("radio"),
    field: leaf("field"),
    select: leaf("select"),
    segmented: leaf("segmented"),
    badge: leaf("badge"),
    pill: leaf("pill"),
    icon: (name, props) => ({ type: "icon", name, props: props || {}, children: [] }),
    spacer: leaf("spacer"),
    metric: leaf("metric"),
    loader: leaf("loader"),
    markdown: leaf("markdown"),
    table: leaf("table"),
    dialogHeader: leaf("dialogHeader"),
    divider: leaf("divider"),
    image: leaf("image"),
    tooltip: (props, children) => ({ type: "tooltip", props: props || {}, children: flatten(children || [], []) }),
    progressBar: leaf("progressBar"),
    chart: leaf("chart"),
    hex: (value) => value,
  };
}

function makeSignal() {
  let version = 0;
  const listeners = [];
  return {
    Version: () => version,
    Fire: (...args) => {
      version++;
      for (const listener of listeners.slice()) listener(...args);
    },
    Connect: (fn) => {
      listeners.push(fn);
      return {
        Connected: true,
        Disconnect() {
          const idx = listeners.indexOf(fn);
          if (idx >= 0) listeners.splice(idx, 1);
          this.Connected = false;
        },
      };
    },
    Once(fn) {
      const conn = this.Connect((...args) => {
        conn.Disconnect();
        fn(...args);
      });
      return conn;
    },
    Wait: () => Promise.resolve(),
  };
}

function makeEditor(initial) {
  let text = String(initial || "");
  const changed = makeSignal();
  return {
    Text: () => text,
    SetText: (next) => {
      text = String(next);
      changed.Fire(text);
    },
    Version: () => changed.Version(),
    Changed: changed,
    Submitted: makeSignal(),
    FocusChanged: makeSignal(),
    KeyPressed: makeSignal(),
    Focus() {},
    Blur() {},
    SelectAll() {},
    Focused: () => false,
    Insert(next) {
      text += String(next);
      changed.Fire(text);
    },
    Undo() {},
    Redo() {},
    Selection: () => ({ start: 0, stop: 0 }),
    SetSelection() {},
    SelectionUtf16: () => ({ start: 0, stop: 0 }),
    SetSelectionUtf16: () => true,
  };
}

function createHarness(fetchImpl, options) {
  const opts = options || {};
  const originalLoad = Module._load;
  const ui = createMockUi();
  const plugin = { contract: "1.22", defineWindow: (setup) => ({ setup }) };
  Module._load = function (request) {
    if (request === "@opencode/plugin") return plugin;
    if (request === "@opencode/ui") return ui;
    return originalLoad.apply(this, arguments);
  };

  const modulePath = require.resolve("../gui/init.js");
  delete require.cache[modulePath];

  const pending = [];
  global.task = {
    spawn: (fn, ...args) => {
      const promise = Promise.resolve()
        .then(() => fn(...args))
        .catch((error) => {
          if (opts.onTaskError) opts.onTaskError(error);
          else throw error;
        });
      pending.push(promise);
      return { cancel() {} };
    },
    defer: (fn, ...args) => global.task.spawn(fn, ...args),
    delay: (_seconds, fn, ...args) => global.task.spawn(fn, ...args),
    wait: async () => 0,
  };

  const state = {
    commands: [],
    panels: [],
    dialogs: [],
    titlebars: [],
    editors: [],
    toasts: [],
    dialogLog: [],
    confirmAnswer: opts.confirmAnswer !== undefined ? opts.confirmAnswer : true,
    promptAnswer: opts.promptAnswer !== undefined ? opts.promptAnswer : "New Label",
    selectAnswer: opts.selectAnswer !== undefined ? opts.selectAnswer : "first",
    layoutLog: [],
  };

  const ctx = {
    id: "opencode-mem-explorer",
    half: "window",
    contract: "1.22",
    options: opts.options || {},
    CreateSignal: makeSignal,
    CreateEditor: (initial) => {
      const editor = makeEditor(initial);
      state.editors.push(editor);
      return editor;
    },
    GetService(name) {
      if (name === "Http") {
        return {
          FetchAsync: async (request) => {
            const res = await fetchImpl(request);
            return { headers: {}, json: undefined, ...res };
          },
        };
      }
      if (name === "Layout") {
        return {
          TogglePanel: (...args) => state.layoutLog.push(["togglePanel", ...args]),
          OpenPanel: (...args) => state.layoutLog.push(["openPanel", ...args]),
          ClosePanel: (...args) => state.layoutLog.push(["closePanel", ...args]),
        };
      }
      if (name === "Dialog") {
        return {
          Open: (id, data) => state.dialogLog.push(["open", id, data]),
          Close: () => state.dialogLog.push(["close"]),
          ConfirmAsync: async (spec) => {
            state.dialogLog.push(["confirm", spec]);
            return state.confirmAnswer;
          },
          PromptAsync: async (spec) => {
            state.dialogLog.push(["prompt", spec]);
            return state.promptAnswer;
          },
          SelectAsync: async (spec) => {
            state.dialogLog.push(["select", spec]);
            if (state.selectAnswer === "first") {
              return spec && spec.options && spec.options[0] ? spec.options[0].value : null;
            }
            return state.selectAnswer;
          },
          AlertAsync: async (spec) => {
            state.dialogLog.push(["alert", spec]);
          },
        };
      }
      if (name === "Toast") {
        return {
          Info: (...args) => state.toasts.push(["info", ...args]),
          Success: (...args) => state.toasts.push(["success", ...args]),
          Error: (...args) => state.toasts.push(["error", ...args]),
          Show: (spec) => state.toasts.push(["show", spec]),
        };
      }
      if (name === "Links") {
        return { Open: (link) => { state.dialogLog.push(["link", link]); return true; } };
      }
      throw new Error("Unknown service in harness: " + name);
    },
    AddCommand: (spec) => state.commands.push(spec),
    AddPanel: (spec) => state.panels.push(spec),
    AddTitlebarItem: (spec) => state.titlebars.push(spec),
    AddDialog: (spec) => state.dialogs.push(spec),
    Disposing: makeSignal(),
    FocusChanged: makeSignal(),
  };

  const mod = require(modulePath);
  mod.setup(ctx);
  Module._load = originalLoad;

  const mockView = {
    Memo: (_key, _version, build) => build(),
    Handler: (fn) => fn,
    dark: true,
    reducedMotion: false,
  };

  async function flush(rounds) {
    const count = rounds || 8;
    for (let i = 0; i < count; i++) {
      if (pending.length === 0) break;
      const batch = pending.splice(0);
      await Promise.all(batch);
    }
  }

  function renderPanel(propsOverride) {
    const panel = state.panels[0];
    const props = Object.assign(
      {
        sessionId: "ses_test",
        directory: "/tmp",
        placement: "side",
        active: true,
        width: 600,
        height: 900,
      },
      propsOverride || {}
    );
    return panel.render(mockView, props);
  }

  function renderDialog(id, data) {
    const spec = state.dialogs.find((d) => d.id === id);
    if (!spec) throw new Error("No dialog " + id);
    return spec.render(mockView, { data });
  }

  return {
    state,
    ctx,
    mockView,
    editors: state.editors,
    flush,
    renderPanel,
    renderDialog,
    triggerFocus() {
      const panel = state.panels[0];
      if (panel.onFocus) panel.onFocus();
    },
  };
}

function walk(node, visit) {
  if (!node || typeof node !== "object") return;
  visit(node);
  for (const child of node.children || []) walk(child, visit);
}

function textOf(node) {
  if (!node || typeof node !== "object") return "";
  if (node.type === "text") return String(node.content);
  if (node.type === "button") return String((node.props && node.props.text) || "");
  if (node.type === "badge") return String((node.props && node.props.text) || "");
  if (node.type === "badge" || node.type === "pill") return String((node.props && node.props.text) || "");
  if (node.type === "select") return String((node.props && node.props.placeholder) || "");
  return (node.children || []).map(textOf).join(" ");
}

function findNodes(root, predicate) {
  const out = [];
  walk(root, (node) => {
    if (predicate(node)) out.push(node);
  });
  return out;
}

function findButton(root, text) {
  let matches = findNodes(root, (node) => node.type === "button" && node.props && node.props.text === text);
  if (matches.length === 0) {
    matches = findNodes(
      root,
      (node) =>
        node.type === "button" &&
        node.props &&
        typeof node.props.text === "string" &&
        node.props.text.indexOf(text) === 0
    );
  }
  if (matches.length === 0) throw new Error("Button not found: " + text);
  return matches[0];
}

function findTab(root, label) {
  const matches = findNodes(root, (node) => node.props && node.props.role === "tab" && node.props.label === label);
  if (matches.length === 0) throw new Error("Tab not found: " + label);
  return matches[0];
}

function treeHasText(root, text) {
  return (
    findNodes(root, (node) => {
      if (node.type === "text" && String(node.content).includes(text)) return true;
      if (
        node.props &&
        ((typeof node.props.text === "string" && node.props.text.includes(text)) ||
          (typeof node.props.title === "string" && node.props.title.includes(text)) ||
          (typeof node.props.description === "string" && node.props.description.includes(text)))
      ) {
        return true;
      }
      return false;
    }).length > 0
  );
}

module.exports = {
  createHarness,
  createMockUi,
  walk,
  textOf,
  findNodes,
  findButton,
  findTab,
  treeHasText,
};
