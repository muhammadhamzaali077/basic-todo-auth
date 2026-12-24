const authSection = document.getElementById("auth-section");
const todosSection = document.getElementById("todos-section");
const authForm = document.getElementById("auth-form");
const usernameInput = document.getElementById("username");
const passwordInput = document.getElementById("password");
const authSubmit = document.getElementById("auth-submit");
const authError = document.getElementById("auth-error");
const loginTab = document.getElementById("login-tab");
const registerTab = document.getElementById("register-tab");
const todoForm = document.getElementById("todo-form");
const todoInput = document.getElementById("todo-input");
const todoList = document.getElementById("todo-list");
const emptyMessage = document.getElementById("empty-message");
const usernameLabel = document.getElementById("username-label");

let authMode = "login";

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

function setAuthMode(mode) {
  authMode = mode;
  loginTab.classList.toggle("active", mode === "login");
  registerTab.classList.toggle("active", mode === "register");
  authSubmit.textContent = mode === "login" ? "Log in" : "Register";
  passwordInput.autocomplete = mode === "login" ? "current-password" : "new-password";
  authError.textContent = "";
}

loginTab.addEventListener("click", () => setAuthMode("login"));
registerTab.addEventListener("click", () => setAuthMode("register"));

authForm.onsubmit = async (event) => {
  event.preventDefault();
  authError.textContent = "";
  try {
    await api(`/api/${authMode}`, {
      method: "POST",
      body: JSON.stringify({ username: usernameInput.value, password: passwordInput.value })
    });
    authForm.reset();
    await showApp();
  } catch (error) {
    authError.textContent = error.message;
  }
};

async function loadTodos() {
  const { todos } = await api("/api/todos");
  todoList.innerHTML = "";

  todos.forEach((todo) => {
    const item = document.createElement("li");
    item.className = `todo-item${todo.completed ? " completed" : ""}`;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = Boolean(todo.completed);
    checkbox.setAttribute("aria-label", `Mark ${todo.text} as ${todo.completed ? "not completed" : "completed"}`);
    checkbox.addEventListener("change", async () => {
      await api(`/api/todos/${todo.id}`, {
        method: "PATCH",
        body: JSON.stringify({ completed: checkbox.checked })
      });
      await loadTodos();
    });

    const text = document.createElement("span");
    text.textContent = todo.text;

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "delete-button";
    deleteButton.textContent = "Delete";
    deleteButton.addEventListener("click", async () => {
      await api(`/api/todos/${todo.id}`, { method: "DELETE" });
      await loadTodos();
    });

    item.append(checkbox, text, deleteButton);
    todoList.appendChild(item);
  });

  emptyMessage.hidden = todos.length > 0;
}

todoForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/todos", {
      method: "POST",
      body: JSON.stringify({ text: todoInput.value })
    });
    todoInput.value = "";
    await loadTodos();
  } catch (error) {
    alert(error.message);
  }
});

document.getElementById("logout-button").addEventListener("click", async () => {
  await api("/api/logout", { method: "POST", body: "{}" });
  showLogin();
});

async function showApp() {
  const { user } = await api("/api/me");
  usernameLabel.textContent = user.username;
  authSection.hidden = true;
  todosSection.hidden = false;
  await loadTodos();
}

function showLogin() {
  todosSection.hidden = true;
  authSection.hidden = false;
  setAuthMode("login");
}

async function initialize() {
  try {
    await showApp();
  } catch {
    showLogin();
  }
}

initialize();
