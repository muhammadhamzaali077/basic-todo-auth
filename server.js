const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DatabaseSync } = require("node:sqlite");

const root = __dirname;
const port = Number(process.env.PORT) || 3000;
const bundledDbPath = path.join(root, "todo-app.db");
const dbPath = process.env.VERCEL
  ? path.join("/tmp", "todo-app.db")
  : bundledDbPath;

if (process.env.VERCEL && !fs.existsSync(dbPath) && fs.existsSync(bundledDbPath)) {
  fs.copyFileSync(bundledDbPath, dbPath);
}

const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS todos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    text TEXT NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8"
};

function hashPassword(password, salt) {
  return crypto.pbkdf2Sync(password, salt, 120000, 64, "sha512").toString("hex");
}

function passwordMatches(password, salt, expectedHash) {
  const actual = Buffer.from(hashPassword(password, salt), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function sendJson(res, status, value) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(value));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 100000) reject(new Error("Request too large"));
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
  });
}

function cookies(req) {
  return Object.fromEntries((req.headers.cookie || "").split(";").filter(Boolean).map((part) => {
    const index = part.indexOf("=");
    return [decodeURIComponent(part.slice(0, index).trim()), decodeURIComponent(part.slice(index + 1).trim())];
  }));
}

function currentUser(req) {
  const token = cookies(req).session;
  if (!token) return null;
  const session = db.prepare("SELECT user_id, expires_at FROM sessions WHERE token = ?").get(token);
  if (!session || session.expires_at < Date.now()) {
    if (session) db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    return null;
  }
  return db.prepare("SELECT id, username FROM users WHERE id = ?").get(session.user_id);
}

function requireUser(req, res) {
  const user = currentUser(req);
  if (!user) {
    sendJson(res, 401, { error: "Please log in" });
    return null;
  }
  return user;
}

function sessionCookie(token, maxAge) {
  return `session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (url.pathname.startsWith("/api/")) {
    try {
      if (req.method === "POST" && (url.pathname === "/api/register" || url.pathname === "/api/login")) {
        const body = await readJson(req);
        const username = typeof body.username === "string" ? body.username.trim() : "";
        const password = typeof body.password === "string" ? body.password : "";
        if (!username) return sendJson(res, 400, { error: "Username is required" });
        if (password.length < 8) return sendJson(res, 400, { error: "Password must be at least 8 characters" });

        let user;
        if (url.pathname === "/api/register") {
          const salt = crypto.randomBytes(16).toString("hex");
          const passwordHash = hashPassword(password, salt);
          try {
            const result = db.prepare("INSERT INTO users (username, password_hash, password_salt) VALUES (?, ?, ?)").run(username, passwordHash, salt);
            user = db.prepare("SELECT id, username FROM users WHERE id = ?").get(Number(result.lastInsertRowid));
          } catch {
            return sendJson(res, 409, { error: "Username is already taken" });
          }
        } else {
          user = db.prepare("SELECT * FROM users WHERE username = ?").get(username);
          if (!user || !passwordMatches(password, user.password_salt, user.password_hash)) {
            return sendJson(res, 401, { error: "Invalid username or password" });
          }
        }

        const token = crypto.randomBytes(32).toString("hex");
        const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
        db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)").run(token, user.id, expiresAt);
        res.setHeader("Set-Cookie", sessionCookie(token, 604800));
        return sendJson(res, 200, { user: { id: user.id, username: user.username } });
      }

      if (req.method === "POST" && url.pathname === "/api/logout") {
        const token = cookies(req).session;
        if (token) db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
        res.setHeader("Set-Cookie", sessionCookie("", 0));
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === "GET" && url.pathname === "/api/me") {
        const user = requireUser(req, res);
        return user && sendJson(res, 200, { user });
      }

      if (url.pathname === "/api/todos") {
        const user = requireUser(req, res);
        if (!user) return;
        if (req.method === "GET") {
          const todos = db.prepare("SELECT id, text, completed FROM todos WHERE user_id = ? ORDER BY id DESC").all(user.id);
          return sendJson(res, 200, { todos });
        }
        if (req.method === "POST") {
          const body = await readJson(req);
          const text = typeof body.text === "string" ? body.text.trim() : "";
          if (!text) return sendJson(res, 400, { error: "Task text is required" });
          if (text.length > 500) return sendJson(res, 400, { error: "Task is too long" });
          const result = db.prepare("INSERT INTO todos (user_id, text) VALUES (?, ?)").run(user.id, text);
          return sendJson(res, 201, { id: Number(result.lastInsertRowid) });
        }
      }

      const todoMatch = url.pathname.match(/^\/api\/todos\/(\d+)$/);
      if (todoMatch) {
        const user = requireUser(req, res);
        if (!user) return;
        const id = Number(todoMatch[1]);
        if (req.method === "PATCH") {
          const body = await readJson(req);
          if (typeof body.completed !== "boolean") return sendJson(res, 400, { error: "completed must be true or false" });
          const result = db.prepare("UPDATE todos SET completed = ? WHERE id = ? AND user_id = ?").run(body.completed ? 1 : 0, id, user.id);
          return result.changes ? sendJson(res, 200, { ok: true }) : sendJson(res, 404, { error: "Todo not found" });
        }
        if (req.method === "DELETE") {
          const result = db.prepare("DELETE FROM todos WHERE id = ? AND user_id = ?").run(id, user.id);
          return result.changes ? sendJson(res, 200, { ok: true }) : sendJson(res, 404, { error: "Todo not found" });
        }
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (error) {
      sendJson(res, 400, { error: error.message || "Bad request" });
    }
    return;
  }

  const requested = url.pathname === "/" ? "/index.html" : url.pathname;
  const filePath = path.resolve(root, "." + requested);
  if (!filePath.startsWith(root + path.sep)) return sendJson(res, 403, { error: "Forbidden" });
  fs.readFile(filePath, (error, data) => {
    if (error) return sendJson(res, 404, { error: "Not found" });
    res.writeHead(200, { "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream" });
    res.end(data);
  });
});

if (require.main === module) {
  server.listen(port, () => console.log(`Todo app running at http://localhost:${port}`));
}

module.exports = server;
