const state = {
  items: [],
  filterStatus: "all",
  filterTheme: "all"
};

const elements = {
  form: document.querySelector("#retro-form"),
  title: document.querySelector("#retro-title"),
  category: document.querySelector("#retro-category"),
  owner: document.querySelector("#retro-owner"),
  theme: document.querySelector("#retro-theme"),
  status: document.querySelector("#retro-status"),
  filterStatus: document.querySelector("#filter-status"),
  filterTheme: document.querySelector("#filter-theme"),
  total: document.querySelector("#count-total"),
  open: document.querySelector("#count-open"),
  investigate: document.querySelector("#count-investigate"),
  resolved: document.querySelector("#count-resolved"),
  list: document.querySelector("#retro-list"),
  emptyState: document.querySelector("#empty-state")
};

function filteredItems() {
  return state.items.filter((item) => {
    const statusMatch = state.filterStatus === "all" || item.status === state.filterStatus;
    const themeMatch = state.filterTheme === "all" || item.theme === state.filterTheme;
    return statusMatch && themeMatch;
  });
}

function updateCounters() {
  elements.total.textContent = String(state.items.length);
  elements.open.textContent = String(state.items.filter((item) => item.status === "open").length);
  elements.investigate.textContent = String(state.items.filter((item) => item.status === "investigate").length);
  elements.resolved.textContent = String(state.items.filter((item) => item.status === "resolved").length);
}

function itemCard(item) {
  const created = new Date(item.createdAt).toLocaleString();
  return `
    <li class="retro-card">
      <div class="retro-card-header">
        <div>
          <h3>${item.title}</h3>
          <div class="retro-meta">
            <span class="pill">${item.category}</span>
            <span class="pill status-${item.status}">${item.status}</span>
            <span class="pill">${item.theme}</span>
            <span class="pill">Owner: ${item.owner || "unassigned"}</span>
          </div>
        </div>
        <span class="pill">${created}</span>
      </div>
    </li>
  `;
}

function render() {
  const items = filteredItems();
  updateCounters();
  elements.emptyState.hidden = items.length > 0;
  elements.list.innerHTML = items.map(itemCard).join("");
}

async function loadItems() {
  const response = await fetch("/api/items");
  if (!response.ok) {
    throw new Error("Failed to load retro items.");
  }
  const payload = await response.json();
  state.items = payload.items;
  render();
}

async function createItem(event) {
  event.preventDefault();
  const payload = {
    title: elements.title.value,
    category: elements.category.value,
    owner: elements.owner.value,
    theme: elements.theme.value,
    status: elements.status.value
  };

  const response = await fetch("/api/items", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    const errorPayload = await response.json();
    window.alert(errorPayload.error || "Could not save retro item.");
    return;
  }

  const { item } = await response.json();
  state.items.unshift(item);
  elements.form.reset();
  elements.theme.value = "process";
  elements.status.value = "open";
  render();
}

elements.form.addEventListener("submit", createItem);
elements.filterStatus.addEventListener("change", (event) => {
  state.filterStatus = event.target.value;
  render();
});
elements.filterTheme.addEventListener("change", (event) => {
  state.filterTheme = event.target.value;
  render();
});

loadItems().catch((error) => {
  elements.emptyState.hidden = false;
  elements.emptyState.textContent = error.message;
});
