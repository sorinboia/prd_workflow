const API_ROUTE = '/api/items';
const STATUS_LABELS = {
  planned: 'Planned',
  active: 'Active',
  done: 'Done'
};

const state = {
  items: [],
  filterStatus: 'all',
  filterPriority: 'all',
  filterTag: ''
};

const form = document.getElementById('item-form');
const titleInput = document.getElementById('item-title');
const summaryInput = document.getElementById('item-summary');
const statusInput = document.getElementById('item-status');
const statusFilter = document.getElementById('filter-status');
const priorityFilter = document.getElementById('filter-priority');
const tagFilter = document.getElementById('filter-tag');
const totalCount = document.getElementById('count-total');
const plannedCount = document.getElementById('count-planned');
const activeCount = document.getElementById('count-active');
const doneCount = document.getElementById('count-done');
const itemList = document.getElementById('item-list');
const emptyState = document.getElementById('empty-state');
const priorityInput = document.getElementById('item-priority');
const tagsInput = document.getElementById('item-tags');

if (
  form &&
  titleInput &&
  summaryInput &&
  statusInput &&
  priorityInput &&
  tagsInput &&
  statusFilter &&
  priorityFilter &&
  tagFilter &&
  totalCount &&
  plannedCount &&
  activeCount &&
  doneCount &&
  itemList &&
  emptyState
) {
  form.addEventListener('submit', handleSubmit);
  statusFilter.addEventListener('change', () => {
    state.filterStatus = statusFilter.value;
    renderItems();
  });
  priorityFilter.addEventListener('change', () => {
    state.filterPriority = priorityFilter.value;
    renderItems();
  });
  tagFilter.addEventListener('input', () => {
    state.filterTag = tagFilter.value;
    renderItems();
  });

  loadItems();
}

async function loadItems() {
  try {
    const response = await fetch(API_ROUTE);
    if (!response.ok) {
      throw new Error(`GET failed with status ${response.status}`);
    }
    const items = await response.json();
    state.items = Array.isArray(items) ? items : [];
  } catch (error) {
    console.error('Failed to load roadmap items', error);
    state.items = [];
  }

  renderCounts();
  renderItems();
}

async function handleSubmit(event) {
  event.preventDefault();

  const payload = {
    title: titleInput.value.trim(),
    summary: summaryInput.value.trim(),
    status: statusInput.value,
    priority: priorityInput.value,
    tags: tagsInput.value
  };

  if (!payload.title || !payload.summary || !payload.status) {
    return;
  }

  try {
    const response = await fetch(API_ROUTE, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error(`POST failed with status ${response.status}`);
    }

    await response.json();
    form.reset();
    statusInput.value = 'planned';
    priorityInput.value = 'medium';
    tagsInput.value = '';
    await loadItems();
  } catch (error) {
    console.error('Failed to save roadmap item', error);
  }
}

function renderCounts() {
  totalCount.textContent = String(state.items.length);
  plannedCount.textContent = String(countByStatus('planned'));
  activeCount.textContent = String(countByStatus('active'));
  doneCount.textContent = String(countByStatus('done'));
}

function renderItems() {
  const filteredItems = state.items.filter(matchesFilters);

  itemList.innerHTML = '';

  if (filteredItems.length === 0) {
    emptyState.hidden = false;
    emptyState.textContent = state.items.length
      ? 'No roadmap items match the active filters.'
      : 'No roadmap items yet.';
    return;
  }

  emptyState.hidden = true;

  filteredItems.forEach((item) => {
    itemList.appendChild(createItemCard(item));
  });
}

function createItemCard(item) {
  const card = document.createElement('li');
  card.className = 'item-card';

  const header = document.createElement('div');
  header.className = 'item-card-header';

  const title = document.createElement('h3');
  title.textContent = item.title;

  const badge = document.createElement('span');
  badge.className = `status-badge status-badge--${item.status}`;
  badge.textContent = STATUS_LABELS[item.status] || item.status;

  header.appendChild(title);
  header.appendChild(badge);

  const summary = document.createElement('p');
  summary.textContent = item.summary;

  const meta = document.createElement('p');
  meta.className = 'item-meta';
  meta.textContent = formatCreatedAt(item.createdAt);

  const detail = document.createElement('p');
  detail.className = 'item-meta item-meta--details';
  detail.textContent = formatItemDetails(item);

  card.appendChild(header);
  card.appendChild(summary);
  card.appendChild(meta);
  card.appendChild(detail);

  return card;
}

function matchesFilters(item) {
  if (state.filterStatus !== 'all' && item.status !== state.filterStatus) {
    return false;
  }
  if (state.filterPriority !== 'all' && item.priority !== state.filterPriority) {
    return false;
  }
  const tagCriteria = state.filterTag.trim().toLowerCase();
  if (tagCriteria) {
    const tags = Array.isArray(item.tags) ? item.tags : [];
    const hasMatch = tags.some((tag) => tag.toLowerCase().includes(tagCriteria));
    if (!hasMatch) {
      return false;
    }
  }
  return true;
}

function formatItemDetails(item) {
  const parts = [`Priority: ${formatPriority(item.priority)}`];
  const tags = Array.isArray(item.tags) ? item.tags : [];
  parts.push(`Tags: ${tags.length ? tags.join(', ') : 'none'}`);
  return parts.join(' • ');
}

function formatPriority(value) {
  if (!value || typeof value !== 'string') {
    return 'Medium';
  }
  const normalized = value.trim();
  if (!normalized) {
    return 'Medium';
  }
  return `${normalized.charAt(0).toUpperCase()}${normalized.slice(1).toLowerCase()}`;
}

function countByStatus(status) {
  return state.items.filter((item) => item.status === status).length;
}

function formatCreatedAt(value) {
  if (!value) {
    return 'Created date not available';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'Created date not available';
  }

  return `Created ${date.toLocaleString()}`;
}
