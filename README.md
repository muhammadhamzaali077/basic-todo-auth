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

The SQLite database is stored in `todo-app.db`. On Vercel, the bundled database is copied to
writable `/tmp` storage; that storage can be reset between deployments or isolated instances.
Use hosted database storage for durable multi-instance production data.
