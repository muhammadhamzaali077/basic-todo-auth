# basic-todo-auth

A simple authenticated todo application built with HTML, CSS, JavaScript, Node.js, and SQLite.

## Features

- Register and log in
- Passwords salted and hashed with PBKDF2
- Server-side sessions
- Per-user todo data
- Add, complete, and delete todos

## Run locally

Requirements: Node.js 22 or later.

```bash
npm start
```

Open http://localhost:3000.

The SQLite database is stored locally in `todo-app.db` and is intentionally excluded from Git.
