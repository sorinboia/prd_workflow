(() => {
  const STORAGE_KEY = 'idea-sprint-board-ideas';
  const form = document.getElementById('idea-form');
  const titleInput = document.getElementById('idea-title');
  const summaryInput = document.getElementById('idea-summary');
  const priorityInput = document.getElementById('idea-priority');
  const statusInput = document.getElementById('idea-status');
  const statusFilter = document.getElementById('filter-status');
  const priorityFilter = document.getElementById('filter-priority');
  const ideaList = document.getElementById('idea-list');
  const emptyState = document.getElementById('empty-state');
  const totalCount = document.getElementById('total-count');
  const plannedCount = document.getElementById('planned-count');
  const activeCount = document.getElementById('active-count');
  const doneCount = document.getElementById('done-count');

  if (
    !form ||
    !titleInput ||
    !summaryInput ||
    !priorityInput ||
    !statusInput ||
    !statusFilter ||
    !priorityFilter ||
    !ideaList ||
    !emptyState ||
    !totalCount ||
    !plannedCount ||
    !activeCount ||
    !doneCount
  ) {
    return;
  }

  const state = {
    ideas: loadIdeas(),
    filters: {
      status: statusFilter.value || '',
      priority: priorityFilter.value || ''
    }
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();

    const title = titleInput.value.trim();
    const summary = summaryInput.value.trim();

    if (!title) {
      titleInput.focus();
      return;
    }

    state.ideas.unshift({
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      title,
      summary,
      priority: priorityInput.value,
      status: statusInput.value,
      createdAt: new Date().toISOString()
    });

    persistIdeas();
    render();
    form.reset();
    priorityInput.value = 'medium';
    statusInput.value = 'planned';
    titleInput.focus();
  });

  statusFilter.addEventListener('change', () => {
    state.filters.status = statusFilter.value;
    render();
  });

  priorityFilter.addEventListener('change', () => {
    state.filters.priority = priorityFilter.value;
    render();
  });

  render();

  function render() {
    renderCounts();
    renderIdeas();
  }

  function renderCounts() {
    totalCount.textContent = String(state.ideas.length);
    plannedCount.textContent = String(countByStatus('planned'));
    activeCount.textContent = String(countByStatus('active'));
    doneCount.textContent = String(countByStatus('done'));
  }

  function renderIdeas() {
    const visibleIdeas = state.ideas.filter((idea) => {
      const matchesStatus = !state.filters.status || idea.status === state.filters.status;
      const matchesPriority = !state.filters.priority || idea.priority === state.filters.priority;
      return matchesStatus && matchesPriority;
    });

    ideaList.innerHTML = '';

    if (visibleIdeas.length === 0) {
      emptyState.hidden = false;
      emptyState.textContent = state.ideas.length
        ? 'No ideas match the current filters.'
        : 'No ideas yet. Add one to get started.';
      return;
    }

    emptyState.hidden = true;

    visibleIdeas.forEach((idea) => {
      ideaList.appendChild(createIdeaCard(idea));
    });
  }

  function createIdeaCard(idea) {
    const card = document.createElement('article');
    card.className = 'idea-card';

    const header = document.createElement('header');

    const title = document.createElement('h3');
    title.textContent = idea.title;
    header.appendChild(title);

    const badges = document.createElement('div');
    badges.className = 'badge-row';
    badges.appendChild(createPriorityBadge(idea.priority));
    badges.appendChild(createStatusBadge(idea.status));

    const summary = document.createElement('p');
    summary.textContent = idea.summary || 'No additional details provided.';

    card.appendChild(header);
    card.appendChild(badges);
    card.appendChild(summary);

    return card;
  }

  function createPriorityBadge(priority) {
    const badge = document.createElement('span');
    badge.className = `priority-badge priority-badge--${priority}`;
    badge.dataset.priority = capitalize(priority);
    badge.textContent = `Priority: ${capitalize(priority)}`;
    return badge;
  }

  function createStatusBadge(status) {
    const badge = document.createElement('span');
    badge.className = `status-badge status-badge--${status}`;
    badge.dataset.status = capitalize(status);
    badge.textContent = `Status: ${capitalize(status)}`;
    return badge;
  }

  function countByStatus(status) {
    return state.ideas.filter((idea) => idea.status === status).length;
  }

  function loadIdeas() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return [];
      }

      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      console.warn('Failed to load stored ideas.', error);
      return [];
    }
  }

  function persistIdeas() {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.ideas));
  }

  function capitalize(value) {
    return value.charAt(0).toUpperCase() + value.slice(1);
  }
})();
