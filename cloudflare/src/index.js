const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const fail = (message, status = 400) => json({ error: message }, status);
const id = () => crypto.randomUUID();
const enc = new TextEncoder();
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = (value) => Uint8Array.from(atob(value), c => c.charCodeAt(0));
const sha256 = async (value) => b64(await crypto.subtle.digest("SHA-256", enc.encode(value)));
async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: unb64(salt), iterations: 100000, hash: "SHA-256" }, key, 256));
}
function cors(request, response) {
  const origin = request.headers.get("Origin");
  const headers = new Headers(response.headers);
  if (origin === "https://juwon150415-oss.github.io") {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
    headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  }
  return new Response(response.body, { status: response.status, headers });
}
async function body(request) {
  try { return await request.json(); } catch { return null; }
}
async function auth(request, env) {
  const raw = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!raw) return null;
  return env.DB.prepare(`SELECT users.id, users.username, users.role FROM sessions
    JOIN users ON users.id=sessions.user_id
    WHERE sessions.token_hash=? AND sessions.expires_at > datetime('now') AND users.disabled=0`)
    .bind(await sha256(raw)).first();
}
async function requireUser(request, env) {
  return await auth(request, env);
}
async function allowed(env, user, title, action) {
  // Server roles are the only unconditional ACL bypass.
  if (user.role === "admin" || user.role === "developer") return true;
  const setting = await env.DB.prepare("SELECT setting_value FROM wiki_settings WHERE setting_key='acl'").first();
  if (setting?.setting_value) {
    let state;
    try { state = JSON.parse(setting.setting_value); } catch { state = null; }
    if (state) {
      const username = String(user.username || "");
      const accountKey = Object.keys(state.users || {}).find(k => k.toLowerCase() === username.toLowerCase());
      const account = accountKey ? state.users[accountKey] || {} : {};
      const permissions = new Set(account.permissions || []);
      for (const group of Object.values(state.groups || {})) {
        if ((group.members || []).some(name => String(name).toLowerCase() === username.toLowerCase()))
          for (const permission of (group.permissions || [])) permissions.add(permission);
      }
      if (permissions.has("admin") || permissions.has("developer")) return true;
      const ns = title.includes(":") ? title.split(":")[0] : "일반";
      const subjectMatches = (subject) => {
        if (subject === "any") return true;
        if (subject === "member") return user.role === "member";
        if (subject === "contributor") return !!account.contributed;
        if (subject === "mobile_verified_member" || subject === "auto_verified_member")
          return (account.flags || []).includes(subject);
        if (subject === "member_signup_15days_ago" && account.createdAt)
          return Date.now() - Date.parse(account.createdAt) >= 15 * 86400000;
        if (subject.startsWith("user:"))
          return subject.slice(5).toLowerCase() === username.toLowerCase();
        if (subject.startsWith("group:"))
          return (state.groups?.[subject.slice(6)]?.members || []).some(name => String(name).toLowerCase() === username.toLowerCase());
        if (subject.startsWith("perm:")) return permissions.has(subject.slice(5));
        if (subject === "match_username_and_document_title")
          return String(title).replace(/^사용자:/, "").toLowerCase() === username.toLowerCase();
        return false;
      };
      const matching = (rules) => (Array.isArray(rules) ? rules : []).filter(rule => subjectMatches(String(rule.subject || "")));
      const docMatches = matching(state.docRules?.[title]?.[action]);
      const namespaceMatches = matching(state.nsRules?.[ns]?.[action]);
      // A matching deny always wins, so a broader allow cannot cancel a prohibition.
      if ([...docMatches, ...namespaceMatches].some(rule => rule.effect === "deny")) return false;
      if (docMatches.some(rule => rule.effect === "allow")) return true;
      if (namespaceMatches.some(rule => rule.effect === "allow")) return true;
      return true;
    }
  }
  const rows = await env.DB.prepare(`SELECT subject_type,subject_value,effect FROM acl_rules
    WHERE scope='document' AND target IN (?, '*') AND action=?
    ORDER BY CASE WHEN target=? THEN 0 ELSE 1 END, priority ASC, id ASC`)
    .bind(title, action, title).all();
  for (const rule of rows.results || []) {
    let match = rule.subject_type === "any";
    if (rule.subject_type === "user") match = rule.subject_value.toLowerCase() === user.username.toLowerCase();
    if (rule.subject_type === "group") {
      const group = await env.DB.prepare("SELECT members_json FROM acl_groups WHERE name=?").bind(rule.subject_value).first();
      if (group) { try { match = JSON.parse(group.members_json).some(name => String(name).toLowerCase() === user.username.toLowerCase()); } catch {} }
    }
    if (match && rule.effect === "deny") return false;
    if (match && rule.effect === "allow") return true;
  }
  return true;
}
async function route(request, env) {
  const url = new URL(request.url), path = url.pathname.replace(/\/+$/, "") || "/";
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (path === "/api/health" && request.method === "GET") return json({ ok: true, service: "Chris_seed API", storage: "Cloudflare D1", version: 2 });

  if (path === "/api/setup/admin" && request.method === "POST") {
    if (!env.ADMIN_SETUP_TOKEN) return fail("관리자 초기 설정 토큰이 서버에 설정되지 않았습니다.", 503);
    const data = await body(request);
    if (!data || data.setupToken !== env.ADMIN_SETUP_TOKEN) return fail("초기 설정 토큰이 올바르지 않습니다.", 403);
    if (typeof data.password !== "string" || data.password.length < 12) return fail("관리자 비밀번호는 12자 이상이어야 합니다.");
    const admins = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role IN ('admin','developer') AND disabled=0").first();
    if (admins.n !== 0) return fail("최고 관리자 계정이 이미 설정되어 있습니다.", 409);
    const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await passwordHash(data.password, salt);
    const existing = await env.DB.prepare("SELECT id FROM users WHERE username='관리자' COLLATE NOCASE").first();
    if (existing) {
      await env.DB.batch([
        env.DB.prepare("UPDATE users SET password_salt=?,password_hash=?,role='admin',disabled=0 WHERE id=?").bind(salt, hash, existing.id),
        env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(existing.id)
      ]);
      return json({ ok: true, message: "기존 관리자 계정을 서버 최고 관리자로 전환했습니다. 초기 설정 토큰은 폐기하세요." });
    }
    await env.DB.prepare("INSERT INTO users(id,username,password_salt,password_hash,role) VALUES(?,?,?,?, 'admin')")
      .bind(id(), "관리자", salt, hash).run();
    return json({ ok: true, message: "관리자 계정이 생성되었습니다. 초기 설정 토큰은 폐기하세요." }, 201);
  }

  if (path === "/api/auth/register" && request.method === "POST") {
    const data = await body(request);
    if (!data || !/^[가-힣A-Za-z0-9._-]{2,20}$/.test(data.username || "") || typeof data.password !== "string" || data.password.length < 8)
      return fail("아이디 형식 또는 비밀번호(8자 이상)를 확인해 주세요.");
    if (data.username.toLowerCase() === "관리자")
      return fail("관리자 계정은 별도 최고 관리자 초기 설정으로 생성해야 합니다.", 403);
    const salt = b64(crypto.getRandomValues(new Uint8Array(16))), hash = await passwordHash(data.password, salt);
    try {
      await env.DB.prepare("INSERT INTO users(id,username,password_salt,password_hash) VALUES(?,?,?,?)")
        .bind(id(), data.username, salt, hash).run();
    } catch { return fail("이미 사용 중인 아이디입니다.", 409); }
    return json({ ok: true }, 201);
  }

  if (path === "/api/auth/login" && request.method === "POST") {
    const data = await body(request);
    if (!data) return fail("잘못된 요청입니다.");
    const user = await env.DB.prepare("SELECT * FROM users WHERE username=? COLLATE NOCASE AND disabled=0").bind(data.username || "").first();
    if (!user || await passwordHash(data.password || "", user.password_salt) !== user.password_hash) return fail("아이디 또는 비밀번호가 올바르지 않습니다.", 401);
    const token = b64(crypto.getRandomValues(new Uint8Array(32)));
    const days = Math.max(1, Math.min(30, Number(env.SESSION_DAYS || 7)));
    await env.DB.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,datetime('now',?))")
      .bind(await sha256(token), user.id, `+${days} days`).run();
    return json({ token, user: { id: user.id, username: user.username, role: user.role } });
  }

  if (path === "/api/auth/status" && request.method === "GET") {
    const admins = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role IN ('admin','developer') AND disabled=0").first();
    const users = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE disabled=0").first();
    return json({ needsAdminSetup: admins.n === 0, userCount: users.n });
  }

  if (path === "/api/auth/me" && request.method === "GET") {
    const user = await requireUser(request, env);
    return user ? json({ user }) : fail("로그인이 필요합니다.", 401);
  }

  const user = await requireUser(request, env);
  if (!user) return fail("로그인이 필요합니다.", 401);

  if (path === "/api/settings/acl" && request.method === "GET") {
    const row = await env.DB.prepare("SELECT setting_value FROM wiki_settings WHERE setting_key='acl'").first();
    return json({ acl: row ? JSON.parse(row.setting_value) : null });
  }
  if (path === "/api/settings/acl" && request.method === "PUT") {
    const data = await body(request);
    if (!data || !data.acl || typeof data.acl !== "object" || Array.isArray(data.acl))
      return fail("ACL 데이터가 올바르지 않습니다.");
    const isServerAdmin = ['admin','developer'].includes(user.role);
    const existingRow = await env.DB.prepare("SELECT setting_value FROM wiki_settings WHERE setting_key='acl'").first();
    let existing = {};
    try { existing = existingRow?.setting_value ? JSON.parse(existingRow.setting_value) : {}; } catch {}
    if (!isServerAdmin) {
      const account = existing.users?.[user.username] || {};
      const permissions = new Set(account.permissions || []);
      for (const group of Object.values(existing.groups || {})) {
        if ((group.members || []).includes(user.username))
          for (const permission of (group.permissions || [])) permissions.add(permission);
      }
      if (!permissions.has("nsacl") && !permissions.has("admin") && !permissions.has("developer"))
        return fail("ACL 규칙을 수정하려면 nsacl 권한이 필요합니다.", 403);
      // nsacl members may edit access rules only; account roles and groups remain server-controlled.
      data.acl = {
        ...existing,
        docRules: data.acl.docRules && typeof data.acl.docRules === "object" ? data.acl.docRules : (existing.docRules || {}),
        nsRules: data.acl.nsRules && typeof data.acl.nsRules === "object" ? data.acl.nsRules : (existing.nsRules || {})
      };
    }
    await env.DB.prepare("INSERT INTO wiki_settings(setting_key,setting_value,updated_at) VALUES('acl',?,CURRENT_TIMESTAMP) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP")
      .bind(JSON.stringify(data.acl)).run();
    return json({ ok: true });
  }

  if (path === "/api/users" && request.method === "GET") {
    if (!['admin','developer'].includes(user.role)) return fail("사용자 목록은 최고 관리자만 볼 수 있습니다.", 403);
    const rows = await env.DB.prepare("SELECT username,role,created_at,disabled FROM users ORDER BY username").all();
    return json({ users: rows.results || [] });
  }

  if (path === "/api/documents" && request.method === "GET") {
    const q = (url.searchParams.get("q") || "").slice(0, 100);
    const includeContent = url.searchParams.get("includeContent") === "1";
    const query = includeContent
      ? "SELECT title,namespace,content,updated_by,updated_at,revision FROM documents WHERE title LIKE ? ORDER BY title LIMIT 1000"
      : "SELECT title,namespace,updated_by,updated_at,revision FROM documents WHERE title LIKE ? ORDER BY title LIMIT 1000";
    const rows = await env.DB.prepare(query).bind(`%${q}%`).all();
    const visible = [];
    for (const item of (rows.results || [])) if (await allowed(env, user, item.title, "read")) visible.push(item);
    return json({ documents: visible });
  }
  const revisionMatch = path.match(/^\/api\/documents\/(.+)\/revisions$/);
  if (revisionMatch && request.method === "GET") {
    const title = decodeURIComponent(revisionMatch[1]).slice(0, 200);
    if (!(await allowed(env, user, title, "history"))) return fail("문서 역사를 열람할 권한이 없습니다.", 403);
    const rows = await env.DB.prepare("SELECT r.revision,r.content,r.summary,r.created_at,u.username AS editor FROM revisions r JOIN users u ON u.id=r.editor_id WHERE r.title=? ORDER BY r.revision DESC LIMIT 100").bind(title).all();
    return json({ revisions: rows.results || [] });
  }
  if (path.startsWith("/api/documents/")) {
    const title = decodeURIComponent(path.slice("/api/documents/".length)).slice(0, 200);
    if (!title) return fail("문서명이 필요합니다.");
    if (request.method === "GET") {
      if (!(await allowed(env, user, title, "read"))) return fail("문서를 읽을 권한이 없습니다.", 403);
      const doc = await env.DB.prepare("SELECT title,namespace,content,created_by,updated_by,created_at,updated_at,revision FROM documents WHERE title=?").bind(title).first();
      return doc ? json({ document: doc }) : fail("문서를 찾을 수 없습니다.", 404);
    }
    if (request.method === "PUT") {
      const data = await body(request);
      if (!data || typeof data.content !== "string" || data.content.length > 500000) return fail("문서 내용이 없거나 너무 깁니다.");
      const old = await env.DB.prepare("SELECT revision,created_by,content FROM documents WHERE title=?").bind(title).first();
      if (!(await allowed(env, user, title, old ? "edit" : "create"))) return fail(old ? "문서를 편집할 권한이 없습니다." : "문서를 생성할 권한이 없습니다.", 403);
      if (data.expectedRevision !== undefined && Number(data.expectedRevision) !== (old?.revision || 0))
        return json({ error: "문서가 다른 기기에서 먼저 수정되었습니다. 최신 문서를 다시 불러와 주세요.", conflict: true, currentRevision: old?.revision || 0 }, 409);
      const revision = (old?.revision || 0) + 1;
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO documents(title,namespace,content,created_by,updated_by,revision)
          VALUES(?,?,?,?,?,?) ON CONFLICT(title) DO UPDATE SET content=excluded.content,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP,revision=excluded.revision`)
          .bind(title, title.includes(":") ? title.split(":")[0] : "", data.content, old?.created_by || user.id, user.id, revision),
        env.DB.prepare("INSERT INTO revisions(title,revision,content,summary,editor_id) VALUES(?,?,?,?,?)")
          .bind(title, revision, data.content, String(data.summary || "").slice(0, 200), user.id)
      ]);
      return json({ ok: true, revision });
    }
    if (request.method === "DELETE") {
      if (!(await allowed(env, user, title, "delete"))) return fail("문서를 삭제할 권한이 없습니다.", 403);
      const existing = await env.DB.prepare("SELECT title FROM documents WHERE title=?").bind(title).first();
      if (!existing) return fail("문서를 찾을 수 없습니다.", 404);
      await env.DB.batch([
        env.DB.prepare("DELETE FROM revisions WHERE title=?").bind(title),
        env.DB.prepare("DELETE FROM documents WHERE title=?").bind(title)
      ]);
      return json({ ok: true });
    }
  }

  if (path === "/api/discussions" && request.method === "GET") {
    const rows = await env.DB.prepare("SELECT d.*,u.username AS author FROM discussions d JOIN users u ON u.id=d.created_by ORDER BY d.updated_at DESC LIMIT 100").all();
    const visible = [];
    for (const thread of (rows.results || [])) if (!thread.document_title || await allowed(env, user, thread.document_title, "discuss")) visible.push(thread);
    return json({ discussions: visible });
  }
  if (path === "/api/discussions" && request.method === "POST") {
    const data = await body(request);
    if (!data || !String(data.title || "").trim() || !String(data.content || "").trim()) return fail("토론 제목과 첫 글을 입력해 주세요.");
    if (data.documentTitle && !(await allowed(env, user, String(data.documentTitle), "discuss"))) return fail("이 문서의 토론 권한이 없습니다.", 403);
    const did = id();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO discussions(id,title,document_title,created_by) VALUES(?,?,?,?)").bind(did, String(data.title).slice(0,160), data.documentTitle || null, user.id),
      env.DB.prepare("INSERT INTO discussion_posts(discussion_id,author_id,content) VALUES(?,?,?)").bind(did, user.id, String(data.content).slice(0,20000))
    ]);
    return json({ ok: true, id: did }, 201);
  }
  if (path === "/api/files" && request.method === "POST") {
    if (!env.GITHUB_TOKEN || !env.FILES_REPO_OWNER || !env.FILES_REPO_NAME) return fail("파일 저장소 서버 설정이 완료되지 않았습니다.", 503);
    const form = await request.formData();
    const file = form.get("file");
    const documentTitle = String(form.get("documentTitle") || "파일:").slice(0, 200);
    if (!(file instanceof File)) return fail("업로드할 파일을 선택해 주세요.");
    if (file.size < 1 || file.size > 5 * 1024 * 1024) return fail("파일 크기는 1바이트~5MB로 제한됩니다.");
    if (!(await allowed(env, user, documentTitle, "upload"))) return fail("이 문서에 파일을 올릴 권한이 없습니다.", 403);
    const recentUploads = await env.DB.prepare("SELECT COUNT(*) AS n FROM uploads WHERE uploaded_by=? AND created_at >= datetime('now','-1 day')").bind(user.id).first();
    if ((recentUploads?.n || 0) >= 10) return fail("계정당 하루 파일 업로드는 10개까지 가능합니다.", 429);
    const mime = (file.type || "application/octet-stream").toLowerCase();
    const allowedTypes = new Set(["image/png","image/jpeg","image/gif","image/webp","image/avif","application/pdf","text/plain","text/csv"]);
    if (!allowedTypes.has(mime)) return fail("PNG/JPEG/GIF/WebP/AVIF/PDF/TXT/CSV 파일만 업로드할 수 있습니다.", 415);
    const folder = mime.startsWith("image/") ? "images" : mime === "application/pdf" || mime.startsWith("text/") ? "documents" : "attachments";
    const original = file.name.normalize("NFKC").replace(/[^\\p{L}\\p{N}._-]+/gu, "_").replace(/^\\.+/, "").slice(-90) || "upload";
    const ext = (original.match(/\\.[A-Za-z0-9]{1,10}$/) || [""])[0].toLowerCase();
    const objectName = crypto.randomUUID() + ext;
    const filePath = "uploads/" + folder + "/" + objectName;
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const content = btoa(binary);
    const apiUrl = "https://api.github.com/repos/" + encodeURIComponent(env.FILES_REPO_OWNER) + "/" + encodeURIComponent(env.FILES_REPO_NAME) + "/contents/" + filePath.split("/").map(encodeURIComponent).join("/");
    const gh = await fetch(apiUrl, {
      method: "PUT",
      headers: {
        "Authorization": "Bearer " + env.GITHUB_TOKEN,
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        "User-Agent": "Chris-seed-file-uploader"
      },
      body: JSON.stringify({ message: "Upload wiki attachment: " + objectName, content })
    });
    const result = await gh.json().catch(() => ({}));
    if (!gh.ok) return fail("GitHub 파일 저장 실패 (" + gh.status + "): " + String(result.message || "저장소 설정을 확인해 주세요.").slice(0, 180), 502);
    const downloadUrl = result.content && result.content.download_url;
    await env.DB.prepare("INSERT INTO uploads(id,object_key,filename,content_type,size,uploaded_by) VALUES(?,?,?,?,?,?)").bind(id(), filePath, file.name.slice(0, 255), mime, file.size, user.id).run();
    if (!downloadUrl) return fail("파일은 저장됐지만 다운로드 주소를 받지 못했습니다.", 502);
    return json({ ok: true, file: { name: file.name, path: filePath, size: file.size, type: mime, url: downloadUrl, htmlUrl: result.content.html_url, sha: result.content.sha } }, 201);
  }

  const discussionMatch = path.match(/^\/api\/discussions\/([^/]+)\/posts$/);
  if (discussionMatch && request.method === "GET") {
    const thread = await env.DB.prepare("SELECT document_title FROM discussions WHERE id=?").bind(discussionMatch[1]).first();
    if (!thread) return fail("토론을 찾을 수 없습니다.", 404);
    if (thread.document_title && !(await allowed(env, user, thread.document_title, "discuss"))) return fail("이 토론을 열람할 권한이 없습니다.", 403);
    const posts = await env.DB.prepare("SELECT p.id,p.content,p.created_at,u.username AS author FROM discussion_posts p JOIN users u ON u.id=p.author_id WHERE p.discussion_id=? ORDER BY p.id")
      .bind(discussionMatch[1]).all();
    return json({ posts: posts.results || [] });
  }
  if (discussionMatch && request.method === "POST") {
    const data = await body(request);
    if (!data || !String(data.content || "").trim()) return fail("내용을 입력해 주세요.");
    const exists = await env.DB.prepare("SELECT id,document_title FROM discussions WHERE id=? AND status='open'").bind(discussionMatch[1]).first();
    if (!exists) return fail("열린 토론을 찾을 수 없습니다.", 404);
    if (exists.document_title && !(await allowed(env, user, exists.document_title, "discuss"))) return fail("이 토론에 답글을 작성할 권한이 없습니다.", 403);
    await env.DB.prepare("INSERT INTO discussion_posts(discussion_id,author_id,content) VALUES(?,?,?)")
      .bind(discussionMatch[1], user.id, String(data.content).slice(0,20000)).run();
    await env.DB.prepare("UPDATE discussions SET updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(discussionMatch[1]).run();
    return json({ ok: true }, 201);
  }
  return fail("요청한 API를 찾을 수 없습니다.", 404);
}

export default {
  async fetch(request, env) {
    try { return cors(request, await route(request, env)); }
    catch (error) { const diagnostic = String(error?.stack || error?.message || error || "unknown").slice(0, 1200); console.error("Chris_seed API internal error:", { path: new URL(request.url).pathname, method: request.method, diagnostic }); return cors(request, json({ error: "서버 내부 오류가 발생했습니다.", diagnostic, path: new URL(request.url).pathname, method: request.method }, 500)); }
  }
};
