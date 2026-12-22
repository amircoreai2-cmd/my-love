// Test double for @supabase/supabase-js, served to the app instead of the CDN file.
// All data lives in the Node test process (window.__rpc); the page only talks to it.
// This checks the app's UI logic. Database security is covered by tests/db.
const user = JSON.parse(localStorage.getItem("mock.user") || "null");
const handlers = [];            // postgres_changes listeners of this page
const presenceCbs = new Map();  // topic -> sync callbacks
const presenceState = new Map();// topic -> { key: [meta] }

window.__push = (ev) => {
  if (ev.kind === "pg") {
    for (const h of handlers) {
      if (h.table !== ev.table) continue;
      if (h.event !== "*" && h.event !== ev.eventType) continue;
      if (h.couple && ev.couple_id && h.couple !== ev.couple_id) continue;
      h.cb({ eventType: ev.eventType, new: ev.new, old: ev.old });
    }
  } else if (ev.kind === "presence") {
    presenceState.set(ev.topic, ev.state);
    (presenceCbs.get(ev.topic) || []).forEach(cb => cb());
  }
};

class Query {
  constructor(table) { this.q = { table, filters: [], action: "select" }; }
  select(cols) { if (this.q.action === "select") this.q.cols = cols || ""; else this.q.returning = true; return this; }
  insert(row) { this.q.action = "insert"; this.q.row = row; return this; }
  update(row) { this.q.action = "update"; this.q.row = row; return this; }
  upsert(rows, opts) { this.q.action = "upsert"; this.q.row = rows; this.q.opts = opts; return this; }
  eq(col, val) { this.q.filters.push(["eq", col, val]); return this; }
  in(col, val) { this.q.filters.push(["in", col, val]); return this; }
  lt(col, val) { this.q.filters.push(["lt", col, val]); return this; }
  gt(col, val) { this.q.filters.push(["gt", col, val]); return this; }
  order(col, o) { this.q.order = [col, o?.ascending !== false]; return this; }
  limit(n) { this.q.limit = n; return this; }
  range(a, b) { this.q.range = [a, b]; return this; }
  single() { this.q.single = true; return this; }
  maybeSingle() { this.q.maybe = true; return this; }
  then(res, rej) { return window.__rpc(JSON.stringify({ type: "query", q: this.q })).then(r => { const o = JSON.parse(r); return o.error ? { data: null, error: { message: o.error } } : { data: o.data, error: null }; }).then(res, rej); }
}

class Channel {
  constructor(name, opts) { this.name = name; this.opts = opts || {}; }
  on(type, filter, cb) {
    if (type === "postgres_changes") {
      const m = /couple_id=eq\.(.+)/.exec(filter.filter || "");
      handlers.push({ table: filter.table, event: filter.event, couple: m && m[1], cb });
    } else if (type === "presence") {
      const arr = presenceCbs.get(this.name) || []; arr.push(cb); presenceCbs.set(this.name, arr);
    }
    return this;
  }
  subscribe(cb) { setTimeout(() => cb && cb("SUBSCRIBED"), 0); return this; }
  presenceState() { return presenceState.get(this.name) || {}; }
  async track(meta) { await window.__rpc(JSON.stringify({ type: "track", topic: this.name, key: this.opts?.config?.presence?.key, meta, private: !!this.opts?.config?.private })); return "ok"; }
}

export function createClient() {
  const listeners = [];
  const session = user ? { user: { id: user.id, email: user.email }, access_token: "test-token" } : null;
  return {
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: (cb) => { listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      signOut: async () => { const cur = localStorage.getItem("mock.user"); if (cur) localStorage.setItem("mock.user.last", cur); localStorage.removeItem("mock.user"); listeners.forEach(cb => cb("SIGNED_OUT", null)); },
      signInWithPassword: async ({ password }) => {
        if (password !== "old-pass-123") return { error: { message: "Invalid login credentials" } };
        const last = localStorage.getItem("mock.user.last") || localStorage.getItem("mock.user");
        if (last && !localStorage.getItem("mock.user")) { localStorage.setItem("mock.user", last); const u = JSON.parse(last); listeners.forEach(cb => cb("SIGNED_IN", { user: { id: u.id, email: u.email }, access_token: "test-token" })); }
        return { error: null };
      },
      updateUser: async (attrs, opts) => { await window.__rpc(JSON.stringify({ type: "auth_update", attrs, opts })); return { data: { user: {} }, error: null }; },
      signUp: async () => ({ data: {}, error: null })
    },
    from: (t) => new Query(t),
    rpc: async (name) => { const o = JSON.parse(await window.__rpc(JSON.stringify({ type: "rpc", name }))); return o.error ? { data: null, error: { message: o.error } } : { data: o.data, error: null }; },
    channel: (name, opts) => new Channel(name, opts),
    removeChannel: (ch) => { presenceCbs.delete(ch.name); window.__rpc(JSON.stringify({ type: "leave", topic: ch.name, key: ch.opts?.config?.presence?.key })); },
    storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" }, error: null }), createSignedUrls: async (paths) => { window.__batch = (window.__batch || 0) + 1; return { data: paths.map(path => ({ path, signedUrl: "data:image/gif;base64,R0lGODlhAQABAAAAACw=", error: null })), error: null }; }, upload: async (path, blob, opts) => { await window.__rpc(JSON.stringify({ type: "upload", path, size: blob.size, contentType: opts?.contentType })); return { error: null }; } }) }
  };
}
