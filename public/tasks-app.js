// ==========================================================================
// Mypreneur Task Manager - Frontend Application
// Connects with CONNECT backend API (/api/tasks/*)
// Features: 8-hour capacity engine (60% daily workload / 40% other tasks), smart duplicate search, approval gates,
//           CRM regular workload, live timers, and event workspaces.
// ==========================================================================

(function(window) {
  'use strict';

  // State Management
  const tm = {
    currentTab: 'my-work',
    tasks: [],
    myTasks: [],
    capacity: null,
    crmWorkload: null,
    teamMembers: [],
    teams: [],
    teamCapacity: [],
    events: [],
    activeTimers: [],
    activeTimer: null,
    timerSeconds: 0,
    timerTickInterval: null,
    selectedTask: null,
    searchQuery: '',
    teamFilter: 'all',
    statusFilter: 'all',
    priorityFilter: 'all',
    assigneeFilter: 'all',
    assignedByFilter: 'all',
    dueDateFilter: 'all',
    myWorkStatusFilter: 'active',
    myWorkPriorityFilter: 'all',
    myWorkSearch: '',
    myWorkSortColumn: 'operational',
    myWorkSortDirection: 'asc',
    filteredEmployeeCapacity: null,
    filteredEmployeeCrmWorkload: null,
    adminSelectedEmployeeId: 'self',
    adminSelectedEmployeeCapacity: null,
    adminSelectedEmployeeCrm: null,
    dupSearchTimer: null,
    stats: null
  };

  // Helper Utilities
  const $tm = id => document.getElementById(id);
  window.$tm = $tm;
  const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function isTaskAdmin() {
    if (typeof session === 'undefined' || !session) return false;
    const role = String(session.role || '').toLowerCase();
    if (role === 'admin' || role.includes('admin') || role.includes('super') || role.includes('ceo') || role.includes('director') || role.includes('manager') || role.includes('lead')) return true;
    const roles = (session.sourceRoles || []).map(r => String(r).toUpperCase());
    if (roles.some(r => r.includes('ADMIN') || r.includes('SUPER') || r.includes('DIRECTOR') || r.includes('CEO') || r.includes('MANAGER') || r.includes('LEAD') || r.includes('HEAD'))) return true;
    const team = String(session.sourceTeam || session.team || '').toUpperCase();
    if (team.includes('MANAGEMENT') || team.includes('ADMIN') || team.includes('DIRECTOR') || team.includes('CEO')) return true;
    const title = String(session.title || session.designation || '').toUpperCase();
    if (title.includes('MANAGER') || title.includes('HEAD') || title.includes('LEAD') || title.includes('DIRECTOR') || title.includes('CEO') || title.includes('ADMIN') || title.includes('SUPER')) return true;
    return false;
  }

  function isExecutiveLeader(target) {
    const u = target || (typeof session !== 'undefined' ? session : null) || (typeof window !== 'undefined' ? window.session : null);
    if (!u) return false;

    // Check admin / leadership
    const name = String(u.name || '').toUpperCase();
    const uName = String(u.username || '').toUpperCase();
    if (name.includes('ADMIN') || name.includes('SUPER ADMIN') ||
        uName === 'ADMIN' || uName === 'SUPERADMIN' || uName === 'SUPER_ADMIN') {
      return true;
    }

    // Role check: ONLY system admin, director, ceo (EXCLUDE operations_admin, sales_admin, hr_admin, digital_admin)
    const role = String(u.role || '').toLowerCase().trim();
    if (role === 'admin' || role === 'superadmin' || role === 'super_admin' || role === 'director' || role === 'ceo') {
      return true;
    }

    // Title / Designation check: Director, CEO, Managing Director, Chief Executive, Admin
    const title = String(u.title || u.designation || '').toUpperCase().trim();
    if (title.includes('DIRECTOR') || title.includes('CEO') || title.includes('CHIEF EXECUTIVE') || title === 'ADMIN' || title === 'SUPER ADMIN' || title.includes('MANAGING DIRECTOR')) {
      return true;
    }

    // Source roles in DB: ADMIN, SUPER_ADMIN, DIRECTOR, CEO
    const roles = (u.sourceRoles || []).map(r => String(r).toUpperCase().trim());
    if (roles.some(r => r === 'ADMIN' || r === 'SUPER_ADMIN' || r === 'SUPERADMIN' || r === 'SUPER ADMIN' || r === 'DIRECTOR' || r === 'CEO')) {
      return true;
    }

    // Source team or assigned team: DIRECTORS, CEO, MANAGEMENT
    const team = String(u.sourceTeam || u.team || '').toUpperCase().trim();
    if (team === 'DIRECTOR' || team === 'DIRECTORS' || team === 'CEO' || team === 'MANAGEMENT' || team === 'EXECUTIVE') {
      return true;
    }

    return false;
  }

  function formatMins(mins) {
    if (!mins || isNaN(mins)) return '0m';
    const m = Math.round(mins);
    const h = Math.floor(m / 60);
    const rem = m % 60;
    if (h > 0 && rem > 0) return `${h}h ${rem}m`;
    if (h > 0) return `${h}h`;
    return `${rem}m`;
  }

  function formatTimeHMS(totalSeconds) {
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    return [
      hrs.toString().padStart(2, '0'),
      mins.toString().padStart(2, '0'),
      secs.toString().padStart(2, '0')
    ].join(':');
  }

  function extractDateStr(val) {
    if (!val) return '';
    const match = String(val).match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : '';
  }

  function getTodayStr() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }

  function getDaysPending(dueDateStr) {
    if (!dueDateStr) return 0;
    const dueStr = extractDateStr(dueDateStr);
    const todayStr = getTodayStr();
    if (!dueStr) return 0;
    const due = new Date(dueStr + 'T00:00:00');
    const today = new Date(todayStr + 'T00:00:00');
    const diff = Math.floor((today - due) / (1000 * 60 * 60 * 24));
    // Overdue is strictly if due date is in the past (diff > 0)
    return Math.max(0, diff);
  }

  function getDueStatus(dueDateStr, status) {
    if (!dueDateStr || status === 'COMPLETED' || status === 'CANCELLED') {
      return { isOverdue: false, isDueToday: false, isDueSoon: false, diffDays: 0, overdueDays: 0, badgeHtml: '' };
    }
    const dueStr = extractDateStr(dueDateStr);
    const todayStr = getTodayStr();

    if (!dueStr) {
      return { isOverdue: false, isDueToday: false, isDueSoon: false, diffDays: 0, overdueDays: 0, badgeHtml: '' };
    }

    const todayDate = new Date(todayStr + 'T00:00:00');
    const dueDate = new Date(dueStr + 'T00:00:00');
    const diffDays = Math.round((dueDate.getTime() - todayDate.getTime()) / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      // Past deadline -> STRICTLY OVERDUE
      const overdueDays = Math.abs(diffDays);
      return {
        isOverdue: true,
        isDueToday: false,
        isDueSoon: false,
        diffDays,
        overdueDays,
        label: `Overdue by ${overdueDays}d`,
        badgeHtml: `<span class="badge-overdue-alert" title="Due date was ${dueStr}">🚨 Overdue (${overdueDays}d)</span>`
      };
    } else if (diffDays === 0) {
      // Due today -> NOT OVERDUE! Can complete until end of today
      return {
        isOverdue: false,
        isDueToday: true,
        isDueSoon: true,
        diffDays: 0,
        overdueDays: 0,
        label: 'Due Today',
        badgeHtml: `<span class="badge-due-today" style="font-size:11px;background:#FEF3C7;color:#B45309;padding:2px 8px;border-radius:6px;font-weight:700;display:inline-flex;align-items:center;gap:4px;" title="Complete by end of today">⏰ Due Today</span>`
      };
    } else if (diffDays <= 3) {
      // Approaching deadline
      return {
        isOverdue: false,
        isDueToday: false,
        isDueSoon: true,
        diffDays,
        overdueDays: 0,
        label: `Due in ${diffDays}d`,
        badgeHtml: `<span style="font-size:11px;background:#EFF6FF;color:#1D4ED8;padding:2px 8px;border-radius:6px;font-weight:600;display:inline-flex;align-items:center;gap:4px;" title="Approaching deadline">⚠️ Due in ${diffDays}d</span>`
      };
    } else {
      return {
        isOverdue: false,
        isDueToday: false,
        isDueSoon: false,
        diffDays,
        overdueDays: 0,
        label: `Due in ${diffDays}d`,
        badgeHtml: ''
      };
    }
  }

  function filterByDueDate(t, filterType) {
    if (!filterType || filterType === 'all') return true;
    if (!t.due_date) return filterType === 'no_due';

    const dueStr = extractDateStr(t.due_date);
    const todayStr = getTodayStr();

    if (!dueStr) return filterType === 'no_due';

    const todayMs = new Date(todayStr + 'T00:00:00').getTime();
    const dueMs = new Date(dueStr + 'T00:00:00').getTime();
    const diffDays = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));

    if (filterType === 'overdue') {
      // Date crossed (strictly past deadline) and not completed
      return diffDays < 0 && t.status !== 'COMPLETED' && t.status !== 'CANCELLED';
    }
    if (filterType === 'due_today') {
      // Due date is today
      return diffDays === 0 && t.status !== 'COMPLETED' && t.status !== 'CANCELLED';
    }
    if (filterType === 'due_soon') {
      // About to end: due today or in the next 3 days
      return diffDays >= 0 && diffDays <= 3 && t.status !== 'COMPLETED' && t.status !== 'CANCELLED';
    }
    if (filterType === 'due_week') {
      // Due this week: 0 to 7 days
      return diffDays >= 0 && diffDays <= 7 && t.status !== 'COMPLETED' && t.status !== 'CANCELLED';
    }
    if (filterType === 'later') {
      // Due beyond 7 days
      return diffDays > 7;
    }
    if (filterType === 'no_due') {
      return !t.due_date;
    }
    return true;
  }

  function getTeamNameById(id) {
    if (!id) return 'General';
    const found = (tm.teams || []).find(t => Number(t.team_id) === Number(id));
    if (found && found.team_name) return found.team_name;
    const map = {
      1: 'Sales',
      2: 'Accounts & HR',
      3: 'Operations',
      4: 'Support',
      21: 'Digital Marketing',
      22: 'Service',
      30: 'Tele Caller'
    };
    return map[id] || `Team #${id}`;
  }

  function isExecutive(m) {
    if (!m) return false;
    const desig = String(m.designation || '').toUpperCase();
    const name = String(m.name || '').toUpperCase();
    const uName = String(m.username || '').toUpperCase();
    return desig.includes('ADMIN') || desig.includes('CEO') || desig.includes('DIRECTOR') ||
           name.includes('ADMIN') || name.includes('SUPER ADMIN') ||
           uName === 'ADMIN' || uName === 'SUPERADMIN' || uName === 'SUPER_ADMIN';
  }

  function isTaskTimerRunning(taskId) {
    return (tm.activeTimers || []).some(t => t.task_id === taskId);
  }

  function getTaskTimer(taskId) {
    return (tm.activeTimers || []).find(t => t.task_id === taskId);
  }

  // =========================================================================
  // Main View Shell
  // =========================================================================
  window.viewTasks = function() {
    const admin = isTaskAdmin();
    const canApprove = isExecutiveLeader();
    return `
    <div class="task-manager-container">
      <!-- Active Timer Floating Banner -->
      <div id="tmActiveTimerBanner" style="display:none;" class="active-timer-banner">
        <div style="display:flex;align-items:center;gap:12px;">
          <span class="timer-pulse-dot"></span>
          <div>
            <strong style="font-size:14px;color:#065F46;">Timer Active: </strong>
            <span id="tmTimerTaskTitle" style="font-size:13.5px;color:#047857;font-weight:600;"></span>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:16px;">
          <div id="tmTimerClock" class="timer-clock">00:00:00</div>
          <button class="btn btn-sm" style="background:#EF4444;color:#FFF;border-radius:8px;padding:6px 14px;font-weight:700;" onclick="tmStopCurrentTimer()">
            Stop Timer
          </button>
        </div>
      </div>

      <!-- Top Header -->
      <div class="tm-head">
        <div class="tm-head-left">
          <h2>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:24px;height:24px;color:var(--cyan);"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>
            Task Manager
          </h2>
          <p>${canApprove ? 'Multi-Resource Capacity Engine, Workload Planner & Approvals' : (admin ? 'Multi-Resource Capacity Engine & Workload Planner' : 'My Daily Task Plan & 8-Hour Capacity Tracker')}</p>
        </div>
        <div class="tm-actions">
          <button class="btn btn-secondary" onclick="tmReloadData()" title="Refresh Tasks">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:16px;height:16px;"><path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
            Refresh
          </button>
          <button class="btn btn-primary" onclick="tmOpenDuplicateSearchModal()" style="background:var(--cyan);color:#0F0147;font-weight:700;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:16px;height:16px;"><path d="M12 5v14M5 12h14"/></svg>
            + New Task
          </button>
        </div>
      </div>

      <!-- Tab Navigation -->
      <div class="tm-tabs">
        <button class="tm-tab-btn active" id="tabBtn-my-work" onclick="tmSwitchTab('my-work')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:16px;height:16px;"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
          My Work &amp; Daily Plan
        </button>
        <button class="tm-tab-btn" id="tabBtn-board" onclick="tmSwitchTab('board')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:16px;height:16px;"><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/></svg>
          ${admin ? 'All Resources Board' : 'My Task Board'}
        </button>
        ${admin ? `
        <button class="tm-tab-btn" id="tabBtn-team-capacity" onclick="tmSwitchTab('team-capacity')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:16px;height:16px;"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
          Team Workload Planner
        </button>
        ` : ''}
        ${canApprove ? `
        <button class="tm-tab-btn" id="tabBtn-approvals" onclick="tmSwitchTab('approvals')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:16px;height:16px;"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          Approvals
          <span class="badge-pill" id="tmApprovalCountPill" style="display:none;">0</span>
        </button>
        ` : ''}
      </div>

      <!-- Tab Content Area -->
      <div id="tmTabContent">
        ${(tm.tasks && tm.tasks.length > 0) ? (tm.currentTab === 'board' ? renderBoardTab() : renderMyWorkTab()) : `
        <div style="padding:48px 20px;text-align:center;color:var(--muted);">
          <div style="display:inline-block;width:32px;height:32px;border:3px solid #E2E8F0;border-top-color:#0284C7;border-radius:50%;animation:tmSpin 0.7s linear infinite;margin-bottom:12px;"></div>
          <div style="font-weight:600;font-size:14px;color:var(--navy);">Loading Task Manager...</div>
          <style>@keyframes tmSpin { to { transform: rotate(360deg); } }</style>
        </div>`}
      </div>

      <!-- Modal Injection Anchors -->
      <div id="tmModalAnchor"></div>
    </div>
    `;
  };

  // =========================================================================
  // View Initialization
  // =========================================================================
  window.initTasksView = function() {
    tmLoadAll();
    startTimerTicker();
  };

  async function tmLoadAll(isBackground = false) {
    try {
      const admin = isTaskAdmin();
      const exec = isExecutiveLeader();
      const myEmpId = (session && (session.employeeId || session.employee_id)) || null;

      // On default, non-executive users are locked to their own work plan
      if (!exec) {
        tm.adminSelectedEmployeeId = 'self';
        tm.adminSelectedEmployeeCapacity = null;
        tm.adminSelectedEmployeeCrm = null;
      }

      // On default, set assignee filter to logged-in employee
      if (admin) {
        if (!tm.assigneeFilter || tm.assigneeFilter === 'all') {
          tm.assigneeFilter = myEmpId ? String(myEmpId) : 'all';
        }
      } else {
        tm.assigneeFilter = myEmpId ? String(myEmpId) : 'self';
      }

      // Instant paint if tasks are already in memory from earlier view in session
      if (!isBackground && tm.tasks && tm.tasks.length > 0 && $tm('tmTabContent')) {
        tmRenderTab();
      }

      // 1. Single unified high-performance bootstrap call (fetches everything in 1 roundtrip)
      const initRes = await apiRequest('/api/tasks/init').catch(() => null);

      if (initRes && initRes.data) {
        const d = initRes.data;
        const raw = d.tasks || [];
        const seen = new Set();
        tm.tasks = raw.filter(t => {
          if (!t || !t.id) return false;
          if (seen.has(t.id)) return false;
          seen.add(t.id);
          return true;
        });
        tm.myTasks = tm.tasks.filter(t => 
          Number(t.owner_employee_id) === Number(myEmpId) ||
          Number(t.created_by_employee_id) === Number(myEmpId) ||
          Number(t.creator_user_id) === Number(myEmpId) ||
          Number(t.reviewer_employee_id) === Number(myEmpId)
        );
        tm.capacity = d.capacity;
        tm.crmWorkload = d.crmWorkload || (d.capacity?.crmWorkload) || { items: [], totalEstimatedMinutes: 0, actualLoggedMinutes: 0, teamName: '' };
        tm.activeTimers = d.activeTimers || [];
        tm.activeTimer = d.activeTimer || (tm.activeTimers[0] || null);
        tm.stats = d.stats;
        tm.teamMembers = d.teamMembers || [];
        tm.teams = d.teams || [];
        tm.events = d.events || [];
      } else {
        // Fallback to separate endpoints if /api/tasks/init is unavailable
        const [capRes, crmRes, activeTimerRes, statsRes, membersRes, teamsRes, eventsRes] = await Promise.all([
          apiRequest('/api/tasks/capacity/my').catch(() => ({ data: null })),
          apiRequest('/api/tasks/crm-workload/my').catch(() => ({ data: null })),
          apiRequest('/api/tasks/timer/active').catch(() => ({ data: null })),
          apiRequest('/api/tasks/overview-stats').catch(() => ({ data: null })),
          apiRequest('/api/tasks/team-members').catch(() => ({ data: [] })),
          apiRequest('/api/tasks/teams').catch(() => ({ data: [] })),
          admin ? apiRequest('/api/tasks/events').catch(() => ({ data: [] })) : Promise.resolve({ data: [] })
        ]);

        tm.capacity = capRes.data;
        tm.crmWorkload = crmRes.data;
        tm.activeTimers = activeTimerRes?.timers || (activeTimerRes?.data ? [activeTimerRes.data] : []);
        tm.activeTimer = activeTimerRes?.data || (tm.activeTimers[0] || null);
        tm.stats = statsRes.data;
        tm.teamMembers = membersRes.data || [];
        tm.teams = teamsRes.data || [];
        tm.events = eventsRes.data || [];

        await tmFetchTasks();
      }

      // Update timer banner
      updateTimerBanner();

      // Update approval pill (only visible to executive leadership: Admin, Director, CEO)
      const pill = $tm('tmApprovalCountPill');
      if (pill && exec && tm.stats && tm.stats.pendingApprovalsCount > 0) {
        pill.textContent = tm.stats.pendingApprovalsCount;
        pill.style.display = 'inline-block';
      } else if (pill) {
        pill.style.display = 'none';
      }

      // Render updated tab
      tmRenderTab();
    } catch (e) {
      console.error('Error loading tasks data:', e);
      if ($tm('tmTabContent') && (!tm.tasks || tm.tasks.length === 0)) {
        $tm('tmTabContent').innerHTML = `<div style="padding:30px;background:#FFF;border-radius:12px;border:1px solid #E2E8F0;color:#EF4444;">
          <strong>Error loading task manager:</strong> ${escHtml(e.message)}
        </div>`;
      }
    }
  }

  async function tmFetchTasks() {
    const res = await apiRequest('/api/tasks');
    const raw = res.data || [];
    const seen = new Set();
    tm.tasks = raw.filter(t => {
      if (!t || !t.id) return false;
      if (seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
    const myEmpId = (session && (session.employeeId || session.employee_id)) || null;
    tm.myTasks = tm.tasks.filter(t => 
      Number(t.owner_employee_id) === Number(myEmpId) ||
      Number(t.created_by_employee_id) === Number(myEmpId) ||
      Number(t.creator_user_id) === Number(myEmpId) ||
      Number(t.reviewer_employee_id) === Number(myEmpId)
    );
  }

  window.tmReloadData = async function() {
    await tmLoadAll();
    toast('Task data refreshed');
  };

  window.tmSwitchTab = async function(tabName) {
    if (tabName === 'events') {
      location.hash = 'events';
      return;
    }
    const admin = isTaskAdmin();
    const canApprove = isExecutiveLeader();
    if (!admin && tabName === 'team-capacity') {
      tabName = 'my-work';
    }
    if (tabName === 'approvals' && !canApprove) {
      tabName = 'my-work';
    }
    tm.currentTab = tabName;
    document.querySelectorAll('.tm-tab-btn').forEach(b => b.classList.remove('active'));
    const btn = $tm(`tabBtn-${tabName}`);
    if (btn) btn.classList.add('active');
    if (tabName === 'approvals' && canApprove) {
      await tmFetchTasks();
    }
    tmRenderTab();
  };

  function tmRenderTab() {
    const container = $tm('tmTabContent');
    if (!container) return;

    if (tm.currentTab === 'my-work' || tm.currentTab === 'events') {
      container.innerHTML = renderMyWorkTab();
    } else if (tm.currentTab === 'board') {
      container.innerHTML = renderBoardTab();
    } else if (tm.currentTab === 'team-capacity') {
      container.innerHTML = renderTeamCapacityTab();
      tmLoadTeamCapacity(tm.teamCapacityDate);
    } else if (tm.currentTab === 'approvals') {
      container.innerHTML = renderApprovalsTab();
    }
  }

  // =========================================================================
  // Tab 1: My Work & Daily Plan
  // =========================================================================
  function renderMyWorkTab() {
    const admin = isTaskAdmin();
    const exec = isExecutiveLeader();
    const isViewingStaff = exec && tm.adminSelectedEmployeeId && tm.adminSelectedEmployeeId !== 'self';
    const viewedMember = isViewingStaff ? tm.teamMembers.find(m => String(m.employee_id) === String(tm.adminSelectedEmployeeId)) : null;

    const cap = (isViewingStaff ? tm.adminSelectedEmployeeCapacity : tm.capacity) || {
      effectiveCapacity: 480,
      dailyWorkloadTargetMinutes: 288,
      taskAssignmentsTargetMinutes: 192,
      totalPlannedMinutes: 0,
      crmMinutes: 0,
      taskAllocMinutes: 0,
      actualMinutesWorked: 0,
      plannedAllocationPct: 0,
      dailyWorkloadPct: 0,
      taskAssignmentsPct: 0,
      remainingAssignableMinutes: 480,
      remainingTaskQuotaMinutes: 192,
      isOverAllocated: false
    };

    const crm = (isViewingStaff ? tm.adminSelectedEmployeeCrm : tm.crmWorkload) || { items: [], totalEstimatedMinutes: 0, actualLoggedMinutes: 0, teamName: '' };

    // Calculate percentage segments for 480-minute bar (8h actual working)
    const totalCap = cap.effectiveCapacity || 480;
    const crmPct = Math.min(100, Math.round((cap.crmMinutes / totalCap) * 100));
    const tasksPct = Math.min(100 - crmPct, Math.round((cap.taskAllocMinutes / totalCap) * 100));
    const actualPct = Math.min(100, Math.round((cap.actualMinutesWorked / totalCap) * 100));

    // Overdue tasks count
    const targetTasks = isViewingStaff
      ? tm.tasks.filter(t => String(t.owner_employee_id) === String(tm.adminSelectedEmployeeId))
      : tm.myTasks;

    const overdueTasks = targetTasks.filter(t => t.is_overdue && t.status !== 'COMPLETED');
    const inProgressTasks = targetTasks.filter(t => t.status === 'IN_PROGRESS');
    const inReviewTasks = targetTasks.filter(t => t.status === 'IN_REVIEW' || t.status === 'REVIEW');
    const openTasks = targetTasks.filter(t => t.status === 'OPEN' || t.status === 'READY');
    const completedTasks = targetTasks.filter(t => t.status === 'COMPLETED');

    const statusFilter = tm.myWorkStatusFilter || 'active';
    const priorityFilter = tm.myWorkPriorityFilter || 'all';
    const searchQuery = (tm.myWorkSearch || '').trim().toLowerCase();
    const sortCol = tm.myWorkSortColumn || 'operational';
    const sortDir = tm.myWorkSortDirection || 'asc';
    const dirMultiplier = sortDir === 'desc' ? -1 : 1;

    let filteredTasks = targetTasks.filter(t => {
      // Status filter
      if (statusFilter === 'active') {
        if (t.status === 'COMPLETED' || t.status === 'CANCELLED') return false;
      } else if (statusFilter === 'OPEN') {
        if (t.status !== 'OPEN' && t.status !== 'READY') return false;
      } else if (statusFilter === 'IN_PROGRESS') {
        if (t.status !== 'IN_PROGRESS') return false;
      } else if (statusFilter === 'IN_REVIEW' || statusFilter === 'REVIEW') {
        if (t.status !== 'IN_REVIEW' && t.status !== 'REVIEW') return false;
      } else if (statusFilter === 'COMPLETED') {
        if (t.status !== 'COMPLETED') return false;
      } else if (statusFilter === 'OVERDUE') {
        if (!t.is_overdue || t.status === 'COMPLETED') return false;
      }

      // Priority filter
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) {
        return false;
      }

      // Search filter
      if (searchQuery) {
        const code = (t.task_code || '').toLowerCase();
        const title = (t.title || '').toLowerCase();
        const prevOwner = (t.previous_owner_name || '').toLowerCase();
        if (!code.includes(searchQuery) && !title.includes(searchQuery) && !prevOwner.includes(searchQuery)) {
          return false;
        }
      }

      return true;
    });

    const priorityWeight = { 'CRITICAL': 4, 'HIGH': 3, 'NORMAL': 2, 'LOW': 1 };

    filteredTasks.sort((a, b) => {
      if (sortCol === 'operational') {
        // 1. Completed tasks sink to the bottom
        const isCompA = a.status === 'COMPLETED' ? 1 : 0;
        const isCompB = b.status === 'COMPLETED' ? 1 : 0;
        if (isCompA !== isCompB) return isCompA - isCompB;

        // 2. Overdue tasks float to top
        const isOverdueA = (a.is_overdue && a.status !== 'COMPLETED') ? 1 : 0;
        const isOverdueB = (b.is_overdue && b.status !== 'COMPLETED') ? 1 : 0;
        if (isOverdueA !== isOverdueB) return isOverdueB - isOverdueA;

        // 3. In Progress tasks next
        const isInProgA = a.status === 'IN_PROGRESS' ? 1 : 0;
        const isInProgB = b.status === 'IN_PROGRESS' ? 1 : 0;
        if (isInProgA !== isInProgB) return isInProgB - isInProgA;

        // 4. Due Date ASC (earlier deadlines first)
        if (a.due_date && b.due_date) {
          const diff = new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
          if (diff !== 0) return diff;
        } else if (a.due_date && !b.due_date) {
          return -1;
        } else if (!a.due_date && b.due_date) {
          return 1;
        }

        // 5. Priority Weight DESC
        const pA = priorityWeight[a.priority] || 0;
        const pB = priorityWeight[b.priority] || 0;
        if (pA !== pB) return pB - pA;

        // 6. Fallback created_at DESC
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
      }

      if (sortCol === 'task_code') {
        return (a.task_code || '').localeCompare(b.task_code || '') * dirMultiplier;
      }
      if (sortCol === 'title') {
        return (a.title || '').localeCompare(b.title || '') * dirMultiplier;
      }
      if (sortCol === 'priority') {
        const pA = priorityWeight[a.priority] || 0;
        const pB = priorityWeight[b.priority] || 0;
        return (pA - pB) * dirMultiplier;
      }
      if (sortCol === 'status') {
        return (a.status || '').localeCompare(b.status || '') * dirMultiplier;
      }
      if (sortCol === 'due_date') {
        const timeA = a.due_date ? new Date(a.due_date).getTime() : (dirMultiplier > 0 ? 9999999999999 : 0);
        const timeB = b.due_date ? new Date(b.due_date).getTime() : (dirMultiplier > 0 ? 9999999999999 : 0);
        return (timeA - timeB) * dirMultiplier;
      }
      if (sortCol === 'actual_minutes') {
        return ((a.actual_minutes || 0) - (b.actual_minutes || 0)) * dirMultiplier;
      }

      return 0;
    });

    const hasActiveFilters = (statusFilter !== 'active' || priorityFilter !== 'all' || searchQuery !== '' || sortCol !== 'operational');

    function renderSortHeader(label, colKey, widthStyle) {
      const isCurrent = (tm.myWorkSortColumn === colKey);
      const indicator = isCurrent
        ? (tm.myWorkSortDirection === 'asc' ? '▲' : '▼')
        : '↕';
      return `
        <th class="sortable" onclick="tmSortMyWorkBy('${colKey}')" ${widthStyle ? `style="${widthStyle}"` : ''} title="Click to sort by ${label}">
          ${label}
          <span class="tm-sort-indicator ${isCurrent ? 'active' : ''}">${indicator}</span>
        </th>
      `;
    }

    const loggedInStaffName = (typeof session !== 'undefined' && session && session.name) ? session.name : 'Current User';
    const loggedInStaffDept = (typeof session !== 'undefined' && session && (session.title || session.team)) ? (session.title || session.team) : 'Staff';

    return `
    <div style="display:flex;flex-direction:column;gap:20px;">
      <!-- Staff Daily Plan & Workload Switcher -->
      <div style="background:#FFF;border:1.5px solid var(--border);border-radius:14px;padding:12px 18px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <span style="font-size:13.5px;font-weight:700;color:var(--navy);">👤 Select Staff Daily Workload &amp; Capacity:</span>
          ${exec ? `
          <select onchange="tmSelectAdminResourceView(this.value)" style="padding:7px 14px;border:1.5px solid var(--cyan);border-radius:8px;font-weight:700;background:#F0F9FF;color:var(--navy);font-size:13.5px;">
            <option value="self" ${(!tm.adminSelectedEmployeeId || tm.adminSelectedEmployeeId === 'self') ? 'selected' : ''}>
              ⭐ My Own Work Plan (${escHtml(loggedInStaffDept)})
            </option>
            ${tm.teamMembers.filter(m => !isExecutive(m)).map(m => `
              <option value="${m.employee_id}" ${String(tm.adminSelectedEmployeeId) === String(m.employee_id) ? 'selected' : ''}>
                👤 ${escHtml(m.name)} (${escHtml(m.department || 'Staff')})
              </option>
            `).join('')}
          </select>
          ` : `
          <select disabled style="padding:7px 14px;border:1.5px solid #CBD5E1;border-radius:8px;font-weight:700;background:#F8FAFC;color:#334155;font-size:13.5px;cursor:not-allowed;" title="Locked to logged-in employee">
            <option selected>
              👤 ${escHtml(loggedInStaffName)} (${escHtml(loggedInStaffDept)})
            </option>
          </select>
          <span style="font-size:11.5px;background:#F1F5F9;color:#64748B;border:1px solid #CBD5E1;font-weight:700;padding:4px 9px;border-radius:6px;display:inline-flex;align-items:center;gap:5px;">
            🔒 Logged-in Staff (Non-editable)
          </span>
          `}
        </div>
        ${exec && viewedMember ? `
        <div style="display:flex;align-items:center;gap:12px;">
          <div style="text-align:right;">
            <span style="font-size:11px;color:var(--muted);font-weight:700;text-transform:uppercase;">Free Hours Available: </span>
            <strong style="font-size:15px;color:${cap.remainingAssignableMinutes > 0 ? '#059669' : '#DC2626'};">
              ${cap.remainingAssignableMinutes > 0 ? formatMins(cap.remainingAssignableMinutes) + ' Free' : '0m Free'}
            </strong>
          </div>
          <button class="btn btn-sm" onclick="tmAssignTaskToEmployee('${viewedMember.employee_id}', '${escHtml(viewedMember.name)}', ${viewedMember.team_id || 2}, ${cap.remainingAssignableMinutes})" style="background:var(--cyan);color:#0F0147;font-weight:800;padding:7px 14px;border-radius:8px;display:flex;align-items:center;gap:6px;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="width:15px;height:15px;"><path d="M12 5v14M5 12h14"/></svg>
            + Assign Task &amp; Allocate
          </button>
        </div>
        ` : ''}
      </div>

      <!-- 8-Hour Capacity Card -->
      <div class="capacity-card">
        <div class="capacity-head">
          <div class="capacity-title">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:20px;height:20px;"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            ${viewedMember ? escHtml(viewedMember.name) + "'s" : "Today's"} 8-Hour Capacity &amp; Utilization
          </div>
          <span class="capacity-badge ${cap.isOnLeave ? 'on-leave' : cap.isOverAllocated ? 'over-allocated' : ''}">
            ${cap.isOnLeave 
              ? `🏖️ On Leave Today · ${cap.plannedAllocationPct}% Planned (${formatMins(cap.totalPlannedMinutes)})` 
              : (cap.isOverAllocated ? '⚠️ Over-Allocated (' + cap.plannedAllocationPct + '%)' : cap.plannedAllocationPct + '% Planned (' + formatMins(cap.totalPlannedMinutes) + ' / 8h)')}
          </span>
        </div>

        ${cap.isOnLeave ? `
        <div style="background:rgba(245, 158, 11, 0.15);border:1px solid rgba(245, 158, 11, 0.4);border-radius:8px;padding:8px 12px;font-size:12.5px;color:#FDE68A;display:flex;align-items:center;gap:8px;margin-bottom:10px;">
          <span>🏖️</span>
          <span><strong>Approved Leave:</strong> ${viewedMember ? escHtml(viewedMember.name) : 'Employee'} has an approved ${escHtml(cap.leaveDetails?.duration || 'full-day')} leave today${cap.leaveDetails?.reason ? `: "${escHtml(cap.leaveDetails.reason)}"` : ''}. Planned workload: ${formatMins(cap.totalPlannedMinutes)} (${cap.plannedAllocationPct}%).</span>
        </div>
        ` : ''}

        <div style="font-size:12px;color:rgba(255,255,255,0.85);margin-top:-6px;display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <span>🕒 <strong>8 Working Hours</strong> (Lunch &amp; 1h break excluded)</span>
          <span>🎯 Budget: <strong style="color:#7DD3FC;">60% Daily Workload</strong> (4h 48m) · <strong style="color:#C7D2FE;">40% Other Tasks</strong> (3h 12m)</span>
        </div>

        <div class="capacity-bar-wrap" style="position:relative;">
          <div class="cap-seg-crm" style="width:${crmPct}%;" title="Daily Workload (CRM): ${formatMins(cap.crmMinutes)} (Target 60%: 4h 48m)"></div>
          <div class="cap-seg-tasks" style="width:${tasksPct}%;" title="Other Tasks: ${formatMins(cap.taskAllocMinutes)} (Target 40%: 3h 12m)"></div>
          <div style="position:absolute;left:60%;top:0;bottom:0;width:2px;background:rgba(255,255,255,0.65);z-index:2;" title="60% Daily Workload Guideline (4h 48m)"></div>
        </div>

        <div class="capacity-stats-grid">
          <div class="cap-stat-item">
            <span class="cap-stat-label">Daily Baseline</span>
            <span class="cap-stat-value">8h 00m</span>
          </div>
          <div class="cap-stat-item">
            <span class="cap-stat-label">Daily Workload (60%)</span>
            <span class="cap-stat-value" style="color:var(--cyan);">${formatMins(cap.crmMinutes)} <span style="font-size:11px;opacity:0.8;">/ 4h 48m</span></span>
          </div>
          <div class="cap-stat-item">
            <span class="cap-stat-label">Other Tasks (40%)</span>
            <span class="cap-stat-value" style="color:#A5B4FC;">${formatMins(cap.taskAllocMinutes)} <span style="font-size:11px;opacity:0.8;">/ 3h 12m</span></span>
          </div>
          <div class="cap-stat-item">
            <span class="cap-stat-label">Actual Logged</span>
            <span class="cap-stat-value" style="color:#34D399;">${formatMins(cap.actualMinutesWorked)}</span>
          </div>
          <div class="cap-stat-item">
            <span class="cap-stat-label">Remaining Free</span>
            <span class="cap-stat-value" style="color:${cap.isOnLeave ? '#FDE68A' : cap.remainingAssignableMinutes > 0 ? '#38B6FF' : '#F87171'};font-weight:700;">
              ${cap.isOnLeave ? '🏖️ On Leave' : formatMins(cap.remainingAssignableMinutes)}
            </span>
          </div>
        </div>
      </div>

      <!-- Overdue Red Alert Banner (if any) -->
      ${overdueTasks.length > 0 ? `
      <div style="background:#FEF2F2;border:1.5px solid #F87171;border-radius:14px;padding:14px 18px;display:flex;align-items:center;gap:14px;">
        <span style="font-size:22px;">🚨</span>
        <div style="flex:1;">
          <strong style="color:#991B1B;font-size:14px;">Action Required: ${viewedMember ? escHtml(viewedMember.name) + ' has' : 'You have'} ${overdueTasks.length} overdue task(s)!</strong>
          <p style="color:#B91C1C;font-size:13px;margin:2px 0 0 0;">These tasks have passed their target completion timeframe. Please update their progress or complete them immediately.</p>
        </div>
        <button class="btn btn-sm" style="background:#EF4444;color:#FFF;border-radius:8px;font-weight:700;" onclick="tmFilterOverdue()">
          View Overdue
        </button>
      </div>` : ''}

      <!-- CRM Regular Workload Section -->
      ${renderCrmWorkloadSection(crm)}

      <!-- Tasks Data Table Section -->
      <div class="card" style="padding:22px;background:#FFF;border-radius:16px;border:1px solid var(--border);">
        <div class="tm-table-toolbar">
          <div>
            <h3 style="font-size:16px;font-weight:700;color:var(--navy);display:flex;align-items:center;gap:8px;margin:0;">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:18px;height:18px;color:var(--cyan);"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
              ${viewedMember ? escHtml(viewedMember.name) + "'s Tasks" : "My Assigned Tasks"}
              <span style="font-size:13px;font-weight:600;color:var(--muted);">(${filteredTasks.length}${filteredTasks.length !== targetTasks.length ? ` shown of ${targetTasks.length}` : ''})</span>
            </h3>
            <div style="font-size:12.5px;color:var(--muted);margin-top:3px;">
              In Progress: <strong style="color:#D97706;">${inProgressTasks.length}</strong> · In Review: <strong style="color:#7C3AED;">${inReviewTasks.length}</strong> · Open: <strong style="color:#0284C7;">${openTasks.length}</strong> · Completed: <strong style="color:#059669;">${completedTasks.length}</strong>${overdueTasks.length > 0 ? ` · Overdue: <strong style="color:#DC2626;">${overdueTasks.length}</strong>` : ''}
            </div>
          </div>

          <div class="tm-table-controls">
            <!-- Search Input -->
            <input
              type="text"
              id="tmMyWorkSearchInput"
              class="tm-table-search"
              placeholder="🔍 Search code, title..."
              value="${escHtml(tm.myWorkSearch || '')}"
              oninput="tmSetMyWorkSearch(this.value)"
            />

            <!-- Status Filter Dropdown -->
            <select class="tm-table-select" onchange="tmSetMyWorkStatusFilter(this.value)" title="Filter tasks by status">
              <option value="active" ${statusFilter === 'active' ? 'selected' : ''}>🎯 Active (Open, In Progress, In Review)</option>
              <option value="all" ${statusFilter === 'all' ? 'selected' : ''}>📋 All Tasks (${targetTasks.length})</option>
              <option value="IN_PROGRESS" ${statusFilter === 'IN_PROGRESS' ? 'selected' : ''}>⚡ In Progress (${inProgressTasks.length})</option>
              <option value="IN_REVIEW" ${statusFilter === 'IN_REVIEW' || statusFilter === 'REVIEW' ? 'selected' : ''}>👁️ In Review (${inReviewTasks.length})</option>
              <option value="OPEN" ${statusFilter === 'OPEN' ? 'selected' : ''}>📂 Open / Ready (${openTasks.length})</option>
              <option value="OVERDUE" ${statusFilter === 'OVERDUE' ? 'selected' : ''}>🚨 Overdue (${overdueTasks.length})</option>
              <option value="COMPLETED" ${statusFilter === 'COMPLETED' ? 'selected' : ''}>✅ Completed (${completedTasks.length})</option>
            </select>

            <!-- Priority Filter Dropdown -->
            <select class="tm-table-select" onchange="tmSetMyWorkPriorityFilter(this.value)" title="Filter tasks by priority">
              <option value="all" ${priorityFilter === 'all' ? 'selected' : ''}>All Priorities</option>
              <option value="CRITICAL" ${priorityFilter === 'CRITICAL' ? 'selected' : ''}>🔥 Critical</option>
              <option value="HIGH" ${priorityFilter === 'HIGH' ? 'selected' : ''}>⚡ High</option>
              <option value="NORMAL" ${priorityFilter === 'NORMAL' ? 'selected' : ''}>🔹 Normal</option>
              <option value="LOW" ${priorityFilter === 'LOW' ? 'selected' : ''}>☕ Low</option>
            </select>

            ${hasActiveFilters ? `
              <button class="btn btn-sm" onclick="tmResetMyWorkFilters()" style="background:#F1F5F9;color:#475569;border-radius:8px;font-size:12px;font-weight:600;padding:7px 11px;" title="Reset filters to default active view">
                🔄 Reset
              </button>
            ` : ''}
          </div>
        </div>

        ${targetTasks.length === 0 ? `
          <div style="text-align:center;padding:36px;color:var(--muted);">
            <div style="font-size:32px;margin-bottom:8px;">☕</div>
            <p style="font-weight:600;font-size:14.5px;">No tasks currently assigned.</p>
            <p style="font-size:13px;">Create a new task or check the CRM regular workload above.</p>
          </div>
        ` : filteredTasks.length === 0 ? `
          <div style="text-align:center;padding:40px 20px;color:var(--muted);background:#F8FAFC;border-radius:12px;border:1px dashed var(--border);margin-top:10px;">
            <div style="font-size:32px;margin-bottom:8px;">🔍</div>
            <p style="font-weight:700;font-size:14.5px;color:var(--navy);margin:0 0 6px 0;">No tasks found matching your filter criteria</p>
            <p style="font-size:13px;margin:0 0 16px 0;">Try adjusting your status or priority filter, or clear your search query.</p>
            <button class="btn btn-sm" onclick="tmResetMyWorkFilters()" style="background:var(--cyan);color:#0F0147;font-weight:700;padding:7px 16px;border-radius:8px;">
              Reset Filters to Active
            </button>
          </div>
        ` : `
          <div class="tm-table-wrap">
            <table class="tm-data-table">
              <thead>
                <tr>
                  ${renderSortHeader('Code', 'task_code', 'width:130px;')}
                  ${renderSortHeader('Task Title &amp; Details', 'title')}
                  ${renderSortHeader('Priority', 'priority', 'width:110px;')}
                  ${renderSortHeader('Status', 'status', 'width:135px;')}
                  ${renderSortHeader('Due Date', 'due_date', 'width:140px;')}
                  ${renderSortHeader('Logged / Est', 'actual_minutes', 'width:125px;')}
                  <th style="width:110px;text-align:right;">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${filteredTasks.map(t => {
                  const dueStatus = getDueStatus(t.due_date, t.status);
                  const isOverdue = dueStatus.isOverdue;
                  const isCompleted = (t.status === 'COMPLETED');
                  const isTimerRunning = isTaskTimerRunning(t.id);
                  const isApprovalPending = (t.approval_status === 'PENDING');
                  const rowClass = isOverdue ? 'is-overdue-row' : (isCompleted ? 'is-completed-row' : '');

                  const contributorBadge = (t.contributor_count && t.contributor_count > 1)
                    ? `<span class="badge-contributor" title="Worked on by ${t.contributor_count} persons">👥 ${t.contributor_count}</span>`
                    : '';
                  const handoffBadge = t.previous_owner_name
                    ? `<span class="badge-handoff" title="Handed off from ${escHtml(t.previous_owner_name)}">🔀 ${escHtml(t.previous_owner_name.split(' ')[0])}</span>`
                    : '';
                  const approvalBadge = isApprovalPending
                    ? `<span style="font-size:11px;background:#FEF3C7;color:#92400E;padding:2px 7px;border-radius:4px;font-weight:700;">Pending Approval</span>`
                    : '';

                  const statusIcon = isCompleted ? '✓' : (t.status === 'IN_PROGRESS' ? '⚡' : '●');
                  const statusClass = (t.status || '').toLowerCase().replace('-', '_');

                  return `
                  <tr class="${rowClass}" onclick="tmOpenTaskDetails('${t.id}')">
                    <td>
                      <span class="task-code" style="font-weight:700;">${escHtml(t.task_code)}</span>
                    </td>
                    <td>
                      <div style="display:flex;flex-direction:column;gap:3px;">
                        <strong style="color:var(--navy);font-size:13.5px;line-height:1.35;">${escHtml(t.title)}</strong>
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                          ${handoffBadge}
                          ${contributorBadge}
                          ${approvalBadge}
                        </div>
                      </div>
                    </td>
                    <td>
                      <span class="badge-priority ${t.priority.toLowerCase()}">${escHtml(t.priority)}</span>
                    </td>
                    <td>
                      <span class="badge-status ${statusClass}">${statusIcon} ${escHtml((t.status || '').replace('_', ' '))}</span>
                      ${(t.status === 'IN_REVIEW' || t.status === 'REVIEW') && t.reviewer_name ? `
                        <div style="font-size:11px;color:#6D28D9;font-weight:600;margin-top:3px;display:flex;align-items:center;gap:3px;">
                          <span>👁️</span> <span>Reviewer: ${escHtml(t.reviewer_name.split(' ')[0])}</span>
                        </div>
                      ` : ''}
                    </td>
                    <td>
                      <div>
                        <div style="font-weight:600;font-size:12.5px;color:${isOverdue ? '#DC2626' : 'var(--navy)'};">
                          ${t.due_date ? new Date(t.due_date).toLocaleDateString() : '<span style="color:var(--muted);font-weight:normal;">None</span>'}
                        </div>
                        ${dueStatus.badgeHtml ? `<div style="margin-top:2px;">${dueStatus.badgeHtml}</div>` : ''}
                      </div>
                    </td>
                    <td>
                      <div style="white-space:nowrap;font-size:12.5px;">
                        <strong style="color:var(--navy);">${formatMins(t.actual_minutes || 0)}</strong>
                        ${(t.estimated_minutes && t.estimated_minutes > 0) ? `<span style="font-size:11px;color:var(--muted);"> / ${formatMins(t.estimated_minutes)}</span>` : ''}
                      </div>
                    </td>
                    <td onclick="event.stopPropagation()">
                      <div style="display:flex;align-items:center;gap:6px;justify-content:flex-end;">
                        ${isApprovalPending ? `
                          <button class="btn btn-sm" disabled style="opacity:0.5;font-size:11px;padding:4px 8px;" title="Cannot start timer until task is approved">
                            🔒 Locked
                          </button>
                        ` : isTimerRunning ? `
                          <button class="btn btn-sm" style="background:#EF4444;color:#FFF;border-radius:6px;font-weight:700;font-size:11px;padding:4px 8px;" onclick="tmStopTimer('${t.id}')">
                            ⏹ Stop
                          </button>
                        ` : isCompleted ? `
                          <button class="btn btn-sm btn-secondary" style="border-radius:6px;font-weight:600;font-size:11px;padding:4px 8px;" onclick="tmOpenTaskDetails('${t.id}')">
                            👁️ View
                          </button>
                        ` : `
                          <button class="btn btn-sm btn-secondary" style="border-radius:6px;font-weight:600;font-size:11px;padding:4px 8px;" onclick="tmStartTimer('${t.id}')">
                            ▶ Start
                          </button>
                        `}
                        <button class="btn btn-sm" style="background:#F1F5F9;color:#334155;border-radius:6px;font-size:11px;padding:4px 7px;" title="View Details" onclick="tmOpenTaskDetails('${t.id}')">
                          👁️
                        </button>
                      </div>
                    </td>
                  </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    </div>
    `;
  }

  function renderCrmWorkloadSection(customCrm) {
    const crm = customCrm || tm.crmWorkload || { items: [], totalEstimatedMinutes: 0, actualLoggedMinutes: 0, teamName: '' };
    if (!crm.items || crm.items.length === 0) {
      return '';
    }

    const todayItems = crm.items.filter(it => it.isScheduledToday);
    const otherItems = crm.items.filter(it => !it.isScheduledToday);
    const displayItems = [...todayItems, ...otherItems];

    return `
    <div class="card" style="padding:20px;background:#F8FAFC;border-radius:16px;border:1px solid #E2E8F0;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px;">
        <div style="display:flex;align-items:center;gap:8px;">
          <span style="font-size:18px;">📋</span>
          <strong style="font-size:15px;color:var(--navy);">CRM Daily Workload — ${escHtml(crm.teamName || 'Operations')}</strong>
          <span style="font-size:12px;background:#EBF7FF;color:#0284C7;padding:3px 9px;border-radius:999px;font-weight:700;">
            ${crm.items.length} active (${todayItems.length} scheduled today · ${formatMins(crm.totalEstimatedMinutes)})
          </span>
        </div>
        <div style="font-size:12.5px;color:var(--muted);">
          Today's Scheduled Effort: <strong>${formatMins(crm.totalEstimatedMinutes)}</strong> · Logged Today: <strong>${formatMins(crm.actualLoggedMinutes)}</strong>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(260px, 1fr));gap:10px;">
        ${displayItems.slice(0, 8).map(it => {
          const isMenteeCall = (it.source === 'CRM_MENTEES' || it.source === 'CRM_CONVERSION');
          let sourceLabel = '';
          let badgeHtml = '';

          if (isMenteeCall) {
            sourceLabel = `<span style="font-size:11px;font-weight:700;color:#0284C7;text-transform:uppercase;">CRM MENTEE</span>`;
            badgeHtml = it.isScheduledToday
              ? `<span style="font-size:11px;background:#ECFDF5;color:#047857;padding:2px 7px;border-radius:4px;font-weight:700;">📞 Mentee Call (30m)</span>`
              : `<span style="font-size:11px;background:#F1F5F9;color:#64748B;padding:2px 7px;border-radius:4px;font-weight:600;">📞 Call: ${escHtml(it.assignedDay || 'Assigned')}</span>`;
          } else if (it.source === 'EVENT_WORK') {
            sourceLabel = `<span style="font-size:11px;font-weight:700;color:#B45309;text-transform:uppercase;">EVENT WORK</span>`;
            const dur = formatMins(it.estimatedMinutes || 60);
            badgeHtml = it.isScheduledToday
              ? `<span style="font-size:11px;background:#FEF3C7;color:#92400E;padding:2px 7px;border-radius:4px;font-weight:700;">🎯 Event Task (${dur})</span>`
              : `<span style="font-size:11px;background:#F1F5F9;color:#64748B;padding:2px 7px;border-radius:4px;font-weight:600;">🎯 Scheduled Task (${dur})</span>`;
          } else if (it.source === 'CRM_SALES') {
            sourceLabel = `<span style="font-size:11px;font-weight:700;color:#1D4ED8;text-transform:uppercase;">SALES LEAD</span>`;
            badgeHtml = `<span style="font-size:11px;background:#EFF6FF;color:#1D4ED8;padding:2px 7px;border-radius:4px;font-weight:700;">💼 Lead Pipeline (15m)</span>`;
          } else if (it.source === 'CRM_DIGITAL') {
            sourceLabel = `<span style="font-size:11px;font-weight:700;color:#7C3AED;text-transform:uppercase;">DIGITAL</span>`;
            badgeHtml = `<span style="font-size:11px;background:#F5F3FF;color:#6D28D9;padding:2px 7px;border-radius:4px;font-weight:700;">🎨 Deliverable (60m)</span>`;
          } else {
            sourceLabel = `<span style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;">${escHtml(it.source)}</span>`;
            badgeHtml = `<span style="font-size:11px;background:#F1F5F9;color:#475569;padding:2px 7px;border-radius:4px;font-weight:600;">📋 Task (${formatMins(it.estimatedMinutes || 30)})</span>`;
          }

          return `
          <div style="background:#FFF;border:1px solid ${it.isScheduledToday ? '#A7F3D0' : '#E2E8F0'};box-shadow:${it.isScheduledToday ? '0 1px 3px rgba(16,185,129,0.1)' : 'none'};border-radius:10px;padding:12px 14px;display:flex;flex-direction:column;gap:6px;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;">
              ${sourceLabel}
              ${badgeHtml}
            </div>
            <strong style="font-size:13.5px;color:var(--navy);line-height:1.3;">${escHtml(it.title)}</strong>
            <div style="font-size:12px;color:var(--muted);">${escHtml(it.detail || '')}</div>
          </div>
          `;
        }).join('')}
      </div>
      ${displayItems.length > 8 ? `
        <div style="text-align:center;margin-top:10px;font-size:12.5px;color:var(--muted);">
          + ${displayItems.length - 8} more assigned CRM items
        </div>
      ` : ''}
    </div>
    `;
  }

  function renderTaskListItem(t) {
    const dueStatus = getDueStatus(t.due_date, t.status);
    const isOverdue = dueStatus.isOverdue;
    const isTimerRunning = isTaskTimerRunning(t.id);
    const runningTimer = getTaskTimer(t.id);
    const isApprovalPending = t.approval_status === 'PENDING';

    const timeDisplay = (t.estimated_minutes && t.estimated_minutes > 0)
      ? `⏱️ <strong>${formatMins(t.actual_minutes || 0)}</strong> / ${formatMins(t.estimated_minutes)}`
      : `⏱️ <strong>${formatMins(t.actual_minutes || 0)}</strong> logged`;

    const contributorBadge = (t.contributor_count && t.contributor_count > 1)
      ? `<span class="badge-contributor" title="Worked on by ${t.contributor_count} persons">👥 ${t.contributor_count} staff</span>`
      : '';

    const handoffBadge = t.previous_owner_name
      ? `<span class="badge-handoff" title="Handed off from ${escHtml(t.previous_owner_name)}">🔀 From: ${escHtml(t.previous_owner_name.split(' ')[0])}</span>`
      : '';

    return `
    <div class="task-card ${isOverdue ? 'is-overdue' : ''}" style="margin:0;" onclick="tmOpenTaskDetails('${t.id}')">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
        <div style="display:flex;align-items:center;gap:12px;flex:1;min-width:240px;">
          <!-- Status icon button -->
          <div style="width:34px;height:34px;border-radius:8px;background:${t.status === 'COMPLETED' ? '#ECFDF5' : '#F1F5F9'};display:flex;align-items:center;justify-content:center;color:${t.status === 'COMPLETED' ? '#10B981' : '#64748B'};">
            ${t.status === 'COMPLETED' ? '✓' : '●'}
          </div>
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:2px;flex-wrap:wrap;">
              <span class="task-code">${escHtml(t.task_code)}</span>
              <span class="badge-priority ${t.priority.toLowerCase()}">${escHtml(t.priority)}</span>
              ${handoffBadge}
              ${contributorBadge}
              ${dueStatus.badgeHtml}
              ${(t.status === 'IN_REVIEW' || t.status === 'REVIEW') && t.reviewer_name ? `<span style="font-size:11px;background:#EDE9FE;color:#6D28D9;padding:2px 7px;border-radius:4px;font-weight:700;">👁️ Reviewer: ${escHtml(t.reviewer_name.split(' ')[0])}</span>` : ''}
              ${isApprovalPending ? `<span style="font-size:11px;background:#FEF3C7;color:#92400E;padding:2px 7px;border-radius:4px;font-weight:700;">Pending Approval</span>` : ''}
            </div>
            <strong style="font-size:14px;color:var(--navy);">${escHtml(t.title)}</strong>
          </div>
        </div>

        <div style="display:flex;align-items:center;gap:12px;" onclick="event.stopPropagation()">
          <div style="font-size:12.5px;color:var(--muted);text-align:right;">
            <div>${timeDisplay}</div>
            <div style="font-size:11.5px;color:${dueStatus.isOverdue ? '#EF4444' : (dueStatus.isDueToday ? '#D97706' : 'var(--muted)')};">
              Due: ${t.due_date ? new Date(t.due_date).toLocaleDateString() : 'None'}
            </div>
          </div>

          <!-- Timer Button -->
          ${isApprovalPending ? `
            <button class="btn btn-sm" disabled style="opacity:0.5;font-size:12px;" title="Cannot start timer until task is approved">
              🔒 Locked
            </button>
          ` : isTimerRunning ? `
            <button class="btn btn-sm" style="background:#EF4444;color:#FFF;border-radius:8px;font-weight:700;" onclick="tmStopTimer('${t.id}')">
              ⏹ Stop
            </button>
          ` : `
            <button class="btn btn-sm btn-secondary" style="border-radius:8px;font-weight:600;" onclick="tmStartTimer('${t.id}')">
              ▶ Start
            </button>
          `}
        </div>
      </div>
    </div>
    `;
  }

  // =========================================================================
  // Tab 2: Task Board (Kanban)
  // =========================================================================
  function renderBoardTab() {
    const admin = isTaskAdmin();
    const myEmpId = (session && (session.employeeId || session.employee_id)) || null;

    // Filter tasks
    let filtered = tm.tasks;
    if (admin) {
      if (tm.assigneeFilter && tm.assigneeFilter !== 'all') {
        filtered = filtered.filter(t => String(t.owner_employee_id) === String(tm.assigneeFilter));
      }
    } else {
      // Regular employee can see tasks assigned to them, created by them, or reviewing
      filtered = filtered.filter(t => 
        Number(t.owner_employee_id) === Number(myEmpId) ||
        Number(t.created_by_employee_id) === Number(myEmpId) ||
        Number(t.creator_user_id) === Number(myEmpId) ||
        Number(t.reviewer_employee_id) === Number(myEmpId)
      );
    }

    // Assigned By (Created By) Filter
    if (tm.assignedByFilter && tm.assignedByFilter !== 'all') {
      filtered = filtered.filter(t => {
        const creatorId = String(t.created_by_employee_id || t.creator_user_id || '');
        const creatorName = String(t.creator_name || t.created_by_name || '').toLowerCase();
        const target = String(tm.assignedByFilter).toLowerCase();
        const targetMember = (tm.teamMembers || []).find(m => String(m.employee_id) === target || String(m.id) === target);
        const targetMemberName = targetMember ? String(targetMember.name).toLowerCase() : '';

        return creatorId === target || 
               creatorName.includes(target) || 
               (targetMemberName && (creatorName.includes(targetMemberName) || targetMemberName.includes(creatorName)));
      });
    }

    if (tm.teamFilter !== 'all') {
      filtered = filtered.filter(t => String(t.team_id) === String(tm.teamFilter));
    }
    if (tm.priorityFilter !== 'all') {
      filtered = filtered.filter(t => t.priority === tm.priorityFilter);
    }
    if (tm.dueDateFilter && tm.dueDateFilter !== 'all') {
      filtered = filtered.filter(t => filterByDueDate(t, tm.dueDateFilter));
    }
    if (tm.searchQuery) {
      const q = tm.searchQuery.toLowerCase();
      filtered = filtered.filter(t => t.title.toLowerCase().includes(q) || t.task_code.toLowerCase().includes(q));
    }

    // Extract unique assigners/creators for the filter dropdown
    const assignersMap = new Map();
    // 1. Any creator that actually created a task in current dataset
    tm.tasks.forEach(t => {
      const cid = t.created_by_employee_id || t.creator_user_id;
      const cname = t.creator_name || t.created_by_name;
      if (cid && cname && !assignersMap.has(String(cid))) {
        assignersMap.set(String(cid), cname);
      }
    });
    // 2. Include ALL active team members so any staff can be filtered
    const sortedMembers = [...(tm.teamMembers || [])].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    sortedMembers.forEach(m => {
      if (m.employee_id && m.name && !assignersMap.has(String(m.employee_id))) {
        assignersMap.set(String(m.employee_id), m.name);
      }
    });

    const selectedAssignerName = tm.assignedByFilter !== 'all' ? (assignersMap.get(String(tm.assignedByFilter)) || tm.assignedByFilter) : null;

    const colOpen = filtered.filter(t => t.status === 'OPEN' || t.status === 'READY');
    const colProgress = filtered.filter(t => t.status === 'IN_PROGRESS');
    const colReview = filtered.filter(t => t.status === 'IN_REVIEW' || t.status === 'REVIEW');
    const colCompleted = filtered.filter(t => t.status === 'COMPLETED');

    return `
    <div style="display:flex;flex-direction:column;gap:16px;">
      <!-- Filter Bar -->
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;background:#FFF;padding:14px 18px;border-radius:12px;border:1px solid var(--border);">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <input type="text" placeholder="Search tasks or code..." value="${escHtml(tm.searchQuery)}" oninput="tmSetBoardSearch(this.value)" style="padding:7px 14px;border:1px solid var(--border);border-radius:8px;width:200px;">
          
          ${admin ? `
          <!-- Resource / Staff Selector (Who is doing the task) -->
          <select onchange="tmSetAssigneeFilter(this.value)" style="padding:7px 12px;border:1.5px solid var(--cyan);border-radius:8px;font-weight:700;background:#F0F9FF;color:var(--navy);" title="Filter by assigned resource (Who does the task)">
            <option value="${myEmpId}" ${String(tm.assigneeFilter) === String(myEmpId) ? 'selected' : ''}>⭐ My Tasks (Assigned to Me)</option>
            <option value="all" ${tm.assigneeFilter === 'all' ? 'selected' : ''}>🌐 All Resources / Staff (${tm.teamMembers.length})</option>
            ${tm.teamMembers.filter(m => String(m.employee_id) !== String(myEmpId)).map(m => `
              <option value="${m.employee_id}" ${String(tm.assigneeFilter) === String(m.employee_id) ? 'selected' : ''}>
                👤 Assigned To: ${escHtml(m.name)} (${escHtml(m.department || 'Staff')})
              </option>
            `).join('')}
          </select>
          ` : ''}

          <!-- Assigned By Filter (Who assigned / created the task) -->
          <select onchange="tmSetAssignedByFilter(this.value)" style="padding:7px 12px;border:1.5px solid ${tm.assignedByFilter !== 'all' ? '#8B5CF6' : 'var(--border)'};border-radius:8px;font-weight:${tm.assignedByFilter !== 'all' ? '700' : '500'};background:${tm.assignedByFilter !== 'all' ? '#F5F3FF' : '#FFF'};color:${tm.assignedByFilter !== 'all' ? '#6D28D9' : 'inherit'};" title="Filter tasks by who assigned/created them">
            <option value="all" ${tm.assignedByFilter === 'all' ? 'selected' : ''}>✍️ All Assigners (Created By)</option>
            ${Array.from(assignersMap.entries()).map(([id, name]) => `
              <option value="${id}" ${String(tm.assignedByFilter) === String(id) ? 'selected' : ''}>
                ✍️ Assigned by: ${escHtml(name)}
              </option>
            `).join('')}
          </select>

          <select onchange="tmSetTeamFilter(this.value)" style="padding:7px 12px;border:1px solid var(--border);border-radius:8px;font-weight:500;">
            <option value="all" ${tm.teamFilter === 'all' ? 'selected' : ''}>All Teams</option>
            ${(tm.teams && tm.teams.length ? tm.teams : [
              { team_id: 1, team_name: 'Sales' },
              { team_id: 30, team_name: 'Tele Caller' },
              { team_id: 2, team_name: 'Accounts' },
              { team_id: 3, team_name: 'Operations' },
              { team_id: 4, team_name: 'Support' },
              { team_id: 21, team_name: 'Digital Marketing' },
              { team_id: 22, team_name: 'Service' }
            ]).map(tmItem => `
              <option value="${tmItem.team_id}" ${String(tm.teamFilter) === String(tmItem.team_id) ? 'selected' : ''}>
                ${escHtml(tmItem.team_name)}
              </option>
            `).join('')}
          </select>

          <select onchange="tmSetPriorityFilter(this.value)" style="padding:7px 12px;border:1px solid var(--border);border-radius:8px;font-weight:500;">
            <option value="all" ${tm.priorityFilter === 'all' ? 'selected' : ''}>All Priorities</option>
            <option value="CRITICAL" ${tm.priorityFilter === 'CRITICAL' ? 'selected' : ''}>Critical</option>
            <option value="HIGH" ${tm.priorityFilter === 'HIGH' ? 'selected' : ''}>High</option>
            <option value="NORMAL" ${tm.priorityFilter === 'NORMAL' ? 'selected' : ''}>Normal</option>
            <option value="LOW" ${tm.priorityFilter === 'LOW' ? 'selected' : ''}>Low</option>
          </select>

          <!-- Due Date Filter with clear keywords -->
          <select onchange="tmSetDueDateFilter(this.value)" style="padding:7px 12px;border:1.5px solid ${tm.dueDateFilter !== 'all' ? '#F59E0B' : 'var(--border)'};border-radius:8px;font-weight:${tm.dueDateFilter !== 'all' ? '700' : '500'};background:${tm.dueDateFilter !== 'all' ? '#FFFBEB' : '#FFF'};color:${tm.dueDateFilter !== 'all' ? '#B45309' : 'inherit'};">
            <option value="all" ${tm.dueDateFilter === 'all' ? 'selected' : ''}>📅 All Due Dates</option>
            <option value="overdue" ${tm.dueDateFilter === 'overdue' ? 'selected' : ''}>🚨 Overdue (Date Crossed)</option>
            <option value="due_today" ${tm.dueDateFilter === 'due_today' ? 'selected' : ''}>⏰ Due Today</option>
            <option value="due_soon" ${tm.dueDateFilter === 'due_soon' ? 'selected' : ''}>⚠️ Due Soon (Next 3 Days)</option>
            <option value="due_week" ${tm.dueDateFilter === 'due_week' ? 'selected' : ''}>📅 Due This Week (7 Days)</option>
            <option value="later" ${tm.dueDateFilter === 'later' ? 'selected' : ''}>⏳ Later (Beyond 7 Days)</option>
            <option value="no_due" ${tm.dueDateFilter === 'no_due' ? 'selected' : ''}>⚪ No Due Date</option>
          </select>
        </div>

        <div style="font-size:13px;color:var(--muted);">
          Showing <strong>${filtered.length}</strong> tasks ${admin ? (tm.assigneeFilter === 'all' ? 'for All Resources' : (String(tm.assigneeFilter) === String(myEmpId) ? 'for You (Default)' : 'for selected resource')) : 'assigned to you'}${selectedAssignerName ? ` · Assigned by <strong>${escHtml(selectedAssignerName)}</strong>` : ''}
        </div>
      </div>

      <!-- If Admin has selected a specific employee filter, show their Daily Workload & Free Hours Banner -->
      ${admin && tm.assigneeFilter !== 'all' ? renderFilteredEmployeeWorkloadBanner(filtered) : ''}

      <!-- Kanban Columns -->
      <div class="kanban-board">
        <!-- Open -->
        <div class="kanban-col">
          <div class="kanban-col-head">
            <span>Open &amp; Ready</span>
            <span class="badge-pill">${colOpen.length}</span>
          </div>
          ${colOpen.map(t => renderKanbanCard(t)).join('')}
        </div>

        <!-- In Progress -->
        <div class="kanban-col">
          <div class="kanban-col-head">
            <span>In Progress</span>
            <span class="badge-pill" style="background:#EBF7FF;color:#0284C7;">${colProgress.length}</span>
          </div>
          ${colProgress.map(t => renderKanbanCard(t)).join('')}
        </div>

        <!-- In Review -->
        <div class="kanban-col">
          <div class="kanban-col-head">
            <span>In Review</span>
            <span class="badge-pill" style="background:#F5F3FF;color:#7C3AED;">${colReview.length}</span>
          </div>
          ${colReview.map(t => renderKanbanCard(t)).join('')}
        </div>

        <!-- Completed -->
        <div class="kanban-col">
          <div class="kanban-col-head">
            <span>Completed</span>
            <span class="badge-pill" style="background:#ECFDF5;color:#059669;">${colCompleted.length}</span>
          </div>
          ${colCompleted.map(t => renderKanbanCard(t)).join('')}
        </div>
      </div>
    </div>
    `;
  }

  function renderKanbanCard(t) {
    const dueStatus = getDueStatus(t.due_date, t.status);
    const isOverdue = dueStatus.isOverdue;
    const isApprovalPending = t.approval_status === 'PENDING';

    const timeDisplay = (t.estimated_minutes && t.estimated_minutes > 0)
      ? `${formatMins(t.actual_minutes || 0)}/${formatMins(t.estimated_minutes)}`
      : `${formatMins(t.actual_minutes || 0)} logged`;

    const contributorBadge = (t.contributor_count && t.contributor_count > 1)
      ? `<span class="badge-contributor" title="Worked on by ${t.contributor_count} persons">👥 ${t.contributor_count}</span>`
      : '';

    const handoffBadge = t.previous_owner_name
      ? `<span class="badge-handoff" title="Handed off from ${escHtml(t.previous_owner_name)}">🔀 From: ${escHtml(t.previous_owner_name.split(' ')[0])}</span>`
      : '';

    return `
    <div class="task-card ${isOverdue ? 'is-overdue' : ''}" onclick="tmOpenTaskDetails('${t.id}')">
      <div class="task-card-header">
        <span class="task-code">${escHtml(t.task_code)}</span>
        <div style="display:flex;align-items:center;gap:4px;">
          ${handoffBadge}
          ${contributorBadge}
          <span class="badge-priority ${t.priority.toLowerCase()}">${escHtml(t.priority)}</span>
        </div>
      </div>

      <div class="task-card-title">${escHtml(t.title)}</div>

      ${dueStatus.badgeHtml ? `
        <div>${dueStatus.badgeHtml}</div>
      ` : ''}

      ${isApprovalPending ? `
        <div><span style="font-size:10.5px;background:#FEF3C7;color:#92400E;padding:2px 7px;border-radius:4px;font-weight:700;">🔒 Needs Approval</span></div>
      ` : ''}

      <div class="task-card-meta">
        <span style="font-weight:600;color:var(--navy);font-size:11.5px;">👤 ${escHtml(t.owner_name || 'Unassigned')}</span>
        <div style="display:flex;align-items:center;gap:6px;">
          <span>⏱️ ${timeDisplay}</span>
        </div>
      </div>

      <div style="display:flex;align-items:center;justify-content:space-between;margin-top:6px;padding-top:5px;border-top:1px dashed #E2E8F0;font-size:10.5px;color:#64748B;">
        <span title="Task assigned / created by">✍️ By: <strong style="color:#0284C7;">${escHtml(t.creator_name || t.created_by_name || 'Admin')}</strong></span>
        ${t.team_name ? `<span style="font-weight:600;color:#94A3B8;">${escHtml(t.team_name)}</span>` : ''}
      </div>
    </div>
    `;
  }

  window.tmSetBoardSearch = function(val) {
    tm.searchQuery = val;
    tmRenderTab();
  };
  window.tmSetDueDateFilter = function(val) {
    tm.dueDateFilter = val;
    tmRenderTab();
  };
  window.tmSetTeamFilter = function(val) {
    tm.teamFilter = val;
    tmRenderTab();
  };
  window.tmSetPriorityFilter = function(val) {
    tm.priorityFilter = val;
    tmRenderTab();
  };
  window.tmSetAssignedByFilter = function(val) {
    tm.assignedByFilter = val;
    tmRenderTab();
  };
  function renderFilteredEmployeeWorkloadBanner(filteredTasks) {
    const member = tm.teamMembers.find(m => String(m.employee_id) === String(tm.assigneeFilter));
    if (!member) return '';

    const cap = tm.filteredEmployeeCapacity;
    if (!cap) {
      return `
      <div style="background:#FFF;border:1.5px solid #BAE6FD;border-radius:14px;padding:16px 20px;display:flex;align-items:center;gap:12px;color:var(--muted);">
        <span class="timer-pulse-dot"></span>
        <span style="font-size:13.5px;font-weight:600;">Loading 8-hour daily workload and free hours for <strong>${escHtml(member.name)}</strong>...</span>
      </div>
      `;
    }

    const totalCap = cap.effectiveCapacity > 0 ? cap.effectiveCapacity : 480;
    const crmMins = cap.crmMinutes || 0;
    const taskMins = cap.taskAllocMinutes || 0;
    const actualMins = cap.actualMinutesWorked || 0;
    const freeMins = cap.remainingAssignableMinutes || 0;
    const overMins = cap.overAllocationMinutes || 0;
    const allocPct = cap.plannedAllocationPct || 0;
    const isOver = cap.isOverAllocated;
    const isOnLeave = Boolean(cap.isOnLeave);

    const crmPct = Math.min(100, Math.round((crmMins / totalCap) * 100));
    const taskPct = Math.min(100 - crmPct, Math.round((taskMins / totalCap) * 100));
    const actualPct = Math.min(100, Math.round((actualMins / totalCap) * 100));
    const freePct = isOnLeave ? 0 : Math.max(0, 100 - crmPct - taskPct);

    const crmItems = tm.filteredEmployeeCrmWorkload?.items || [];
    const crmCount = crmItems.length;
    const empTasks = (filteredTasks || tm.tasks).filter(t => String(t.owner_employee_id) === String(member.employee_id));

    return `
    <div style="background:#FFF;border:1.5px solid ${isOnLeave ? '#FCD34D' : isOver ? '#FCA5A5' : '#7DD3FC'};border-radius:14px;padding:18px 22px;display:flex;flex-direction:column;gap:14px;box-shadow:0 4px 16px rgba(2, 132, 199, 0.08);">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
        <div style="display:flex;align-items:center;gap:12px;">
          <div style="width:46px;height:46px;border-radius:12px;background:${isOnLeave ? '#FEF3C7' : '#EBF7FF'};color:${isOnLeave ? '#D97706' : '#0284C7'};display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:700;">
            ${isOnLeave ? '🏖️' : '👤'}
          </div>
          <div>
            <div style="display:flex;align-items:center;gap:8px;">
              <h3 style="font-size:16px;font-weight:800;color:var(--navy);margin:0;">${escHtml(member.name)}</h3>
              <span style="font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:6px;background:${isOnLeave ? '#FEF3C7' : isOver ? '#FEE2E2' : allocPct > 80 ? '#FEF3C7' : '#ECFDF5'};color:${isOnLeave ? '#92400E' : isOver ? '#991B1B' : allocPct > 80 ? '#92400E' : '#065F46'};">
                ${isOnLeave ? `🏖️ On Leave Today · ${allocPct}% Planned (${formatMins(cap.totalPlannedMinutes)})` : isOver ? '⚠️ ' + allocPct + '% Over-Allocated' : allocPct + '% Planned Workload'}
              </span>
            </div>
            <div style="font-size:12.5px;color:var(--muted);margin-top:2px;">
              ${escHtml(member.department || 'Staff')} · ${escHtml(member.designation || 'Team Member')} · Standard Shift: 8.0 Hours (480 mins) · Excl. 1h Lunch/Break
            </div>
            ${isOnLeave ? `
            <div style="margin-top:6px;background:#FFFBEB;border:1px solid #FCD34D;border-radius:8px;padding:6px 10px;font-size:12px;color:#92400E;display:flex;align-items:center;gap:6px;">
              <span>🏖️</span>
              <span><strong>Approved Leave:</strong> On approved ${escHtml(cap.leaveDetails?.duration || 'full-day')} leave today${cap.leaveDetails?.reason ? `: "${escHtml(cap.leaveDetails.reason)}"` : ''}. Planned workload: ${formatMins(cap.totalPlannedMinutes)} (${allocPct}%).</span>
            </div>
            ` : ''}
          </div>
        </div>

        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <div style="text-align:right;padding-right:6px;">
            <div style="font-size:11px;color:var(--muted);font-weight:700;text-transform:uppercase;">Free Hours Available</div>
            <div style="font-size:18px;font-weight:800;color:${isOnLeave ? '#D97706' : freeMins > 0 ? '#059669' : '#DC2626'};">
              ${isOnLeave ? `🏖️ 0m (On Leave)` : freeMins > 0 ? `🟢 ${formatMins(freeMins)} Free` : `🔴 0m (${formatMins(overMins)} Over)`}
            </div>
          </div>
          <button class="btn btn-sm" onclick="tmAssignTaskToEmployee('${member.employee_id}', '${escHtml(member.name)}', ${member.team_id || 2}, ${freeMins})" style="background:var(--cyan);color:#0F0147;font-weight:800;padding:8px 16px;border-radius:10px;display:flex;align-items:center;gap:6px;box-shadow:0 2px 10px rgba(0, 210, 255, 0.3);">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="width:16px;height:16px;"><path d="M12 5v14M5 12h14"/></svg>
            + Assign &amp; Allocate Task
          </button>
          <button class="btn btn-sm btn-secondary" onclick="tmViewFullEmployeePlan('${member.employee_id}')" title="Inspect complete daily task schedule and CRM details">
            Full Plan &rarr;
          </button>
        </div>
      </div>

      <!-- 8-Hour Capacity Visual Bar with 60% Marker -->
      <div>
        <div style="position:relative;background:#E2E8F0;border-radius:7px;height:12px;overflow:hidden;display:flex;margin-bottom:6px;">
          <div style="background:#0284C7;width:${crmPct}%;" title="Daily Workload (CRM): ${formatMins(crmMins)} (Target 60%: 4h 48m)"></div>
          <div style="background:#818CF8;width:${taskPct}%;" title="Other Tasks: ${formatMins(taskMins)} (Target 40%: 3h 12m)"></div>
          <div style="background:#10B981;width:${actualPct}%;" title="Actual Worked: ${formatMins(actualMins)}"></div>
          <div style="background:#F1F5F9;width:${freePct}%;" title="Remaining Free: ${formatMins(freeMins)}"></div>
          <div style="position:absolute;left:60%;top:0;bottom:0;width:2px;background:#0F172A;opacity:0.35;" title="60% Daily Workload Target (4h 48m)"></div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--muted);flex-wrap:wrap;gap:6px;">
          <span>0h</span>
          <span style="color:#0284C7;font-weight:600;">■ Daily Workload (60%): ${formatMins(crmMins)} / 4h 48m</span>
          <span style="color:#6366F1;font-weight:600;">■ Other Tasks (40%): ${formatMins(taskMins)} / 3h 12m</span>
          <span style="color:#059669;font-weight:600;">■ Worked: ${formatMins(actualMins)}</span>
          <span style="color:${freeMins > 0 ? '#059669' : '#DC2626'};font-weight:700;">■ Free: ${formatMins(freeMins)}</span>
          <span>8h (480m)</span>
        </div>
      </div>

      <!-- Quick Metrics Summary -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(140px, 1fr));gap:10px;font-size:12px;">
        <div style="background:#F8FAFC;padding:10px 14px;border-radius:10px;border:1px solid #E2E8F0;">
          <span style="color:var(--muted);display:block;font-size:11px;">Daily Workload (60% Budget)</span>
          <strong style="color:#0284C7;font-size:14px;">${formatMins(crmMins)} <span style="font-size:11px;color:var(--muted);font-weight:normal;">/ 4h 48m</span></strong>
          <span style="color:var(--muted);font-size:11px;display:block;">${crmCount} active CRM items</span>
        </div>
        <div style="background:#F8FAFC;padding:10px 14px;border-radius:10px;border:1px solid #E2E8F0;">
          <span style="color:var(--muted);display:block;font-size:11px;">Other Tasks (40% Budget)</span>
          <strong style="color:#6366F1;font-size:14px;">${formatMins(taskMins)} <span style="font-size:11px;color:var(--muted);font-weight:normal;">/ 3h 12m</span></strong>
          <span style="color:var(--muted);font-size:11px;display:block;">${empTasks.length} tasks allocated</span>
        </div>
        <div style="background:#F8FAFC;padding:10px 14px;border-radius:10px;border:1px solid #E2E8F0;">
          <span style="color:var(--muted);display:block;font-size:11px;">Total Planned Load</span>
          <strong style="color:var(--navy);font-size:14px;">${formatMins(cap.totalPlannedMinutes)}</strong>
          <span style="color:var(--muted);font-size:11px;display:block;">${allocPct}% of 8.0h baseline</span>
        </div>
        <div style="background:#F8FAFC;padding:10px 14px;border-radius:10px;border:1px solid #E2E8F0;">
          <span style="color:var(--muted);display:block;font-size:11px;">Actual Logged Time</span>
          <strong style="color:#059669;font-size:14px;">${formatMins(actualMins)}</strong>
          <span style="color:var(--muted);font-size:11px;display:block;">${cap.actualUtilizationPct}% utilized</span>
        </div>
        <div style="background:${freeMins > 0 ? '#ECFDF5' : '#FEF2F2'};padding:10px 14px;border-radius:10px;border:1px solid ${freeMins > 0 ? '#A7F3D0' : '#FECACA'};">
          <span style="color:${freeMins > 0 ? '#065F46' : '#991B1B'};display:block;font-size:11px;font-weight:700;">Remaining Free Hours</span>
          <strong style="color:${freeMins > 0 ? '#047857' : '#DC2626'};font-size:15px;">${formatMins(freeMins)}</strong>
          <span style="color:${freeMins > 0 ? '#065F46' : '#991B1B'};font-size:11px;display:block;">Available to allocate</span>
        </div>
      </div>
    </div>
    </div>
    `;
  }

  window.tmSetAssigneeFilter = async function(val) {
    tm.assigneeFilter = val;
    tm.filteredEmployeeCapacity = null;
    tm.filteredEmployeeCrmWorkload = null;
    tmRenderTab();
    if (val !== 'all') {
      const empId = parseInt(val, 10);
      try {
        const [capRes, crmRes] = await Promise.all([
          apiRequest(`/api/tasks/capacity/employee?employeeId=${empId}`).catch(() => ({ data: null })),
          apiRequest(`/api/tasks/crm-workload/employee?employeeId=${empId}`).catch(() => ({ data: null }))
        ]);
        tm.filteredEmployeeCapacity = capRes.data;
        tm.filteredEmployeeCrmWorkload = crmRes.data;
        tmRenderTab();
      } catch (e) {
        console.error('Error fetching employee capacity for filter:', e);
      }
    }
  };

  window.tmViewResourceTasks = async function(empId) {
    tm.assigneeFilter = String(empId);
    tm.filteredEmployeeCapacity = null;
    tm.filteredEmployeeCrmWorkload = null;
    tmSwitchTab('board');
    try {
      const [capRes, crmRes] = await Promise.all([
        apiRequest(`/api/tasks/capacity/employee?employeeId=${empId}`).catch(() => ({ data: null })),
        apiRequest(`/api/tasks/crm-workload/employee?employeeId=${empId}`).catch(() => ({ data: null }))
      ]);
      tm.filteredEmployeeCapacity = capRes.data;
      tm.filteredEmployeeCrmWorkload = crmRes.data;
      tmRenderTab();
    } catch (e) {}
  };

  window.tmAssignTaskToEmployee = function(empId, empName, teamId, freeMins) {
    const suggestedMins = freeMins && freeMins > 0 ? Math.min(120, Math.max(30, freeMins)) : 60;
    const freeText = freeMins && freeMins > 0 ? `${formatMins(freeMins)} free available today` : '0m free (Currently over-allocated)';
    tmOpenTaskFormModal({
      owner_employee_id: empId,
      team_id: teamId || 2,
      est_minutes: suggestedMins,
      allocHint: `Direct Allocation for <strong>${escHtml(empName)}</strong>. Remaining capacity today: <strong>${freeText}</strong>.`
    });
  };

  window.tmViewFullEmployeePlan = async function(empId) {
    if (!isExecutiveLeader()) return;
    await tmSelectAdminResourceView(String(empId));
    tmSwitchTab('my-work');
  };

  window.tmSelectAdminResourceView = async function(val) {
    if (!isExecutiveLeader()) {
      tm.adminSelectedEmployeeId = 'self';
      tm.adminSelectedEmployeeCapacity = null;
      tm.adminSelectedEmployeeCrm = null;
      tmRenderTab();
      return;
    }
    tm.adminSelectedEmployeeId = val;
    if (val && val !== 'self') {
      const empId = parseInt(val, 10);
      try {
        const [capRes, crmRes] = await Promise.all([
          apiRequest(`/api/tasks/capacity/employee?employeeId=${empId}`).catch(() => ({ data: null })),
          apiRequest(`/api/tasks/crm-workload/employee?employeeId=${empId}`).catch(() => ({ data: null }))
        ]);
        tm.adminSelectedEmployeeCapacity = capRes.data;
        tm.adminSelectedEmployeeCrm = crmRes.data;
      } catch (e) {
        console.error(e);
      }
    } else {
      tm.adminSelectedEmployeeCapacity = null;
      tm.adminSelectedEmployeeCrm = null;
    }
    tmRenderTab();
  };

  window.tmSetMyWorkStatusFilter = function(val) {
    tm.myWorkStatusFilter = val || 'active';
    tmRenderTab();
  };

  window.tmSetMyWorkPriorityFilter = function(val) {
    tm.myWorkPriorityFilter = val || 'all';
    tmRenderTab();
  };

  let myWorkSearchDebounce = null;
  window.tmSetMyWorkSearch = function(val) {
    tm.myWorkSearch = val || '';
    clearTimeout(myWorkSearchDebounce);
    myWorkSearchDebounce = setTimeout(() => {
      const searchInput = document.getElementById('tmMyWorkSearchInput');
      const cursorPos = searchInput ? searchInput.selectionStart : null;
      tmRenderTab();
      const updatedInput = document.getElementById('tmMyWorkSearchInput');
      if (updatedInput) {
        updatedInput.focus();
        if (cursorPos !== null) {
          try { updatedInput.setSelectionRange(cursorPos, cursorPos); } catch (e) {}
        }
      }
    }, 200);
  };

  window.tmResetMyWorkFilters = function() {
    tm.myWorkStatusFilter = 'active';
    tm.myWorkPriorityFilter = 'all';
    tm.myWorkSearch = '';
    tm.myWorkSortColumn = 'operational';
    tm.myWorkSortDirection = 'asc';
    tmRenderTab();
  };

  window.tmSortMyWorkBy = function(col) {
    if (tm.myWorkSortColumn === col) {
      tm.myWorkSortDirection = tm.myWorkSortDirection === 'asc' ? 'desc' : 'asc';
    } else {
      tm.myWorkSortColumn = col;
      // For priority and logged minutes, default descending on first click
      tm.myWorkSortDirection = (col === 'priority' || col === 'actual_minutes') ? 'desc' : 'asc';
    }
    tmRenderTab();
  };

  window.tmFilterOverdue = function() {
    if (tm.currentTab === 'mywork') {
      tm.myWorkStatusFilter = 'OVERDUE';
      tmRenderTab();
    } else {
      tmSwitchTab('board');
      tm.dueDateFilter = 'overdue';
      tm.searchQuery = '';
      tmRenderTab();
    }
  };

  // =========================================================================
  // Tab 3: Team Workload Planner (480-minute Capacity: 60% Daily / 40% Tasks)
  // =========================================================================
  function renderTeamCapacityTab() {
    if (!isTaskAdmin()) {
      return `
      <div class="card" style="padding:48px 24px;text-align:center;background:#FFF;border-radius:16px;border:1px solid var(--border);">
        <div style="font-size:40px;margin-bottom:12px;">🔒</div>
        <h3 style="font-size:17px;font-weight:700;color:var(--navy);">Access Restricted</h3>
        <p style="font-size:13.5px;color:var(--muted);max-width:480px;margin:6px auto 0 auto;">
          The Team Workload Matrix and multi-resource capacity details are accessible to Administrators and Support Managers.
        </p>
      </div>`;
    }

    const selectedDate = tm.teamCapacityDate || new Date().toISOString().split('T')[0];

    return `
    <div style="display:flex;flex-direction:column;gap:18px;">
      <div style="background:#FFF;padding:18px 24px;border-radius:14px;border:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
        <div>
          <h3 style="font-size:16px;font-weight:700;color:var(--navy);">Team 8-Hour Capacity &amp; Availability Matrix</h3>
          <p style="font-size:13px;color:var(--muted);margin:2px 0 0 0;">
            Check employee workload before assigning tasks. Standard 480 mins (8 working hours) — 60% Daily Workload (4h 48m) · 40% Other Task Assignments (3h 12m). Lunch &amp; break (1h) excluded.
          </p>
        </div>
        <div>
          <input type="date" id="tmCapDateInput" value="${selectedDate}" onchange="tmLoadTeamCapacity(this.value)" style="padding:6px 12px;border:1px solid var(--border);border-radius:8px;font-size:13px;">
        </div>
      </div>

      <div id="tmTeamCapacityGrid" style="display:grid;grid-template-columns:repeat(auto-fill, minmax(320px, 1fr));gap:14px;">
        <div style="padding:30px;color:var(--muted);text-align:center;grid-column:1/-1;">Loading team capacity...</div>
      </div>
    </div>
    `;
  }

  window.tmLoadTeamCapacity = async function tmLoadTeamCapacity(dateStr) {
    const targetDate = dateStr || (document.getElementById('tmCapDateInput')?.value) || tm.teamCapacityDate || new Date().toISOString().split('T')[0];
    tm.teamCapacityDate = targetDate;
    const container = $tm('tmTeamCapacityGrid');
    if (!container) return;
    container.innerHTML = `<div style="padding:30px;color:var(--muted);text-align:center;grid-column:1/-1;">Loading team capacity for ${escHtml(targetDate)}...</div>`;
    try {
      const url = '/api/tasks/team-capacity?date=' + encodeURIComponent(targetDate);
      const res = await apiRequest(url);
      tm.teamCapacity = (res.data || []).filter(m => !isExecutive(m));

      if (tm.teamCapacity.length === 0) {
        container.innerHTML = `<div style="padding:30px;text-align:center;grid-column:1/-1;color:var(--muted);">No team members found.</div>`;
        return;
      }

      container.innerHTML = tm.teamCapacity.map(m => {
        const c = m.capacity || { effectiveCapacity: 480, dailyWorkloadTargetMinutes: 288, taskAssignmentsTargetMinutes: 192, plannedAllocationPct: 0, crmMinutes: 0, taskAllocMinutes: 0, remainingAssignableMinutes: 480, isOverAllocated: false, isOnLeave: false };
        const total = c.effectiveCapacity > 0 ? c.effectiveCapacity : 480;
        const crmPct = Math.min(100, Math.round((c.crmMinutes / total) * 100));
        const taskPct = Math.min(100 - crmPct, Math.round((c.taskAllocMinutes / total) * 100));

        return `
        <div class="card" style="padding:16px 18px;background:#FFF;border-radius:14px;border:1px solid ${c.isOnLeave ? '#FCD34D' : 'var(--border)'};display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;">
            <div>
              <strong style="font-size:14.5px;color:var(--navy);display:block;">${escHtml(m.name)}</strong>
              <span style="font-size:12px;color:var(--muted);">${escHtml(m.department || 'General')} · ${escHtml(m.designation || 'Staff')}</span>
            </div>
            <span style="font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:999px;background:${c.isOnLeave ? '#FEF3C7' : c.isOverAllocated ? '#FEE2E2' : c.plannedAllocationPct > 80 ? '#FEF3C7' : '#ECFDF5'};color:${c.isOnLeave ? '#92400E' : c.isOverAllocated ? '#991B1B' : c.plannedAllocationPct > 80 ? '#92400E' : '#065F46'};">
              ${c.isOnLeave ? '🏖️ On Leave' + (c.plannedAllocationPct > 0 ? ' (' + c.plannedAllocationPct + '%)' : '') : c.isOverAllocated ? '⚠️ ' + c.plannedAllocationPct + '% Over' : c.plannedAllocationPct + '% Utilized'}
            </span>
          </div>

          <!-- Capacity Bar with 60% Guideline Marker -->
          <div style="position:relative;background:#E2E8F0;border-radius:6px;height:10px;overflow:hidden;display:flex;">
            <div style="background:var(--cyan);width:${crmPct}%;" title="Daily Workload (CRM): ${formatMins(c.crmMinutes)} (Target 60%: 4h 48m)"></div>
            <div style="background:#818CF8;width:${taskPct}%;" title="Other Tasks: ${formatMins(c.taskAllocMinutes)} (Target 40%: 3h 12m)"></div>
            <div style="position:absolute;left:60%;top:0;bottom:0;width:2px;background:#0F172A;opacity:0.25;" title="60% Daily Workload Budget Mark"></div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--muted);border-top:1px solid #F1F5F9;padding-top:8px;">
            <span>CRM (60%): <strong>${formatMins(c.crmMinutes)}</strong></span>
            <span>Tasks (40%): <strong>${formatMins(c.taskAllocMinutes)}</strong></span>
            <span style="color:${c.isOnLeave ? '#D97706' : c.remainingAssignableMinutes > 0 ? '#10B981' : '#EF4444'};font-weight:700;">
              ${c.isOnLeave ? '🏖️ On Leave Today' : 'Free: ' + formatMins(c.remainingAssignableMinutes)}
            </span>
          </div>

          <button class="btn btn-sm" style="width:100%;font-weight:700;background:#EBF7FF;color:#0284C7;border:1px solid #BAE6FD;border-radius:8px;padding:6px 10px;margin-top:2px;" onclick="tmViewResourceTasks('${m.employee_id}')">
            View Resource Tasks &rarr;
          </button>
        </div>
        `;
      }).join('');
    } catch (e) {
      console.error('Error loading team capacity:', e);
      if (container) {
        container.innerHTML = `<div style="padding:30px;color:var(--danger);text-align:center;grid-column:1/-1;">
          Failed to load team capacity: ${escHtml(e.message || 'Server error')}
        </div>`;
      }
    }
  }

  // =========================================================================
  // =========================================================================
  // Tab 4: Event Projects (Code, Event Name, Type, Location, Start/End Date, Status)
  // =========================================================================
  tm.eventViewMode = 'table';
  tm.eventSearchQuery = '';
  tm.eventStatusFilter = 'ALL';

  function formatEventDate(d) {
    if (!d) return '<span style="color:var(--muted);font-weight:400;">—</span>';
    try {
      const dt = new Date(d);
      if (isNaN(dt.getTime())) return escHtml(d);
      return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch (e) {
      return escHtml(d);
    }
  }

  window.viewEventProjects = function() {
    const admin = isTaskAdmin();
    return `
    <div class="task-manager-container">
      <!-- Active Timer Floating Banner -->
      <div id="tmActiveTimerBanner" style="display:none;" class="active-timer-banner">
        <div style="display:flex;align-items:center;gap:12px;">
          <span class="timer-pulse-dot"></span>
          <div>
            <strong style="font-size:14px;color:#065F46;">Timer Active: </strong>
            <span id="tmTimerTaskTitle" style="font-size:13.5px;color:#047857;font-weight:600;"></span>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:16px;">
          <div id="tmTimerClock" class="timer-clock">00:00:00</div>
          <button class="btn btn-sm" style="background:#EF4444;color:#FFF;border-radius:8px;padding:6px 14px;font-weight:700;" onclick="tmStopCurrentTimer()">
            Stop Timer
          </button>
        </div>
      </div>

      <!-- Top Header -->
      <div class="tm-head">
        <div class="tm-head-left">
          <h2>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:24px;height:24px;color:var(--cyan);"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
            Event Projects
          </h2>
          <p>Live events synced from CRM with lead pipeline tracking and cross-team project workspaces.</p>
        </div>
        <div class="tm-actions">
          <button class="btn btn-secondary" onclick="tmLoadEvents(true)" title="Refresh Events">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:16px;height:16px;"><path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
            Refresh
          </button>
          <button class="btn btn-secondary" onclick="tmSyncCrmEvents()" style="font-weight:700;display:flex;align-items:center;gap:6px;" title="Re-sync latest events and lead pipeline from CRM">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="width:14px;height:14px;"><path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/></svg>
            Sync CRM Events
          </button>
          ${admin ? `
          <button class="btn btn-primary" onclick="tmOpenCreateEventModal()" style="background:var(--cyan);color:#0F0147;font-weight:700;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:16px;height:16px;"><path d="M12 5v14M5 12h14"/></svg>
            + New Event Project
          </button>
          ` : ''}
        </div>
      </div>

      <!-- Filter & Search Toolbar -->
      <div style="background:#FFF;padding:14px 20px;border-radius:12px;border:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;box-shadow:0 1px 3px rgba(0,0,0,0.02);">
        <div style="display:flex;align-items:center;gap:12px;flex:1;min-width:280px;">
          <div style="position:relative;flex:1;max-width:380px;">
            <input type="text" id="tmEventSearchInput" class="dup-search-input" placeholder="Search Code, Name, Location, Type..." value="${escHtml(tm.eventSearchQuery || '')}" oninput="tmOnEventSearchInput(this.value)" style="padding:8px 12px 8px 34px;font-size:13px;width:100%;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:16px;height:16px;color:var(--muted);position:absolute;left:10px;top:10px;"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.3-4.3"/></svg>
          </div>
          <select id="tmEventStatusFilter" onchange="tmOnEventStatusFilterChange(this.value)" style="padding:8px 12px;border:1px solid var(--border);border-radius:8px;font-size:13px;font-weight:600;background:#FFF;color:var(--navy);">
            <option value="ALL" ${tm.eventStatusFilter === 'ALL' ? 'selected' : ''}>All Status</option>
            <option value="ACTIVE" ${tm.eventStatusFilter === 'ACTIVE' ? 'selected' : ''}>Active</option>
            <option value="COMPLETED" ${tm.eventStatusFilter === 'COMPLETED' ? 'selected' : ''}>Completed</option>
            <option value="INACTIVE" ${tm.eventStatusFilter === 'INACTIVE' ? 'selected' : ''}>Inactive / Other</option>
          </select>
        </div>

        <!-- View Mode Switcher -->
        <div style="display:flex;align-items:center;background:#F1F5F9;border-radius:8px;padding:3px;">
          <button class="btn btn-sm ${tm.eventViewMode === 'table' ? 'active' : ''}" onclick="tmSetEventViewMode('table')" style="border-radius:6px;padding:5px 12px;font-size:12.5px;font-weight:700;${tm.eventViewMode === 'table' ? 'background:#FFF;color:var(--navy);box-shadow:0 1px 3px rgba(0,0,0,0.1);' : 'background:transparent;color:var(--muted);'}">
            ☰ Table View
          </button>
          <button class="btn btn-sm ${tm.eventViewMode === 'grid' ? 'active' : ''}" onclick="tmSetEventViewMode('grid')" style="border-radius:6px;padding:5px 12px;font-size:12.5px;font-weight:700;${tm.eventViewMode === 'grid' ? 'background:#FFF;color:var(--navy);box-shadow:0 1px 3px rgba(0,0,0,0.1);' : 'background:transparent;color:var(--muted);'}">
            ☷ Cards View
          </button>
        </div>
      </div>

      <!-- Events Content Container -->
      <div id="tmEventsViewContainer">
        ${(tm.events && tm.events.length > 0) ? '' : `
        <div style="padding:48px 20px;text-align:center;color:var(--muted);background:#FFF;border-radius:12px;border:1px solid var(--border);">
          <div style="display:inline-block;width:32px;height:32px;border:3px solid #E2E8F0;border-top-color:#0284C7;border-radius:50%;animation:tmSpin 0.7s linear infinite;margin-bottom:12px;"></div>
          <div style="font-weight:600;font-size:14px;color:var(--navy);">Loading Event Projects...</div>
        </div>`}
      </div>

      <!-- Modal Injection Anchors -->
      <div id="tmModalAnchor"></div>
    </div>
    `;
  };

  function renderEventsTab() {
    return window.viewEventProjects ? window.viewEventProjects() : '';
  }

  window.initEventsView = async function() {
    startTimerTicker();
    if (!tm.teamMembers || tm.teamMembers.length === 0) {
      apiRequest('/api/tasks/team-members').then(res => { tm.teamMembers = res.data || []; }).catch(() => {});
    }
    if (!tm.teams || tm.teams.length === 0) {
      apiRequest('/api/tasks/teams').then(res => { tm.teams = res.data || []; }).catch(() => {});
    }
    await tmLoadEvents();
  };

  window.tmSetEventViewMode = function(mode) {
    tm.eventViewMode = mode;
    tmRenderEvents();
  };

  window.tmOnEventSearchInput = function(val) {
    tm.eventSearchQuery = val || '';
    tmRenderEvents();
  };

  window.tmOnEventStatusFilterChange = function(val) {
    tm.eventStatusFilter = val || 'ALL';
    tmRenderEvents();
  };

  async function tmLoadEvents(showToast = false) {
    try {
      const res = await apiRequest('/api/tasks/events');
      tm.events = res.data || [];
      if (res.eventTypes) tm.eventTypes = res.eventTypes;
      const badge = $tm('tmEventCountBadge');
      if (badge) badge.innerText = `${tm.events.length} Events`;
      tmRenderEvents();
      if (showToast && typeof toast === 'function') toast('Event projects refreshed');
    } catch (e) {
      console.error('Error loading events:', e);
      const container = $tm('tmEventsViewContainer');
      if (container) container.innerHTML = `<div style="color:#EF4444;padding:24px;text-align:center;">Failed to load events: ${escHtml(e.message)}</div>`;
    }
  }
  window.tmLoadEvents = tmLoadEvents;

  function getFilteredEvents() {
    let list = tm.events || [];
    const q = (tm.eventSearchQuery || '').trim().toLowerCase();
    const st = tm.eventStatusFilter || 'ALL';

    if (st !== 'ALL') {
      list = list.filter(ev => {
        const evSt = String(ev.status || '').toUpperCase();
        if (st === 'ACTIVE') return evSt === 'ACTIVE';
        if (st === 'COMPLETED') return evSt === 'COMPLETED';
        if (st === 'INACTIVE') return evSt !== 'ACTIVE' && evSt !== 'COMPLETED';
        return true;
      });
    }

    if (q) {
      list = list.filter(ev => {
        return (ev.event_code || '').toLowerCase().includes(q) ||
               (ev.event_name || '').toLowerCase().includes(q) ||
               (ev.event_type || '').toLowerCase().includes(q) ||
               (ev.location || '').toLowerCase().includes(q);
      });
    }
    return list;
  }

  function tmRenderEvents() {
    const container = $tm('tmEventsViewContainer');
    if (!container) return;

    const admin = isTaskAdmin();
    const list = getFilteredEvents();
    if (list.length === 0) {
      container.innerHTML = `
      <div style="padding:48px 24px;text-align:center;background:#FFF;border-radius:12px;border:1px solid var(--border);">
        <p style="font-size:14px;color:var(--muted);margin:0 0 12px 0;">No matching event projects found.</p>
        <button class="btn btn-secondary btn-sm" onclick="tmSyncCrmEvents()">Sync from CRM</button>
      </div>`;
      return;
    }

    if (tm.eventViewMode === 'table') {
      container.innerHTML = `
      <div style="background:#FFF;border:1px solid var(--border);border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.02);">
        <div style="overflow-x:auto;">
          <table style="width:100%;border-collapse:collapse;font-size:13px;text-align:left;">
            <thead>
              <tr style="background:#F8FAFC;border-bottom:1.5px solid var(--border);color:var(--navy);">
                <th style="padding:12px 14px;font-weight:700;">Code</th>
                <th style="padding:12px 14px;font-weight:700;">Event Name</th>
                <th style="padding:12px 14px;font-weight:700;">Type</th>
                <th style="padding:12px 14px;font-weight:700;">Location</th>
                <th style="padding:12px 14px;font-weight:700;">Start Date</th>
                <th style="padding:12px 14px;font-weight:700;">End Date</th>
                <th style="padding:12px 14px;font-weight:700;">Status</th>
                <th style="padding:12px 14px;font-weight:700;">Pipeline</th>
                <th style="padding:12px 14px;font-weight:700;">Tasks</th>
                <th style="padding:12px 14px;font-weight:700;text-align:right;">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${list.map(ev => {
                const total = ev.total_tasks || 0;
                const comp = ev.completed_tasks || 0;
                const pct = ev.progress_pct || 0;
                const leads = ev.lead_pipeline_count || 0;
                const isActive = (ev.status || '').toUpperCase() === 'ACTIVE';
                const isCompleted = (ev.status || '').toUpperCase() === 'COMPLETED';

                return `
                <tr style="border-bottom:1px solid #F1F5F9;transition:background 0.15s ease;" onmouseover="this.style.background='#F8FAFC'" onmouseout="this.style.background=''">
                  <td style="padding:12px 14px;white-space:nowrap;">
                    <span class="task-code" style="font-weight:800;font-size:12.5px;background:#EEF2FF;color:#4338CA;border:1.5px solid #C7D2FE;padding:4px 8px;border-radius:6px;cursor:pointer;" onclick="tmOpenEventWorkspace('${ev.id}')" title="Click to view workspace">
                      ${escHtml(ev.event_code)}
                    </span>
                  </td>
                  <td style="padding:12px 14px;">
                    <div style="font-weight:700;color:var(--navy);font-size:14px;cursor:pointer;line-height:1.3;" onclick="tmOpenEventWorkspace('${ev.id}')">
                      ${escHtml(ev.event_name)}
                    </div>
                  </td>
                  <td style="padding:12px 14px;white-space:nowrap;">
                    <span style="display:inline-block;padding:2px 8px;border-radius:6px;font-size:11.5px;font-weight:700;background:#EBF7FF;color:#0284C7;">
                      ${escHtml(ev.event_type || 'General')}
                    </span>
                  </td>
                  <td style="padding:12px 14px;white-space:nowrap;color:var(--navy);">
                    ${ev.location && ev.location !== '-' ? `<span>📍 ${escHtml(ev.location)}</span>` : `<span style="color:var(--muted);">—</span>`}
                  </td>
                  <td style="padding:12px 14px;white-space:nowrap;color:var(--navy);">
                    ${formatEventDate(ev.start_date || ev.event_date)}
                  </td>
                  <td style="padding:12px 14px;white-space:nowrap;color:var(--navy);">
                    ${formatEventDate(ev.end_date)}
                  </td>
                  <td style="padding:12px 14px;white-space:nowrap;">
                    <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:${isActive ? '#ECFDF5' : (isCompleted ? '#F1F5F9' : '#FEF3C7')};color:${isActive ? '#065F46' : (isCompleted ? '#475569' : '#92400E')};">
                      ${escHtml(ev.status || 'ACTIVE')}
                    </span>
                  </td>
                  <td style="padding:12px 14px;white-space:nowrap;">
                    <span style="font-weight:700;color:#0284C7;font-size:12.5px;">👥 ${leads} Leads</span>
                  </td>
                  <td style="padding:12px 14px;white-space:nowrap;">
                    <div>
                      <span style="font-weight:700;color:#059669;font-size:12px;">📋 ${comp} / ${total}</span>
                      <div style="background:#E2E8F0;border-radius:4px;height:4px;width:70px;margin-top:4px;overflow:hidden;">
                        <div style="background:#10B981;width:${pct}%;height:100%;"></div>
                      </div>
                    </div>
                  </td>
                  <td style="padding:12px 14px;white-space:nowrap;text-align:right;">
                    <div style="display:flex;gap:6px;justify-content:flex-end;align-items:center;">
                      <button class="btn btn-sm btn-primary" onclick="tmOpenEventWorkspace('${ev.id}')" style="background:var(--navy);color:#FFF;padding:5px 10px;font-weight:700;font-size:11.5px;border-radius:6px;" title="View team workstreams and tasks">
                        Workstream &rarr;
                      </button>
                      <button class="btn btn-sm btn-secondary" onclick="tmOpenCreateTaskForEvent('${ev.id}', '${escHtml(ev.event_code)}')" style="padding:5px 8px;font-size:11.5px;font-weight:700;border-radius:6px;" title="Add new task linked to this event">
                        + Task
                      </button>
                      ${total === 0 ? `
                      <button class="btn btn-sm" onclick="tmScaffoldEvent('${ev.id}')" style="background:#EBF7FF;color:#0284C7;border:1px solid #BAE6FD;padding:5px 8px;font-size:11.5px;font-weight:700;border-radius:6px;" title="Auto-generate multi-team tasks">
                        ⚡ Scaffold
                      </button>
                      ` : ''}
                      ${admin ? `
                      <button class="btn btn-sm" onclick="tmDeleteEventProject('${ev.id}', '${escHtml(ev.event_name).replace(/'/g, "\\'")}')" style="background:#FEE2E2;color:#B91C1C;border:1px solid #FCA5A5;padding:5px 8px;font-size:11.5px;font-weight:700;border-radius:6px;" title="Delete event project and tasks">
                        🗑️
                      </button>
                      ` : ''}
                    </div>
                  </td>
                </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
      `;
    } else {
      // Grid Cards View
      container.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(360px, 1fr));gap:18px;">
        ${list.map(ev => {
          const total = ev.total_tasks || 0;
          const comp = ev.completed_tasks || 0;
          const pct = ev.progress_pct || 0;
          const leads = ev.lead_pipeline_count || 0;
          const isActive = (ev.status || '').toUpperCase() === 'ACTIVE';
          const isCompleted = (ev.status || '').toUpperCase() === 'COMPLETED';

          return `
          <div class="card" style="padding:20px;background:#FFF;border-radius:14px;border:1px solid var(--border);display:flex;flex-direction:column;gap:12px;box-shadow:0 2px 8px rgba(0,0,0,0.02);">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
              <div style="flex:1;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                  <span class="task-code" style="font-weight:700;">${escHtml(ev.event_code)}</span>
                  <span style="font-size:11px;background:#EBF7FF;color:#0284C7;padding:2px 8px;border-radius:4px;font-weight:700;">
                    ${escHtml(ev.event_type || 'General')}
                  </span>
                  ${ev.crm_event_id ? `
                  <span style="font-size:10.5px;background:#F1F5F9;color:var(--muted);padding:2px 6px;border-radius:4px;font-weight:600;">
                    CRM #${ev.crm_event_id}
                  </span>
                  ` : ''}
                </div>
                <strong style="font-size:15.5px;color:var(--navy);display:block;line-height:1.3;cursor:pointer;" onclick="tmOpenEventWorkspace('${ev.id}')">
                  ${escHtml(ev.event_name)}
                </strong>
              </div>
              <span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:${isActive ? '#ECFDF5' : (isCompleted ? '#F1F5F9' : '#FEF3C7')};color:${isActive ? '#065F46' : (isCompleted ? '#475569' : '#92400E')};">
                ${escHtml(ev.status || 'ACTIVE')}
              </span>
            </div>

            <!-- Details list -->
            <div style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:var(--navy);background:#F8FAFC;padding:10px 12px;border-radius:8px;border:1px solid #E2E8F0;">
              <div>📍 Location: <strong>${escHtml(ev.location && ev.location !== '-' ? ev.location : '—')}</strong></div>
              <div style="display:flex;gap:14px;">
                <span>📅 Start: <strong>${formatEventDate(ev.start_date || ev.event_date)}</strong></span>
                <span>🏁 End: <strong>${formatEventDate(ev.end_date)}</strong></span>
              </div>
            </div>

            <!-- Highlight metrics row -->
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;background:#F1F5F9;padding:8px 12px;border-radius:8px;">
              <div>
                <span style="font-size:10.5px;color:var(--muted);text-transform:uppercase;font-weight:700;display:block;">Pipeline Leads</span>
                <strong style="font-size:14px;color:#0284C7;">👥 ${leads} Leads</strong>
              </div>
              <div>
                <span style="font-size:10.5px;color:var(--muted);text-transform:uppercase;font-weight:700;display:block;">Tasks</span>
                <strong style="font-size:14px;color:#059669;">📋 ${comp} / ${total} (${pct}%)</strong>
              </div>
            </div>

            <!-- Progress Bar -->
            <div style="background:#E2E8F0;border-radius:6px;height:6px;overflow:hidden;">
              <div style="background:#10B981;width:${pct}%;height:100%;"></div>
            </div>

            <div style="display:flex;gap:8px;margin-top:2px;">
              <button class="btn btn-secondary btn-sm" style="flex:1;font-weight:700;" onclick="tmOpenEventWorkspace('${ev.id}')">
                Workstreams &rarr;
              </button>
              <button class="btn btn-sm btn-secondary" onclick="tmOpenCreateTaskForEvent('${ev.id}', '${escHtml(ev.event_code)}')" style="font-weight:700;">
                + Task
              </button>
              ${total === 0 ? `
              <button class="btn btn-sm" style="background:#EBF7FF;color:#0284C7;border:1px solid #BAE6FD;border-radius:8px;font-weight:700;" onclick="tmScaffoldEvent('${ev.id}')" title="Auto-generate multi-team workstreams">
                ⚡ Scaffold
              </button>
              ` : ''}
              ${admin ? `
              <button class="btn btn-sm" style="background:#FEE2E2;color:#B91C1C;border:1px solid #FCA5A5;border-radius:8px;font-weight:700;padding:5px 10px;" onclick="tmDeleteEventProject('${ev.id}', '${escHtml(ev.event_name).replace(/'/g, "\\'")}')" title="Delete event project and tasks">
                🗑️
              </button>
              ` : ''}
            </div>
          </div>
          `;
        }).join('')}
      </div>
      `;
    }
  }

  window.tmSyncCrmEvents = async function() {
    try {
      toast('Syncing events from CRM...');
      await apiRequest('/api/tasks/events/sync', { method: 'POST' });
      toast('CRM events synchronized successfully');
      await tmLoadEvents();
    } catch (e) {
      alert('Error syncing CRM events: ' + e.message);
    }
  };

  window.tmScaffoldEvent = async function(eventId) {
    if (!confirm('Auto-generate standard multi-team workstreams (Sales/Telecalling, Marketing, Operations, Support) for this event?')) return;
    try {
      const res = await apiRequest(`/api/tasks/events/${eventId}/scaffold-workstreams`, { method: 'POST' });
      toast(`Created ${(res.data || []).length} cross-team workstream tasks!`);
      await tmFetchTasks();
      await tmLoadEvents();
      if ($tm('tmEventWorkspaceModal')) {
        await tmOpenEventWorkspace(eventId);
      }
    } catch (e) {
      alert('Error scaffolding event tasks: ' + e.message);
    }
  };

  window.tmDeleteEventProject = async function(eventId, eventName) {
    if (!isTaskAdmin()) {
      alert('Unauthorized: Only Administrator, CEO, or Director can delete an event project.');
      return;
    }
    const confirmMsg = `Are you sure you want to permanently delete event project "${eventName || eventId}"?\n\nThis will permanently delete this event project and ALL tasks, allocations, and logs created for it. This action cannot be undone.`;
    if (!confirm(confirmMsg)) return;

    try {
      await apiRequest(`/api/tasks/events/${eventId}`, {
        method: 'DELETE'
      });
      toast(`Event project "${eventName || eventId}" deleted successfully`);
      await tmLoadEvents();
      await tmLoadAll();
      if ($tm('tmEventWorkspaceModal')) {
        tmCloseModal('tmEventWorkspaceModal');
      }
    } catch (e) {
      alert(`Could not delete event project: ${e.message}`);
    }
  };

  window.tmFilterBoardByEvent = function(eventId, eventCode) {
    tmCloseModal('tmEventWorkspaceModal');
    tmSwitchTab('board');
    const searchInput = $tm('tmSearchInput');
    if (searchInput) {
      searchInput.value = eventCode || '';
      tmApplyFilters();
    }
    toast(`Viewing board filtered to ${eventCode}`);
  };

  window.tmOpenCreateTaskForEvent = function(eventId, eventCode) {
    tmCloseModal('tmEventWorkspaceModal');
    tmOpenTaskFormModal({
      event_id: eventId,
      title: eventCode ? `[${eventCode}] ` : ''
    });
  };

  window.tmOpenCreateTaskModal = function(defaults = {}) {
    return tmOpenTaskFormModal(defaults);
  };

  // =========================================================================
  // Create New Event Project Modal
  // =========================================================================
  window.tmOpenCreateEventModal = function() {
    const anchor = $tm('tmModalAnchor');
    const types = tm.eventTypes && tm.eventTypes.length > 0 ? tm.eventTypes : [
      { id: 4, name: 'FGC' },
      { id: 3, name: 'Webinar' },
      { id: 1, name: 'Online' },
      { id: 2, name: 'Offline' },
      { id: 5, name: 'Master Mind' },
      { id: 7, name: 'Meet and Greet' },
      { id: 8, name: 'G-Forms' },
      { id: 6, name: 'Post Sessions' }
    ];

    anchor.innerHTML = `
    <div class="dup-modal-overlay" id="tmCreateEventModal" style="display:flex;">
      <div class="dup-modal-box" style="max-width:560px;">
        <div class="dup-modal-head">
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="font-size:20px;">📅</span>
            <h3 style="font-size:16px;font-weight:700;color:var(--navy);margin:0;">Create New Event Project</h3>
          </div>
          <button class="btn" onclick="tmCloseModal('tmCreateEventModal')" style="font-size:20px;color:var(--muted);">&times;</button>
        </div>

        <form id="tmCreateEventForm" onsubmit="tmHandleEventFormSubmit(event)" class="dup-modal-body" style="gap:14px;">
          <div style="display:grid;grid-template-columns:1fr 2fr;gap:12px;">
            <div>
              <label style="display:block;font-size:12px;font-weight:700;color:var(--navy);margin-bottom:4px;">Event Code *</label>
              <input type="text" id="ef_code" required class="dup-search-input" style="padding:9px 12px;font-size:13.5px;font-weight:700;text-transform:uppercase;" placeholder="e.g. FGC27, FGS">
            </div>
            <div>
              <label style="display:block;font-size:12px;font-weight:700;color:var(--navy);margin-bottom:4px;">Event Name *</label>
              <input type="text" id="ef_name" required class="dup-search-input" style="padding:9px 12px;font-size:13.5px;" placeholder="e.g. Foodpreneur Growth Conclave 27">
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
            <div>
              <label style="display:block;font-size:12px;font-weight:700;color:var(--navy);margin-bottom:4px;">Event Type</label>
              <select id="ef_type_id" style="width:100%;padding:9px 12px;border:1px solid var(--border);border-radius:10px;font-size:13px;background:#FFF;">
                ${types.map(t => `<option value="${t.id}">${escHtml(t.name)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label style="display:block;font-size:12px;font-weight:700;color:var(--navy);margin-bottom:4px;">Location / Venue / Link</label>
              <input type="text" id="ef_location" class="dup-search-input" style="padding:9px 12px;font-size:13px;" placeholder="e.g. Madurai, Zoom, Chennai">
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
            <div>
              <label style="display:block;font-size:12px;font-weight:700;color:var(--navy);margin-bottom:4px;">Start Date</label>
              <input type="date" id="ef_start_date" style="width:100%;padding:8px 12px;border:1px solid var(--border);border-radius:10px;font-size:13px;">
            </div>
            <div>
              <label style="display:block;font-size:12px;font-weight:700;color:var(--navy);margin-bottom:4px;">End Date</label>
              <input type="date" id="ef_end_date" style="width:100%;padding:8px 12px;border:1px solid var(--border);border-radius:10px;font-size:13px;">
            </div>
          </div>

          <div>
            <label style="display:block;font-size:12px;font-weight:700;color:var(--navy);margin-bottom:4px;">Status</label>
            <select id="ef_status" style="width:100%;padding:9px 12px;border:1px solid var(--border);border-radius:10px;font-size:13px;background:#FFF;">
              <option value="ACTIVE" selected>ACTIVE (Open for Leads &amp; Workstreams)</option>
              <option value="COMPLETED">COMPLETED</option>
              <option value="INACTIVE">INACTIVE</option>
            </select>
          </div>

          <!-- Auto-scaffold checkbox -->
          <div style="background:#F0FDF4;border:1px solid #86EFAC;border-radius:10px;padding:12px 14px;">
            <label style="display:flex;align-items:center;gap:10px;cursor:pointer;">
              <input type="checkbox" id="ef_auto_scaffold" style="width:16px;height:16px;">
              <span style="font-size:13px;font-weight:700;color:#166534;">⚡ Auto-generate Multi-team Workstream Tasks</span>
            </label>
            <p style="font-size:12px;color:#15803D;margin:4px 0 0 26px;">
              Pre-populates standard tasks across Sales/Telecallers (pipeline calls), Digital Marketing (ad campaigns, WhatsApp broadcast), Operations (venue, stage, packing), and Support (kits, badges).
            </p>
          </div>

          <div class="dup-actions-bar" style="margin:8px -24px -24px -24px;">
            <button type="button" class="btn btn-secondary" onclick="tmCloseModal('tmCreateEventModal')">Cancel</button>
            <button type="submit" id="ef_submit_btn" class="btn btn-primary" style="background:var(--navy);color:#FFF;font-weight:700;">
              Create Event Project
            </button>
          </div>
        </form>
      </div>
    </div>
    `;

    setTimeout(() => {
      const codeInp = $tm('ef_code');
      if (codeInp) codeInp.focus();
    }, 100);
  };

  window.tmHandleEventFormSubmit = async function(e) {
    e.preventDefault();
    const submitBtn = $tm('ef_submit_btn');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerText = 'Creating Event...';
    }

    const payload = {
      event_code: ($tm('ef_code')?.value || '').trim().toUpperCase(),
      event_name: ($tm('ef_name')?.value || '').trim(),
      event_type_id: parseInt($tm('ef_type_id')?.value, 10) || null,
      location: ($tm('ef_location')?.value || '').trim(),
      start_date: $tm('ef_start_date')?.value || null,
      end_date: $tm('ef_end_date')?.value || null,
      status: $tm('ef_status')?.value || 'ACTIVE',
      auto_scaffold_tasks: Boolean($tm('ef_auto_scaffold')?.checked)
    };

    try {
      const res = await apiRequest('/api/tasks/events', {
        method: 'POST',
        body: payload
      });
      tmCloseModal('tmCreateEventModal');
      toast('Event project created successfully in CRM & Task Manager!');
      await tmLoadEvents();
      if (res.data && res.data.id) {
        await tmOpenEventWorkspace(res.data.id);
      }
    } catch (err) {
      alert(`Could not create event: ${err.message}`);
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerText = 'Create Event Project';
      }
    }
  };

  window.tmOpenEventWorkspace = async function(eventId) {
    try {
      const admin = isTaskAdmin();
      const res = await apiRequest(`/api/tasks/events/${eventId}`);
      const ev = res.data;
      if (!ev) return;

      const tb = ev.teamsBreakdown || { sales: [], digital: [], operations: [], support: [], other: [] };
      const tasks = ev.tasks || [];
      const total = tasks.length;
      const comp = tasks.filter(t => t.status === 'COMPLETED').length;
      const pct = total > 0 ? Math.round((comp / total) * 100) : 0;

      const renderWorkstreamTaskRow = (t) => {
        const isTimerRunning = isTaskTimerRunning(t.id);
    const runningTimer = getTaskTimer(t.id);
        return `
        <div style="background:#FFF;border:1px solid #E2E8F0;border-radius:10px;padding:12px 14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div style="flex:1;min-width:240px;">
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px;">
              <span class="task-code">${escHtml(t.task_code)}</span>
              <span class="badge-priority ${t.priority.toLowerCase()}">${escHtml(t.priority)}</span>
              <span style="font-size:11px;font-weight:700;color:var(--muted);">${formatMins(t.actual_minutes || 0)} logged</span>
            </div>
            <strong style="font-size:14px;color:var(--navy);display:block;cursor:pointer;" onclick="tmOpenTaskDetails('${t.id}')">
              ${escHtml(t.title)}
            </strong>
            <div style="font-size:12px;color:var(--muted);margin-top:2px;">
              👤 Assignee: <strong>${escHtml(t.owner_name || 'Unassigned')}</strong> · Due: <strong>${t.due_date ? new Date(t.due_date).toLocaleDateString() : 'No date'}</strong>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <select onchange="tmChangeTaskStatus('${t.id}', this.value); tmOpenEventWorkspace('${eventId}');" style="font-size:12px;font-weight:700;border:1px solid #CBD5E1;border-radius:6px;padding:3px 6px;">
              <option value="OPEN" ${t.status === 'OPEN' ? 'selected' : ''}>Open</option>
              <option value="IN_PROGRESS" ${t.status === 'IN_PROGRESS' ? 'selected' : ''}>In Progress</option>
              <option value="IN_REVIEW" ${t.status === 'IN_REVIEW' || t.status === 'REVIEW' ? 'selected' : ''}>In Review</option>
              <option value="COMPLETED" ${t.status === 'COMPLETED' ? 'selected' : ''}>Completed</option>
            </select>
            ${isTimerRunning ? `
            <button class="btn btn-sm btn-timer active" onclick="tmStopTimer('${t.id}')" title="Stop Timer">
              ⏹️ Stop
            </button>
            ` : `
            <button class="btn btn-sm btn-timer" onclick="tmStartTimer('${t.id}')" title="Start Timer">
              ▶️ Start
            </button>
            `}
            <button class="btn btn-sm btn-secondary" onclick="tmOpenTaskDetails('${t.id}')" title="View details">
              Inspect &rarr;
            </button>
          </div>
        </div>
        `;
      };

      const anchor = $tm('tmModalAnchor');
      anchor.innerHTML = `
      <div class="dup-modal-overlay" id="tmEventWorkspaceModal" style="display:flex;">
        <div class="dup-modal-box" style="max-width:880px;max-height:90vh;display:flex;flex-direction:column;">
          <!-- Modal Header with full CRM Details -->
          <div style="display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:14px;border-bottom:1px solid var(--border);">
            <div style="flex:1;">
              <div style="font-size:11.5px;font-weight:800;color:#4338CA;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:4px;display:flex;align-items:center;gap:6px;">
                <span>🚀 Event Project Workspace</span>
              </div>
              <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;flex-wrap:wrap;">
                <span class="task-code" style="font-size:14px;font-weight:800;background:#EEF2FF;color:#4338CA;border:1.5px solid #C7D2FE;padding:4px 10px;border-radius:6px;">
                  ${escHtml(ev.event_code)}
                </span>
                <h2 style="font-size:20px;font-weight:800;color:var(--navy);margin:0;line-height:1.2;">
                  ${escHtml(ev.event_name)}
                </h2>
                <span style="font-size:11.5px;background:#EBF7FF;color:#0284C7;padding:3px 8px;border-radius:6px;font-weight:700;">
                  ${escHtml(ev.event_type || 'General')}
                </span>
                <span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:${(ev.status || '').toUpperCase() === 'ACTIVE' ? '#ECFDF5' : '#F1F5F9'};color:${(ev.status || '').toUpperCase() === 'ACTIVE' ? '#065F46' : '#475569'};">
                  ${escHtml(ev.status || 'ACTIVE')}
                </span>
                ${ev.crm_event_id ? `
                <span style="font-size:10.5px;background:#F1F5F9;color:var(--muted);padding:2px 6px;border-radius:4px;font-weight:600;">
                  CRM ID #${ev.crm_event_id}
                </span>` : ''}
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:14px;font-size:12.5px;color:var(--navy);background:#F8FAFC;padding:8px 12px;border-radius:8px;border:1px solid #E2E8F0;">
                <div>📍 Location: <strong>${escHtml(ev.location && ev.location !== '-' ? ev.location : '—')}</strong></div>
                <div>📅 Start Date: <strong>${formatEventDate(ev.start_date || ev.event_date)}</strong></div>
                <div>🏁 End Date: <strong>${formatEventDate(ev.end_date)}</strong></div>
              </div>
            </div>
            <button class="btn" onclick="tmCloseModal('tmEventWorkspaceModal')" style="font-size:22px;color:var(--muted);margin-left:12px;">&times;</button>
          </div>

          <!-- CRM Lead Pipeline & Progress Banner -->
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:14px 0;background:#F0FDF4;border:1.5px solid #86EFAC;border-radius:12px;padding:12px 18px;">
            <div>
              <span style="font-size:11px;color:#166534;font-weight:700;text-transform:uppercase;">CRM Lead Pipeline</span>
              <div style="font-size:20px;font-weight:800;color:#15803D;margin-top:2px;">
                👥 ${ev.lead_pipeline_count} Active Leads
              </div>
              <span style="font-size:11.5px;color:#166534;">Assigned to Sales &amp; Telecallers for routine follow-ups</span>
            </div>
            <div>
              <span style="font-size:11px;color:#166534;font-weight:700;text-transform:uppercase;">Workstream Execution</span>
              <div style="font-size:20px;font-weight:800;color:#15803D;margin-top:2px;">
                📋 ${comp} / ${total} Tasks <span style="font-size:13px;font-weight:600;">(${pct}%)</span>
              </div>
              <div style="background:#DCFCE7;border-radius:6px;height:6px;margin-top:6px;overflow:hidden;">
                <div style="background:#16A34A;width:${pct}%;height:100%;"></div>
              </div>
            </div>
          </div>

          <!-- Quick Action Bar -->
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
            <div style="display:flex;gap:8px;">
              <button class="btn btn-sm btn-primary" onclick="tmOpenCreateTaskForEvent('${ev.id}', '${escHtml(ev.event_code)}')" style="background:var(--cyan);color:#0F0147;font-weight:800;border-radius:8px;">
                + Add Task to [${escHtml(ev.event_code)}]
              </button>
              <button class="btn btn-sm" style="background:#EBF7FF;color:#0284C7;border:1px solid #BAE6FD;border-radius:8px;font-weight:700;" onclick="tmScaffoldEvent('${ev.id}')">
                ⚡ Auto-Generate Team Tasks
              </button>
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              <button class="btn btn-sm btn-secondary" onclick="tmFilterBoardByEvent('${ev.id}', '${escHtml(ev.event_code)}')">
                View on Kanban Board &rarr;
              </button>
              ${admin ? `
              <button class="btn btn-sm" style="background:#FEE2E2;color:#B91C1C;border:1.5px solid #FCA5A5;border-radius:8px;font-weight:700;padding:5px 12px;" onclick="tmDeleteEventProject('${ev.id}', '${escHtml(ev.event_name).replace(/'/g, "\\'")}')">
                🗑️ Delete Event Project
              </button>
              ` : ''}
            </div>
          </div>

          <!-- Multi-Team Workstreams List -->
          <div style="overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:16px;padding-right:4px;">
            <!-- 1. Sales & Telecaller Workstream -->
            <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:14px 16px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                <div style="display:flex;align-items:center;gap:8px;">
                  <span style="font-size:16px;">📞</span>
                  <strong style="font-size:14px;color:var(--navy);">Sales &amp; Telecalling Workstream</strong>
                  <span class="badge-pill" style="font-size:11px;">${tb.sales.length} Tasks</span>
                </div>
                <span style="font-size:12px;color:var(--muted);">Routine daily calling &amp; registrations</span>
              </div>
              <div style="display:flex;flex-direction:column;gap:8px;">
                ${tb.sales.length > 0 ? tb.sales.map(renderWorkstreamTaskRow).join('') : `
                  <div style="font-size:12.5px;color:var(--muted);padding:8px 0;">No sales/telecaller tasks created yet. Click "+ Add Task to Event" or "⚡ Auto-Generate".</div>
                `}
              </div>
            </div>

            <!-- 2. Digital Marketing Workstream -->
            <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:14px 16px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                <div style="display:flex;align-items:center;gap:8px;">
                  <span style="font-size:16px;">🎨</span>
                  <strong style="font-size:14px;color:var(--navy);">Digital Marketing Workstream</strong>
                  <span class="badge-pill" style="font-size:11px;">${tb.digital.length} Tasks</span>
                </div>
                <span style="font-size:12px;color:var(--muted);">Ad creatives, videos, WhatsApp &amp; emailers</span>
              </div>
              <div style="display:flex;flex-direction:column;gap:8px;">
                ${tb.digital.length > 0 ? tb.digital.map(renderWorkstreamTaskRow).join('') : `
                  <div style="font-size:12.5px;color:var(--muted);padding:8px 0;">No marketing tasks created yet. Click "+ Add Task to Event" or "⚡ Auto-Generate".</div>
                `}
              </div>
            </div>

            <!-- 3. Operations & Logistics Workstream -->
            <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:14px 16px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                <div style="display:flex;align-items:center;gap:8px;">
                  <span style="font-size:16px;">⚙️</span>
                  <strong style="font-size:14px;color:var(--navy);">Operations &amp; Logistics Workstream</strong>
                  <span class="badge-pill" style="font-size:11px;">${tb.operations.length} Tasks</span>
                </div>
                <span style="font-size:12px;color:var(--muted);">Venue booking, AV, stage, equipment &amp; vessels</span>
              </div>
              <div style="display:flex;flex-direction:column;gap:8px;">
                ${tb.operations.length > 0 ? tb.operations.map(renderWorkstreamTaskRow).join('') : `
                  <div style="font-size:12.5px;color:var(--muted);padding:8px 0;">No operations tasks created yet. Click "+ Add Task to Event" or "⚡ Auto-Generate".</div>
                `}
              </div>
            </div>

            <!-- 4. Support & Registration Workstream -->
            <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:14px 16px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                <div style="display:flex;align-items:center;gap:8px;">
                  <span style="font-size:16px;">🏷️</span>
                  <strong style="font-size:14px;color:var(--navy);">Support &amp; Delegate Check-in Workstream</strong>
                  <span class="badge-pill" style="font-size:11px;">${tb.support.length} Tasks</span>
                </div>
                <span style="font-size:12px;color:var(--muted);">Badges, kits, delegate check-in &amp; help desk</span>
              </div>
              <div style="display:flex;flex-direction:column;gap:8px;">
                ${tb.support.length > 0 ? tb.support.map(renderWorkstreamTaskRow).join('') : `
                  <div style="font-size:12.5px;color:var(--muted);padding:8px 0;">No support tasks created yet. Click "+ Add Task to Event" or "⚡ Auto-Generate".</div>
                `}
              </div>
            </div>

            ${tb.other.length > 0 ? `
            <!-- 5. Additional Workstreams -->
            <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:14px 16px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                <div style="display:flex;align-items:center;gap:8px;">
                  <span style="font-size:16px;">📌</span>
                  <strong style="font-size:14px;color:var(--navy);">Other Event Tasks</strong>
                  <span class="badge-pill" style="font-size:11px;">${tb.other.length} Tasks</span>
                </div>
              </div>
              <div style="display:flex;flex-direction:column;gap:8px;">
                ${tb.other.map(renderWorkstreamTaskRow).join('')}
              </div>
            </div>
            ` : ''}
          </div>
        </div>
      </div>
      `;
    } catch (e) {
      alert('Error opening event workspace: ' + e.message);
    }
  };

  // =========================================================================
  // Tab 5: Approvals Inbox
  // =========================================================================
  function renderApprovalsTab() {
    if (!isExecutiveLeader()) {
      return `
      <div class="card" style="padding:48px 24px;text-align:center;background:#FFF;border-radius:16px;border:1px solid var(--border);">
        <div style="font-size:40px;margin-bottom:12px;">🔒</div>
        <h3 style="font-size:17px;font-weight:700;color:var(--navy);">Access Restricted</h3>
        <p style="font-size:13.5px;color:var(--muted);max-width:480px;margin:6px auto 0 auto;">
          The Approvals Queue is accessible only to Administrators, Directors, and the CEO.
        </p>
      </div>`;
    }

    const pendingTasks = (tm.tasks || []).filter(t => t.approval_status === 'PENDING');

    return `
    <div style="display:flex;flex-direction:column;gap:18px;">
      <div style="background:#FFF;padding:18px 24px;border-radius:14px;border:1px solid var(--border);">
        <h3 style="font-size:16px;font-weight:700;color:var(--navy);">Approval Requests Queue</h3>
        <p style="font-size:13px;color:var(--muted);margin:2px 0 0 0;">
          Tasks marked with required approvals remain strictly blocked from timer tracking and execution until approved.
        </p>
      </div>

      <div class="card" style="padding:20px;background:#FFF;border-radius:16px;border:1px solid var(--border);">
        ${pendingTasks.length === 0 ? `
          <div style="text-align:center;padding:40px;color:var(--muted);">
            <div style="font-size:32px;margin-bottom:8px;">✅</div>
            <strong style="font-size:14.5px;">All caught up!</strong>
            <p style="font-size:13px;margin-top:2px;">There are no tasks currently awaiting managerial approval.</p>
          </div>
        ` : `
          <div style="display:flex;flex-direction:column;gap:12px;">
            ${pendingTasks.map(t => `
              <div style="border:1px solid #E2E8F0;border-radius:12px;padding:16px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:14px;background:#FFFDF7;">
                <div style="flex:1;min-width:260px;">
                  <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
                    <span class="task-code">${escHtml(t.task_code)}</span>
                    <span style="font-size:11px;background:#FEF3C7;color:#92400E;padding:2px 7px;border-radius:4px;font-weight:700;">Awaiting Approval</span>
                    <span class="badge-priority ${t.priority.toLowerCase()}">${escHtml(t.priority)}</span>
                  </div>
                  <strong style="font-size:15px;color:var(--navy);">${escHtml(t.title)}</strong>
                  <div style="font-size:12.5px;color:var(--muted);margin-top:4px;">
                    Requested by: <strong>${escHtml(t.created_by_name || t.owner_name || 'Staff')}</strong> · Team: <strong>${getTeamNameById(t.team_id)}</strong> · Est: <strong>${formatMins(t.estimated_minutes)}</strong>
                  </div>
                </div>

                <div style="display:flex;align-items:center;gap:10px;">
                  <button class="btn btn-sm btn-secondary" onclick="tmOpenTaskDetails('${t.id}')">
                    Inspect
                  </button>
                  <button class="btn btn-sm" style="background:#EF4444;color:#FFF;border-radius:8px;font-weight:700;" onclick="tmSubmitApproval('${t.id}', 'REJECTED')">
                    Reject
                  </button>
                  <button class="btn btn-sm" style="background:#10B981;color:#FFF;border-radius:8px;font-weight:700;" onclick="tmSubmitApproval('${t.id}', 'APPROVED')">
                    ✓ Approve
                  </button>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    </div>
    `;
  }

  window.tmSubmitApproval = async function(taskId, decision) {
    if (!isExecutiveLeader()) {
      alert('Only Admin, Director, or CEO can approve or reject tasks.');
      return;
    }
    const notes = prompt(`Enter ${decision.toLowerCase()} notes (optional):`);
    if (notes === null) return; // User cancelled prompt
    try {
      await apiRequest(`/api/tasks/${taskId}/approval`, {
        method: 'POST',
        body: { decision, notes }
      });
      toast(`Task ${decision.toLowerCase()} successfully`);
      await tmLoadAll();
    } catch (e) {
      alert(`Approval error: ${e.message}`);
    }
  };

  // =========================================================================
  // Smart Duplicate Search Modal (Prompt Requirement)
  // =========================================================================
  window.tmOpenDuplicateSearchModal = function() {
    const anchor = $tm('tmModalAnchor');
    anchor.innerHTML = `
    <div class="dup-modal-overlay" id="tmDupModal">
      <div class="dup-modal-box">
        <div class="dup-modal-head">
          <div style="display:flex;align-items:center;gap:10px;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:20px;height:20px;color:var(--cyan);"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.3-4.3"/></svg>
            <h3 style="font-size:16px;font-weight:700;color:var(--navy);margin:0;">Create Task — Check Existing Work</h3>
          </div>
          <button class="btn" onclick="tmCloseModal('tmDupModal')" style="font-size:20px;color:var(--muted);">&times;</button>
        </div>

        <div class="dup-modal-body">
          <p style="font-size:13.5px;color:var(--muted);margin:0;">
            Type your task title below. We'll search for open and in-progress tasks to prevent duplicate efforts.
          </p>

          <input type="text" id="tmDupInput" class="dup-search-input" placeholder="Type task title or keyword (e.g., 'Webinar setup', 'Onboarding call')..." oninput="tmOnDupSearchInput(this.value)">

          <div id="tmDupResultsContainer" style="display:none;flex-direction:column;gap:8px;">
            <div style="font-size:12.5px;font-weight:700;color:var(--navy);">Matching Open Tasks Found:</div>
            <div class="dup-results-list" id="tmDupResultsList"></div>
          </div>
        </div>

        <div class="dup-actions-bar">
          <button class="btn btn-secondary" onclick="tmCloseModal('tmDupModal')">Cancel</button>
          <button class="btn btn-primary" style="background:var(--navy);color:#FFF;" onclick="tmProceedToCreateTask()">
            Create Separate Task &rarr;
          </button>
        </div>
      </div>
    </div>
    `;

    setTimeout(() => {
      const inp = $tm('tmDupInput');
      if (inp) inp.focus();
    }, 100);
  };

  window.tmOnDupSearchInput = function(val) {
    clearTimeout(tm.dupSearchTimer);
    if (!val || val.trim().length < 2) {
      $tm('tmDupResultsContainer').style.display = 'none';
      return;
    }

    tm.dupSearchTimer = setTimeout(async () => {
      try {
        const res = await apiRequest(`/api/tasks/search-duplicates?q=${encodeURIComponent(val)}`);
        const list = res.data || [];
        const container = $tm('tmDupResultsContainer');
        const listEl = $tm('tmDupResultsList');

        if (list.length > 0) {
          container.style.display = 'flex';
          listEl.innerHTML = list.map(item => `
            <div class="dup-hit-item">
              <div>
                <div style="display:flex;align-items:center;gap:6px;margin-bottom:2px;">
                  <span class="task-code">${escHtml(item.task_code)}</span>
                  <span style="font-size:10px;background:#EBF7FF;color:#0284C7;padding:2px 6px;border-radius:4px;font-weight:700;">${getTeamNameById(item.team_id)}</span>
                  <span style="font-size:10px;background:#F1F5F9;color:#475569;padding:2px 6px;border-radius:4px;font-weight:700;">${escHtml(item.status)}</span>
                </div>
                <strong style="font-size:13.5px;color:var(--navy);">${escHtml(item.title)}</strong>
                <div style="font-size:11.5px;color:var(--muted);">Assignee: ${escHtml(item.owner_name || 'Unassigned')}</div>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <button class="btn btn-sm btn-secondary" onclick="tmSelectExistingTask('${item.id}')" title="Open this existing task">
                  Open Existing
                </button>
                <button class="btn btn-sm" style="background:var(--cyan);color:#0F0147;font-weight:700;" onclick="tmAddSubtaskToParent('${item.id}', '${escHtml(item.title)}')">
                  + Add Subtask
                </button>
              </div>
            </div>
          `).join('');
        } else {
          container.style.display = 'none';
        }
      } catch (e) {
        console.error('Error in duplicate search:', e);
      }
    }, 280);
  };

  window.tmSelectExistingTask = function(taskId) {
    tmCloseModal('tmDupModal');
    tmOpenTaskDetails(taskId);
  };

  window.tmAddSubtaskToParent = function(parentId, parentTitle) {
    tmCloseModal('tmDupModal');
    tmOpenTaskFormModal({
      parent_task_id: parentId,
      parentTitle: parentTitle,
      title: ''
    });
  };

  window.tmProceedToCreateTask = function() {
    const inputVal = $tm('tmDupInput') ? $tm('tmDupInput').value.trim() : '';
    tmCloseModal('tmDupModal');
    tmOpenTaskFormModal({ title: inputVal });
  };

  // =========================================================================
  // Task Creation & Editing Modal
  // =========================================================================
  window.tmOpenTaskFormModal = function(defaults = {}) {
    const anchor = $tm('tmModalAnchor');
    const myEmpId = (session && (session.employeeId || session.employee_id)) || null;
    const admin = isTaskAdmin();

    // Determine default team from logged-in user or defaults
    const myMember = (tm.teamMembers || []).find(m => Number(m.employee_id) === Number(myEmpId));
    let myDefaultTeamId = 1;
    if (myMember) {
      if (String(myMember.designation || '').toLowerCase().includes('tele caller')) {
        myDefaultTeamId = 30;
      } else if (myMember.team_id) {
        myDefaultTeamId = Number(myMember.team_id);
      }
    } else if (session?.team_id) {
      myDefaultTeamId = Number(session.team_id);
    }

    const targetTeamId = defaults.team_id != null ? Number(defaults.team_id) : myDefaultTeamId;
    const targetOwnerId = defaults.owner_employee_id != null ? Number(defaults.owner_employee_id) : myEmpId;
    const targetEstMins = defaults.est_minutes != null ? Number(defaults.est_minutes) : 60;

    anchor.innerHTML = `
    <div class="dup-modal-overlay" id="tmFormModal">
      <div class="dup-modal-box" style="max-width:620px;">
        <div class="dup-modal-head">
          <h3 style="font-size:16px;font-weight:700;color:var(--navy);margin:0;">
            ${defaults.parent_task_id ? 'Add Subtask to ' + escHtml(defaults.parentTitle || 'Parent Task') : (defaults.id ? 'Edit Task' : 'Create New Task')}
          </h3>
          <button class="btn" onclick="tmCloseModal('tmFormModal')" style="font-size:20px;color:var(--muted);">&times;</button>
        </div>

        <form id="tmNewTaskForm" onsubmit="tmHandleTaskFormSubmit(event)" class="dup-modal-body" style="gap:14px;">
          <input type="hidden" id="tf_id" value="${defaults.id || ''}">
          <input type="hidden" id="tf_parent_id" value="${defaults.parent_task_id || ''}">

          ${defaults.allocHint ? `
            <div style="background:#EFF6FF;border:1.5px solid #BFDBFE;border-radius:10px;padding:10px 14px;display:flex;align-items:center;gap:10px;font-size:13px;color:#1E40AF;">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:18px;height:18px;flex-shrink:0;"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
              <div>${defaults.allocHint}</div>
            </div>
          ` : ''}

          <div>
            <label style="display:block;font-size:12.5px;font-weight:700;color:var(--navy);margin-bottom:4px;">Task Title *</label>
            <input type="text" id="tf_title" required class="dup-search-input" style="padding:9px 14px;font-size:14px;" value="${escHtml(defaults.title || '')}" placeholder="What needs to be done?">
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
            <div>
              <label style="display:block;font-size:12.5px;font-weight:700;color:var(--navy);margin-bottom:4px;">Target Team *</label>
              <select id="tf_team_id" required onchange="tmUpdateAssigneeOptionsForTeam(this.value)" style="width:100%;padding:9px 12px;border:1px solid var(--border);border-radius:10px;">
                ${(tm.teams && tm.teams.length ? tm.teams : [
                  { team_id: 1, team_name: 'Sales' },
                  { team_id: 30, team_name: 'Tele Caller' },
                  { team_id: 2, team_name: 'Accounts' },
                  { team_id: 3, team_name: 'Operations' },
                  { team_id: 4, team_name: 'Support' },
                  { team_id: 21, team_name: 'Digital Marketing' },
                  { team_id: 22, team_name: 'Service' }
                ]).map(tmItem => `
                  <option value="${tmItem.team_id}" ${Number(targetTeamId) === Number(tmItem.team_id) ? 'selected' : ''}>
                    ${escHtml(tmItem.team_name)} Team
                  </option>
                `).join('')}
              </select>
            </div>
            <div>
              <label style="display:block;font-size:12.5px;font-weight:700;color:var(--navy);margin-bottom:4px;">Assignee</label>
              <select id="tf_owner_id" style="width:100%;padding:9px 12px;border:1px solid var(--border);border-radius:10px;">
                <option value="">— Select Assignee —</option>
              </select>
            </div>
          </div>

          <div>
            <label style="display:block;font-size:12.5px;font-weight:700;color:var(--navy);margin-bottom:4px;">Linked Event Project (Optional)</label>
            <select id="tf_event_id" style="width:100%;padding:9px 12px;border:1px solid var(--border);border-radius:10px;">
              <option value="">— No Event (General Work) —</option>
              ${(tm.events || []).map(ev => `
                <option value="${ev.id}" ${(defaults.event_id && String(defaults.event_id) === String(ev.id)) ? 'selected' : ''}>
                  [${escHtml(ev.event_code || 'EVENT')}] ${escHtml(ev.event_name || ev.title)}
                </option>
              `).join('')}
            </select>
            <span style="font-size:11.5px;color:var(--muted);display:block;margin-top:3px;">
              Linking to an event adds this task to the event's cross-team workstream monitor and employee's routine workload.
            </span>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;">
            <div>
              <label style="display:block;font-size:12.5px;font-weight:700;color:var(--navy);margin-bottom:4px;">Priority</label>
              <select id="tf_priority" style="width:100%;padding:9px 12px;border:1px solid var(--border);border-radius:10px;">
                <option value="NORMAL">Normal</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical (Urgent)</option>
                <option value="LOW">Low</option>
              </select>
            </div>
            <div>
              <label style="display:block;font-size:12.5px;font-weight:700;color:var(--navy);margin-bottom:4px;">Est. Time (Mins) <span style="font-weight:400;color:var(--muted);">(Optional)</span></label>
              <input type="number" id="tf_est_mins" min="0" step="5" placeholder="Optional (e.g. 60)" value="${(targetEstMins && targetEstMins !== 60) ? targetEstMins : ''}" style="width:100%;padding:8px 12px;border:1px solid var(--border);border-radius:10px;">
            </div>
            <div>
              <label style="display:block;font-size:12.5px;font-weight:700;color:var(--navy);margin-bottom:4px;">Due Date</label>
              <input type="date" id="tf_due_date" style="width:100%;padding:8px 12px;border:1px solid var(--border);border-radius:10px;">
            </div>
          </div>

          <div>
            <label style="display:block;font-size:12.5px;font-weight:700;color:var(--navy);margin-bottom:4px;">Description / Instructions</label>
            <textarea id="tf_description" rows="3" style="width:100%;padding:10px 14px;border:1px solid var(--border);border-radius:10px;font-size:13.5px;" placeholder="Add any details, checklists or requirements..."></textarea>
          </div>

          <!-- Approval Gate Toggle -->
          <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:12px 14px;">
            <label style="display:flex;align-items:center;gap:10px;cursor:pointer;">
              <input type="checkbox" id="tf_requires_approval" style="width:16px;height:16px;">
              <span style="font-size:13px;font-weight:700;color:var(--navy);">Requires Managerial Approval</span>
            </label>
            <p style="font-size:12px;color:var(--muted);margin:4px 0 0 26px;">
              If checked, this task cannot be worked on or have its timer started until authorized by a manager.
            </p>
          </div>

          <div class="dup-actions-bar" style="margin:8px -24px -24px -24px;">
            <button type="button" class="btn btn-secondary" onclick="tmCloseModal('tmFormModal')">Cancel</button>
            <button type="submit" id="tmTaskSubmitBtn" class="btn btn-primary" style="background:var(--cyan);color:#0F0147;font-weight:700;">
              Save &amp; Allocate Task
            </button>
          </div>
        </form>
      </div>
    </div>
    `;

    setTimeout(() => {
      tmUpdateAssigneeOptionsForTeam(targetTeamId, targetOwnerId);
    }, 0);
  };

  window.tmUpdateAssigneeOptionsForTeam = function(teamIdVal, selectedOwnerId) {
    const ownerSelect = $tm('tf_owner_id');
    if (!ownerSelect) return;
    ownerSelect.disabled = false;

    const teamId = parseInt(teamIdVal, 10);
    const myEmpId = (session && (session.employeeId || session.employee_id)) ? Number(session.employeeId || session.employee_id) : null;
    const nonExecMembers = (tm.teamMembers || []).filter(m => !isExecutive(m));

    let teamMembers = [];
    if (teamId === 30) {
      teamMembers = nonExecMembers.filter(m => String(m.designation || '').toLowerCase().includes('tele caller') || m.team_id === 30);
    } else if (teamId === 1) {
      teamMembers = nonExecMembers.filter(m => (m.team_id === 1 || String(m.department || '').toLowerCase().includes('sales')) && !String(m.designation || '').toLowerCase().includes('tele caller'));
    } else if (teamId === 2) {
      teamMembers = nonExecMembers.filter(m => m.team_id === 2 || /account|hr/i.test(m.department || '') || /account|hr/i.test(m.designation || ''));
    } else if (teamId === 3) {
      teamMembers = nonExecMembers.filter(m => m.team_id === 3 || /operation/i.test(m.department || '') || /operation/i.test(m.designation || ''));
    } else if (teamId === 4) {
      teamMembers = nonExecMembers.filter(m => m.team_id === 4 || /support/i.test(m.department || '') || /support/i.test(m.designation || ''));
    } else if (teamId === 21) {
      teamMembers = nonExecMembers.filter(m => m.team_id === 21 || /digital/i.test(m.department || '') || /digital/i.test(m.designation || ''));
    } else if (teamId === 22) {
      teamMembers = nonExecMembers.filter(m => m.team_id === 22 || /service/i.test(m.department || '') || /service/i.test(m.designation || ''));
    } else {
      teamMembers = nonExecMembers.filter(m => m.team_id === teamId);
    }

    const otherMembers = nonExecMembers.filter(m => !teamMembers.some(tmItem => Number(tmItem.employee_id) === Number(m.employee_id)));
    const currentVal = selectedOwnerId != null ? Number(selectedOwnerId) : (ownerSelect.value ? Number(ownerSelect.value) : myEmpId);

    let html = '';
    // Option to assign to self if logged-in user is known
    if (myEmpId) {
      const myMem = (tm.teamMembers || []).find(m => Number(m.employee_id) === myEmpId);
      const myLabel = myMem ? `${myMem.name} (Self)` : 'Assign to Myself';
      html += `<option value="${myEmpId}" ${currentVal === myEmpId ? 'selected' : ''}>👤 ${escHtml(myLabel)}</option>`;
    } else {
      html += `<option value="">— Select Assignee —</option>`;
    }

    if (teamMembers.length > 0) {
      html += `<optgroup label="Team Members (${teamMembers.length})">`;
      for (const m of teamMembers) {
        if (myEmpId && Number(m.employee_id) === myEmpId) continue;
        const isSel = currentVal === Number(m.employee_id) ? 'selected' : '';
        html += `<option value="${m.employee_id}" ${isSel}>${escHtml(m.name)} (${escHtml(m.designation || m.department || 'Staff')})</option>`;
      }
      html += `</optgroup>`;
    }

    if (otherMembers.length > 0) {
      html += `<optgroup label="Other Active Staff (Cross-team)">`;
      for (const m of otherMembers) {
        if (myEmpId && Number(m.employee_id) === myEmpId) continue;
        const isSel = currentVal === Number(m.employee_id) ? 'selected' : '';
        html += `<option value="${m.employee_id}" ${isSel}>${escHtml(m.name)} (${escHtml(m.designation || m.department || 'Staff')})</option>`;
      }
      html += `</optgroup>`;
    }

    ownerSelect.innerHTML = html;
  };

  let isTaskFormSubmitting = false;

  window.tmHandleTaskFormSubmit = async function(e) {
    e.preventDefault();
    if (isTaskFormSubmitting) return;

    const submitBtn = $tm('tmTaskSubmitBtn') || (e.target ? e.target.querySelector('button[type="submit"]') : null);
    const originalBtnHtml = submitBtn ? submitBtn.innerHTML : 'Save &amp; Allocate Task';

    isTaskFormSubmitting = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.style.opacity = '0.7';
      submitBtn.style.cursor = 'not-allowed';
      submitBtn.innerHTML = `
        <span style="display:inline-flex;align-items:center;gap:8px;">
          <span style="display:inline-block;width:14px;height:14px;border:2px solid #0F0147;border-top-color:transparent;border-radius:50%;animation:tmSpin 0.7s linear infinite;"></span>
          Allocating Task...
        </span>
      `;
    }

    const myEmpId = (session && (session.employeeId || session.employee_id)) || null;
    const ownerEl = $tm('tf_owner_id');
    const ownerVal = (ownerEl && ownerEl.value) ? parseInt(ownerEl.value, 10) : myEmpId;
    const eventIdVal = ($tm('tf_event_id')?.value && $tm('tf_event_id').value.trim() !== '') ? $tm('tf_event_id').value.trim() : null;

    const payload = {
      title: $tm('tf_title').value.trim(),
      team_id: parseInt($tm('tf_team_id').value, 10),
      owner_employee_id: ownerVal,
      priority: $tm('tf_priority').value,
      estimated_minutes: parseInt($tm('tf_est_mins').value, 10) || 0,
      due_date: $tm('tf_due_date').value || null,
      description: $tm('tf_description').value.trim(),
      requires_approval: $tm('tf_requires_approval').checked,
      parent_task_id: $tm('tf_parent_id').value || null,
      event_id: eventIdVal,
      task_type: eventIdVal ? 'EVENT_WORK' : 'ONE_OFF',
      source: eventIdVal ? 'EVENT' : 'MANUAL'
    };

    try {
      await apiRequest('/api/tasks', {
        method: 'POST',
        body: payload
      });
      tmCloseModal('tmFormModal');
      toast('Task successfully created!');
      const admin = isTaskAdmin();
      if (admin && payload.owner_employee_id && String(payload.owner_employee_id) !== String(myEmpId)) {
        tm.adminSelectedEmployeeId = String(payload.owner_employee_id);
        tm.assigneeFilter = String(payload.owner_employee_id);
      }
      await tmLoadAll();
      if (admin && payload.owner_employee_id && String(payload.owner_employee_id) !== String(myEmpId)) {
        await tmSelectAdminResourceView(payload.owner_employee_id);
      }
    } catch (err) {
      alert(`Could not create task: ${err.message}`);
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.style.opacity = '1';
        submitBtn.style.cursor = 'pointer';
        submitBtn.innerHTML = originalBtnHtml;
      }
    } finally {
      isTaskFormSubmitting = false;
    }
  };

  // =========================================================================
  // Task Details Modal / Drawer
  // =========================================================================
  window.tmOpenTaskDetails = async function(taskId) {
    try {
      const res = await apiRequest(`/api/tasks/${taskId}`);
      const t = res.data;
      tm.selectedTask = t;
      const dueStatus = getDueStatus(t.due_date, t.status);
      const isOverdue = dueStatus.isOverdue;
      const isTimerRunning = isTaskTimerRunning(t.id);
      const runningTimer = getTaskTimer(t.id);
      const isApprovalPending = t.approval_status === 'PENDING';
      const admin = isTaskAdmin();
      const canApprove = isExecutiveLeader();
      const myEmpId = (typeof session !== 'undefined' && session && (session.employeeId || session.employee_id)) || null;
      const isReviewer = Boolean(t.reviewer_employee_id && myEmpId && Number(t.reviewer_employee_id) === Number(myEmpId));

      const anchor = $tm('tmModalAnchor');
      anchor.innerHTML = `
      <div class="dup-modal-overlay" id="tmDetailsModal">
        <div class="dup-modal-box" style="max-width:720px;">
          <div class="dup-modal-head">
            <div style="display:flex;align-items:center;gap:10px;">
              <span class="task-code">${escHtml(t.task_code)}</span>
              <span class="badge-priority ${t.priority.toLowerCase()}">${escHtml(t.priority)}</span>
              ${dueStatus.badgeHtml}
              ${isApprovalPending ? `<span style="font-size:11px;background:#FEF3C7;color:#92400E;padding:2px 8px;border-radius:4px;font-weight:700;">Pending Approval</span>` : ''}
            </div>
            <button class="btn" onclick="tmCloseModal('tmDetailsModal')" style="font-size:20px;color:var(--muted);">&times;</button>
          </div>

          <div class="dup-modal-body" style="gap:16px;">
            <!-- Editable Task Title -->
            <div style="margin:2px 0 4px 0;">
              <label style="font-size:11px;color:var(--muted);text-transform:uppercase;font-weight:700;display:block;margin-bottom:3px;">
                Task Title (Editable)
              </label>
              <div style="display:flex;gap:8px;align-items:center;">
                <input type="text" id="td_title_input" value="${escHtml(t.title)}" 
                  onkeydown="if(event.key==='Enter'){event.preventDefault();tmUpdateTaskTitle('${t.id}', this.value);}"
                  style="font-size:16px;font-weight:800;color:var(--navy);border:1.5px solid #CBD5E1;border-radius:8px;padding:6px 12px;width:100%;box-sizing:border-box;background:#FFF;"
                  title="Edit task title and press Enter or Save" />
                <button class="btn btn-sm btn-secondary" style="font-weight:700;white-space:nowrap;padding:6px 12px;" onclick="tmUpdateTaskTitle('${t.id}', (document.getElementById('td_title_input') ? document.getElementById('td_title_input').value : ''))">
                  Save
                </button>
              </div>
            </div>

            <!-- Handoff Banner if handed off from someone -->
            ${t.previous_owner_name ? `
              <div class="handoff-banner">
                <div style="display:flex;align-items:center;gap:12px;">
                  <div style="font-size:22px;">🔀</div>
                  <div>
                    <div style="font-size:13.5px;font-weight:700;color:#1E40AF;">
                      Handed off from <strong>${escHtml(t.previous_owner_name)}</strong> ${t.previous_team_name ? `(${escHtml(t.previous_team_name)})` : ''}
                    </div>
                    ${t.handoff_notes ? `
                      <div style="font-size:12.5px;color:#1D4ED8;margin-top:2px;">
                        ${escHtml(t.handoff_notes).replace(/\n/g, '<br>')}
                      </div>
                    ` : ''}
                  </div>
                </div>
                <button class="btn btn-sm" style="background:#2563EB;color:#FFF;border-radius:8px;font-weight:700;white-space:nowrap;" onclick="tmOpenReturnHandoffModal('${t.id}', '${escHtml(t.previous_owner_name)}')">
                  ↩ Return to ${escHtml(t.previous_owner_name.split(' ')[0])}
                </button>
              </div>
            ` : ''}

            <!-- Approval Gate Warning Banner if pending -->
            ${isApprovalPending ? `
              <div style="background:#FFFBEB;border:1.5px solid #FCD34D;border-radius:12px;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                <div>
                  <strong style="color:#92400E;font-size:13.5px;">🔒 Approval Required Before Execution</strong>
                  <p style="color:#B45309;font-size:12.5px;margin:2px 0 0 0;">This task is awaiting managerial authorization. Timers and work execution are blocked until approved.</p>
                </div>
                ${(admin || canApprove) ? `
                <div style="display:flex;gap:8px;">
                  <button class="btn btn-sm" style="background:#EF4444;color:#FFF;border-radius:8px;font-weight:700;" onclick="tmSubmitApproval('${t.id}', 'REJECTED')">
                    Reject
                  </button>
                  <button class="btn btn-sm" style="background:#10B981;color:#FFF;border-radius:8px;font-weight:700;" onclick="tmSubmitApproval('${t.id}', 'APPROVED')">
                    ✓ Approve Now
                  </button>
                </div>
                ` : `
                <span style="font-size:12px;font-weight:700;color:#92400E;background:#FEF3C7;padding:4px 10px;border-radius:6px;">Awaiting Manager Review</span>
                `}
              </div>
            ` : ''}

            <!-- In Review Workflow Banner -->
            ${(t.status === 'IN_REVIEW' || t.status === 'REVIEW') ? `
              <div style="background:#F5F3FF;border:1.5px solid #DDD6FE;border-radius:12px;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                <div>
                  <div style="display:flex;align-items:center;gap:6px;">
                    <span style="font-size:18px;">👁️</span>
                    <strong style="color:#5B21B6;font-size:13.5px;">Awaiting Review: ${escHtml(t.reviewer_name || 'Assigned Reviewer')}</strong>
                  </div>
                  ${t.review_notes ? `
                    <div style="color:#6D28D9;font-size:12.5px;margin:3px 0 0 24px;font-style:italic;">
                      "${escHtml(t.review_notes)}"
                    </div>
                  ` : ''}
                  ${t.review_requested_at ? `
                    <div style="color:#8B5CF6;font-size:11px;margin:2px 0 0 24px;">
                      Requested on ${new Date(t.review_requested_at).toLocaleDateString()}
                    </div>
                  ` : ''}
                </div>
                ${(admin || isReviewer) ? `
                <div style="display:flex;gap:8px;">
                  <button class="btn btn-sm" style="background:#EF4444;color:#FFF;border-radius:8px;font-weight:700;" onclick="tmPromptRequestChanges('${t.id}')">
                    ↩ Request Changes
                  </button>
                  <button class="btn btn-sm" style="background:#10B981;color:#FFF;border-radius:8px;font-weight:700;" onclick="tmApproveReview('${t.id}')">
                    ✓ Approve & Complete
                  </button>
                </div>
                ` : `
                <span style="font-size:12px;font-weight:700;color:#6D28D9;background:#EDE9FE;padding:4px 10px;border-radius:6px;">Assigned Reviewer</span>
                `}
              </div>
            ` : ''}

            <!-- Meta attributes -->
            <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(130px, 1fr));gap:10px;background:#F8FAFC;padding:12px 14px;border-radius:12px;border:1px solid #E2E8F0;">
              <div>
                <span style="font-size:11px;color:var(--muted);text-transform:uppercase;font-weight:600;">Status</span>
                <select onchange="tmChangeTaskStatus('${t.id}', this.value)" style="margin-top:2px;font-size:12.5px;font-weight:700;border:1px solid #CBD5E1;border-radius:6px;padding:4px 6px;width:100%;background:#FFF;">
                  <option value="OPEN" ${t.status === 'OPEN' ? 'selected' : ''}>Open</option>
                  <option value="IN_PROGRESS" ${t.status === 'IN_PROGRESS' ? 'selected' : ''}>In Progress</option>
                  <option value="IN_REVIEW" ${t.status === 'IN_REVIEW' || t.status === 'REVIEW' ? 'selected' : ''}>In Review</option>
                  <option value="COMPLETED" ${t.status === 'COMPLETED' ? 'selected' : ''}>Completed</option>
                  <option value="BLOCKED" ${t.status === 'BLOCKED' ? 'selected' : ''}>Blocked</option>
                </select>
              </div>
              <div>
                <span style="font-size:11px;color:var(--muted);text-transform:uppercase;font-weight:600;">Priority</span>
                <select onchange="tmUpdateTaskPriority('${t.id}', this.value)" style="margin-top:2px;font-size:12.5px;font-weight:700;border:1px solid #CBD5E1;border-radius:6px;padding:4px 6px;width:100%;background:#FFF;">
                  <option value="NORMAL" ${t.priority === 'NORMAL' ? 'selected' : ''}>Normal</option>
                  <option value="HIGH" ${t.priority === 'HIGH' ? 'selected' : ''}>High</option>
                  <option value="CRITICAL" ${t.priority === 'CRITICAL' ? 'selected' : ''}>Critical</option>
                  <option value="LOW" ${t.priority === 'LOW' ? 'selected' : ''}>Low</option>
                </select>
              </div>
              <div>
                <span style="font-size:11px;color:var(--muted);text-transform:uppercase;font-weight:600;">Due Date</span>
                <div style="display:flex;align-items:center;gap:4px;margin-top:2px;">
                  <input type="date" id="td_due_date_input_${t.id}" value="${t.due_date ? extractDateStr(t.due_date) : ''}"
                    onchange="tmPromptDueDateChange('${t.id}', '${t.due_date ? extractDateStr(t.due_date) : ''}', this.value, this)"
                    style="font-size:12px;font-weight:700;border:1px solid #CBD5E1;border-radius:6px;padding:4px 6px;color:${dueStatus.isOverdue ? '#EF4444' : 'var(--navy)'};background:#FFF;width:100%;" />
                </div>
                ${t.due_date_reason ? `
                  <div style="margin-top:4px;font-size:11px;color:#334155;background:#F1F5F9;padding:4px 7px;border-radius:6px;border-left:3px solid #3B82F6;line-height:1.3;" title="Reason for date change">
                    <span style="font-weight:700;color:#2563EB;">Reason:</span> "${escHtml(t.due_date_reason)}"
                    ${t.due_date_changed_by_name ? `<div style="color:#64748B;font-size:10px;margin-top:2px;">— ${escHtml(t.due_date_changed_by_name)} ${t.due_date_changed_at ? `(${new Date(t.due_date_changed_at).toLocaleDateString()})` : ''}</div>` : ''}
                  </div>
                ` : ''}
              </div>
              <div>
                <span style="font-size:11px;color:var(--muted);text-transform:uppercase;font-weight:600;">Assignee</span>
                <div style="font-size:13px;font-weight:700;color:var(--navy);margin-top:6px;">👤 ${escHtml(t.owner_name || 'Unassigned')}</div>
              </div>
              ${t.reviewer_name ? `
              <div>
                <span style="font-size:11px;color:var(--muted);text-transform:uppercase;font-weight:600;">Reviewer</span>
                <div style="font-size:13px;font-weight:700;color:#6D28D9;margin-top:6px;">👁️ ${escHtml(t.reviewer_name)}</div>
              </div>
              ` : ''}
              <div>
                <span style="font-size:11px;color:var(--muted);text-transform:uppercase;font-weight:600;">Assigned By</span>
                <div style="font-size:13px;font-weight:700;color:#0284C7;margin-top:6px;">✍️ ${escHtml(t.creator_name || t.created_by_name || 'Admin')}</div>
              </div>
              <div>
                <span style="font-size:11px;color:var(--muted);text-transform:uppercase;font-weight:600;">Team</span>
                <div style="font-size:13px;font-weight:700;color:var(--navy);margin-top:6px;">${getTeamNameById(t.team_id)}</div>
              </div>
              <div>
                <span style="font-size:11px;color:var(--muted);text-transform:uppercase;font-weight:600;">Linked Event</span>
                <select onchange="tmUpdateTaskEvent('${t.id}', this.value)" style="margin-top:2px;font-size:12px;font-weight:700;border:1px solid #CBD5E1;border-radius:6px;padding:4px 6px;width:100%;background:#FFF;color:var(--navy);">
                  <option value="">— No Event —</option>
                  ${(tm.events || []).map(ev => `
                    <option value="${ev.id}" ${(t.event_id && (String(t.event_id) === String(ev.id) || String(t.event_id) === String(ev.crm_event_id))) ? 'selected' : ''}>
                      [${escHtml(ev.event_code || 'EVT')}] ${escHtml(ev.event_name || '')}
                    </option>
                  `).join('')}
                </select>
              </div>
            </div>

            <!-- Description -->
            ${t.description ? `
              <div>
                <span style="font-size:12px;font-weight:700;color:var(--navy);text-transform:uppercase;">Description</span>
                <div style="font-size:13.5px;color:#334155;background:#FFF;padding:10px 12px;border:1px solid #E2E8F0;border-radius:8px;margin-top:4px;white-space:pre-wrap;">${escHtml(t.description)}</div>
              </div>
            ` : ''}

            <!-- Time Tracking Controls -->
            <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:12px;padding:14px 18px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
              <div>
                <span style="font-size:11px;text-transform:uppercase;font-weight:700;color:#166534;">Time Tracked</span>
                <div style="font-size:18px;font-weight:800;color:#14532D;margin-top:2px;">
                  ${formatMins(t.actual_minutes || 0)} <span style="font-size:13px;font-weight:500;color:#15803D;">${(t.estimated_minutes && t.estimated_minutes > 0) ? `/ ${formatMins(t.estimated_minutes)}` : 'logged'}</span>
                </div>
              </div>

              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <button class="btn btn-sm btn-secondary" style="border:1.5px solid #CBD5E1;font-weight:700;" onclick="tmOpenHandoffModal('${t.id}')">
                  🔀 Handoff to Team Member
                </button>

                <button class="btn btn-sm btn-secondary" onclick="tmOpenManualLogModal('${t.id}')">
                  + Log Time Manually
                </button>

                ${isApprovalPending ? `
                  <button class="btn btn-sm" disabled style="opacity:0.5;">🔒 Timer Locked</button>
                ` : isTimerRunning ? `
                  <button class="btn btn-sm" style="background:#EF4444;color:#FFF;border-radius:8px;font-weight:700;" onclick="tmStopTimer('${t.id}')">
                    ⏹ Stop Timer
                  </button>
                ` : `
                  <button class="btn btn-sm" style="background:#10B981;color:#FFF;border-radius:8px;font-weight:700;" onclick="tmStartTimer('${t.id}')">
                    ▶ Start Timer
                  </button>
                `}
              </div>
            </div>

            <!-- Time Utilised by Persons & Teams Section -->
            <div style="border-top:1px solid var(--border);padding-top:16px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px;">
                <strong style="font-size:14px;color:var(--navy);display:flex;align-items:center;gap:6px;">
                  <span>⏱️</span> Time Utilised by Persons &amp; Teams
                </strong>
                <span style="font-size:12px;color:var(--muted);font-weight:600;">
                  Total: <strong>${formatMins(t.actual_minutes || 0)}</strong> across ${(t.time_by_employee || []).length} contributor${(t.time_by_employee || []).length === 1 ? '' : 's'}
                </span>
              </div>

              <!-- Grid of Team & Person Breakdown -->
              <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(280px, 1fr));gap:12px;margin-bottom:14px;">
                <!-- By Person -->
                <div class="time-breakdown-card">
                  <div style="font-size:11.5px;font-weight:700;text-transform:uppercase;color:#475569;margin-bottom:8px;">
                    👤 Time by Person
                  </div>
                  ${(t.time_by_employee && t.time_by_employee.length > 0) ? `
                    <div style="display:flex;flex-direction:column;gap:10px;">
                      ${t.time_by_employee.map(emp => {
                        const pct = t.actual_minutes > 0 ? Math.round((emp.total_minutes / t.actual_minutes) * 100) : 0;
                        return `
                          <div>
                            <div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px;">
                              <div>
                                <strong style="color:var(--navy);">${escHtml(emp.employee_name)}</strong>
                                <span style="color:var(--muted);font-size:11.5px;"> (${escHtml(emp.team_name || 'Staff')})</span>
                              </div>
                              <span style="font-weight:700;color:#0F0147;">${formatMins(emp.total_minutes)} <span style="font-weight:400;color:var(--muted);font-size:11px;">(${pct}%)</span></span>
                            </div>
                            <div class="time-progress-bar-bg">
                              <div class="time-progress-bar-fill" style="width:${pct}%;"></div>
                            </div>
                          </div>
                        `;
                      }).join('')}
                    </div>
                  ` : `
                    <div style="font-size:12px;color:var(--muted);">No work recorded yet. Start the timer to begin tracking!</div>
                  `}
                </div>

                <!-- By Team -->
                <div class="time-breakdown-card">
                  <div style="font-size:11.5px;font-weight:700;text-transform:uppercase;color:#475569;margin-bottom:8px;">
                    🏢 Time by Team
                  </div>
                  ${(t.time_by_team && t.time_by_team.length > 0) ? `
                    <div style="display:flex;flex-direction:column;gap:10px;">
                      ${t.time_by_team.map(tmItem => {
                        const pct = t.actual_minutes > 0 ? Math.round((tmItem.total_minutes / t.actual_minutes) * 100) : 0;
                        return `
                          <div>
                            <div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px;">
                              <div>
                                <strong style="color:var(--navy);">${escHtml(tmItem.team_name)}</strong>
                                <span style="color:var(--muted);font-size:11.5px;"> (${tmItem.member_count} member${tmItem.member_count === 1 ? '' : 's'})</span>
                              </div>
                              <span style="font-weight:700;color:#0F0147;">${formatMins(tmItem.total_minutes)} <span style="font-weight:400;color:var(--muted);font-size:11px;">(${pct}%)</span></span>
                            </div>
                            <div class="time-progress-bar-bg">
                              <div class="time-progress-bar-fill purple" style="width:${pct}%;"></div>
                            </div>
                          </div>
                        `;
                      }).join('')}
                    </div>
                  ` : `
                    <div style="font-size:12px;color:var(--muted);">No team time recorded yet.</div>
                  `}
                </div>
              </div>

              <!-- Detailed Work Sessions Log -->
              ${(t.time_entries && t.time_entries.length > 0) ? `
                <details style="background:#FFF;border:1px solid #E2E8F0;border-radius:10px;padding:10px 14px;">
                  <summary style="font-size:12.5px;font-weight:700;color:var(--navy);cursor:pointer;outline:none;">
                    View Work Sessions History (${t.time_entries.length} log${t.time_entries.length === 1 ? '' : 's'})
                  </summary>
                  <div class="time-session-timeline" style="margin-top:10px;">
                    ${t.time_entries.map(ent => `
                      <div class="time-session-row">
                        <div>
                          <strong style="color:var(--navy);">${escHtml(ent.employee_name)}</strong>
                          <span style="color:var(--muted);font-size:11px;"> · ${escHtml(ent.team_name)} · ${ent.work_date ? new Date(ent.work_date).toLocaleDateString() : ''}</span>
                          ${ent.notes ? `<div style="font-size:11.5px;color:#475569;margin-top:2px;"><em>"${escHtml(ent.notes)}"</em></div>` : ''}
                        </div>
                        <div style="text-align:right;">
                          <span style="font-weight:700;color:#15803D;">+${formatMins(ent.duration_minutes)}</span>
                          <div style="font-size:10.5px;color:var(--muted);">${ent.entry_type === 'TIMER' ? '⏱️ Timer' : '📝 Manual'}</div>
                        </div>
                      </div>
                    `).join('')}
                  </div>
                </details>
              ` : ''}
            </div>

            <!-- Subtasks Section -->
            <div style="border-top:1px solid var(--border);padding-top:14px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                <strong style="font-size:14px;color:var(--navy);">Subtasks (${(t.subtasks || []).length})</strong>
                <button class="btn btn-sm btn-secondary" onclick="tmAddSubtaskToParent('${t.id}', '${escHtml(t.title)}')">
                  + Add Subtask
                </button>
              </div>

              ${(t.subtasks && t.subtasks.length > 0) ? `
                <div style="display:flex;flex-direction:column;gap:8px;">
                  ${t.subtasks.map(s => `
                    <div style="border:1px solid #E2E8F0;border-radius:8px;padding:10px 12px;display:flex;justify-content:space-between;align-items:center;background:#FAFAFA;">
                      <div>
                        <span class="task-code">${escHtml(s.task_code)}</span>
                        <strong style="font-size:13px;color:var(--navy);margin-left:6px;">${escHtml(s.title)}</strong>
                        <div style="font-size:11.5px;color:var(--muted);">${escHtml(s.owner_name || 'Unassigned')} · ${formatMins(s.actual_minutes)} / ${formatMins(s.estimated_minutes)}</div>
                      </div>
                      <select onchange="tmChangeTaskStatus('${s.id}', this.value)" style="font-size:11px;border-radius:4px;padding:2px 4px;">
                        <option value="OPEN" ${s.status === 'OPEN' ? 'selected' : ''}>Open</option>
                        <option value="IN_PROGRESS" ${s.status === 'IN_PROGRESS' ? 'selected' : ''}>In Progress</option>
                        <option value="IN_REVIEW" ${s.status === 'IN_REVIEW' || s.status === 'REVIEW' ? 'selected' : ''}>In Review</option>
                        <option value="COMPLETED" ${s.status === 'COMPLETED' ? 'selected' : ''}>Completed</option>
                      </select>
                    </div>
                  `).join('')}
                </div>
              ` : `
                <div style="font-size:12.5px;color:var(--muted);padding:8px 0;">No subtasks created for this task yet.</div>
              `}
            </div>

            <!-- Due Date History & Comments Section -->
            <div style="border-top:1px solid var(--border);padding-top:14px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                <strong style="font-size:14px;color:var(--navy);display:flex;align-items:center;gap:6px;">
                  <span>💬</span> Due Date History &amp; Comments (${(t.comments || []).length})
                </strong>
                <button class="btn btn-sm btn-secondary" onclick="tmOpenAddCommentModal('${t.id}')" style="font-size:11.5px;padding:3px 8px;font-weight:600;">
                  + Add Comment
                </button>
              </div>

              ${(t.comments && t.comments.length > 0) ? `
                <div style="display:flex;flex-direction:column;gap:8px;max-height:220px;overflow-y:auto;padding-right:2px;">
                  ${t.comments.map(c => `
                    <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:8px 12px;font-size:12.5px;">
                      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px;">
                        <span style="font-weight:700;color:var(--navy);">${escHtml(c.employee_name || 'Staff')} ${c.team_name ? `<span style="font-weight:400;color:var(--muted);font-size:11px;">(${escHtml(c.team_name)})</span>` : ''}</span>
                        <span style="font-size:11px;color:var(--muted);">${new Date(c.created_at).toLocaleString()}</span>
                      </div>
                      ${c.comment_type === 'DUE_DATE_CHANGE' ? `
                        <div style="font-size:11.5px;color:#2563EB;margin-bottom:3px;font-weight:600;display:flex;align-items:center;gap:6px;">
                          <span>📅 Due Date Change:</span>
                          <span style="color:#64748B;">${c.old_value ? extractDateStr(c.old_value) : 'None'}</span>
                          <span>&rarr;</span>
                          <span style="color:#1D4ED8;font-weight:700;">${c.new_value ? extractDateStr(c.new_value) : 'Cleared'}</span>
                        </div>
                      ` : ''}
                      <div style="color:#334155;white-space:pre-wrap;background:#FFF;padding:6px 10px;border-radius:6px;border:1px solid #EEF2F6;margin-top:2px;">${escHtml(c.comment)}</div>
                    </div>
                  `).join('')}
                </div>
              ` : `
                <div style="font-size:12px;color:var(--muted);padding:4px 0;">No due date changes or comments recorded yet.</div>
              `}
            </div>
          </div>
        </div>
      </div>
      `;
    } catch (e) {
      alert(`Could not load task details: ${e.message}`);
    }
  };

  window.tmChangeTaskStatus = async function(taskId, newStatus) {
    if (newStatus === 'IN_REVIEW' || newStatus === 'REVIEW') {
      tmPromptSubmitForReview(taskId);
      return;
    }
    try {
      await apiRequest(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: { status: newStatus }
      });
      toast(`Status updated to ${newStatus}`);
      await tmLoadAll();
      if (tm.selectedTask && tm.selectedTask.id === taskId) {
        tmOpenTaskDetails(taskId);
      }
    } catch (e) {
      alert(`Status update error: ${e.message}`);
    }
  };

  window.tmPromptSubmitForReview = function(taskId, fallbackOldStatus = 'IN_PROGRESS') {
    const t = (tm.tasks || []).find(x => String(x.id) === String(taskId)) || tm.selectedTask || {};
    const taskTitle = t.title || 'Task #' + taskId;
    const taskCode = t.task_code || '';
    const defaultReviewerId = t.reviewer_employee_id || t.created_by_employee_id || t.creator_user_id || '';

    const existing = document.getElementById('tmReviewSubmitModal');
    if (existing) existing.remove();

    const members = tm.teamMembers || [];
    const memberOptions = members.map(m => {
      const isSel = String(m.employee_id) === String(defaultReviewerId) ? 'selected' : '';
      return `<option value="${m.employee_id}" ${isSel}>${escHtml(m.name || (m.first_name + ' ' + (m.last_name || '')))} (${escHtml(m.department || 'Staff')})</option>`;
    }).join('');

    const anchor = $tm('tmModalAnchor');
    const modalHtml = `
      <div class="dup-modal-overlay" id="tmReviewSubmitModal" style="z-index: 10005;">
        <div class="dup-modal-box" style="max-width: 520px; animation: modalFadeIn 0.2s ease;">
          <div class="dup-modal-head" style="background:#F5F3FF;border-bottom:1px solid #DDD6FE;">
            <div style="display:flex;align-items:center;gap:8px;">
              <span style="font-size:20px;">👁️</span>
              <strong style="font-size:16px;color:#5B21B6;">Submit Task for Review</strong>
            </div>
            <button class="btn" onclick="tmCancelSubmitForReview('${taskId}', '${fallbackOldStatus}')" style="font-size:20px;color:var(--muted);">&times;</button>
          </div>
          <div class="dup-modal-body" style="padding:18px;gap:14px;">
            <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:10px 12px;">
              <span style="font-size:11px;font-weight:700;color:var(--muted);">${escHtml(taskCode)}</span>
              <div style="font-weight:700;font-size:13.5px;color:var(--navy);margin-top:2px;">${escHtml(taskTitle)}</div>
            </div>

            <div>
              <label style="display:block;font-size:12px;font-weight:700;color:var(--navy);margin-bottom:5px;">
                Assign Reviewer <span style="color:#DC2626;">*</span>
              </label>
              <select id="tm_review_reviewer_select" style="width:100%;padding:8px 10px;font-size:13px;font-weight:600;border:1.5px solid #CBD5E1;border-radius:8px;background:#FFF;">
                <option value="">-- Select Reviewer --</option>
                ${memberOptions}
              </select>
              <div style="font-size:11.5px;color:var(--muted);margin-top:4px;">
                Task allocation and review responsibility will transfer to this reviewer.
              </div>
            </div>

            <div>
              <label style="display:block;font-size:12px;font-weight:700;color:var(--navy);margin-bottom:5px;">
                Notes for Reviewer (Optional)
              </label>
              <textarea id="tm_review_notes_input" rows="3" style="width:100%;padding:8px 10px;font-size:13px;border:1.5px solid #CBD5E1;border-radius:8px;resize:vertical;box-sizing:border-box;"
                placeholder="E.g. Completed initial implementation. Please verify results and confirm quality."></textarea>
            </div>

            <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px;">
              <button class="btn btn-secondary" onclick="tmCancelSubmitForReview('${taskId}', '${fallbackOldStatus}')">
                Cancel
              </button>
              <button class="btn btn-primary" style="background:#7C3AED;border-color:#7C3AED;font-weight:700;" onclick="tmConfirmSubmitForReview('${taskId}')">
                Submit for Review →
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
    anchor.innerHTML += modalHtml;
  };

  window.tmCancelSubmitForReview = function(taskId, fallbackOldStatus) {
    const modal = document.getElementById('tmReviewSubmitModal');
    if (modal) modal.remove();
    if (tm.selectedTask && tm.selectedTask.id === taskId) {
      tmOpenTaskDetails(taskId);
    }
  };

  window.tmConfirmSubmitForReview = async function(taskId) {
    const revSelect = document.getElementById('tm_review_reviewer_select');
    const notesInput = document.getElementById('tm_review_notes_input');
    const reviewerId = revSelect ? revSelect.value : '';
    const notes = notesInput ? notesInput.value.trim() : '';

    if (!reviewerId) {
      alert('Please select a reviewer.');
      if (revSelect) revSelect.focus();
      return;
    }

    try {
      await apiRequest(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: {
          status: 'IN_REVIEW',
          reviewer_employee_id: parseInt(reviewerId, 10),
          review_notes: notes
        }
      });
      const modal = document.getElementById('tmReviewSubmitModal');
      if (modal) modal.remove();
      toast('Task submitted for review');
      await tmLoadAll();
      if (tm.selectedTask && tm.selectedTask.id === taskId) {
        tmOpenTaskDetails(taskId);
      }
    } catch (e) {
      alert(`Could not submit for review: ${e.message}`);
    }
  };

  window.tmPromptRequestChanges = function(taskId) {
    const notes = prompt('Enter changes/feedback requested for the task assignee:');
    if (notes === null) return;
    if (!notes.trim()) {
      alert('Please provide feedback notes describing the changes required.');
      return;
    }
    tmConfirmRequestChanges(taskId, notes.trim());
  };

  window.tmConfirmRequestChanges = async function(taskId, notes) {
    try {
      await apiRequest(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: {
          status: 'IN_PROGRESS',
          review_notes: notes
        }
      });
      toast('Task returned to In Progress with changes requested');
      await tmLoadAll();
      if (tm.selectedTask && tm.selectedTask.id === taskId) {
        tmOpenTaskDetails(taskId);
      }
    } catch (e) {
      alert(`Could not request changes: ${e.message}`);
    }
  };

  window.tmApproveReview = async function(taskId) {
    if (!confirm('Approve and mark this task as Completed?')) return;
    try {
      await apiRequest(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: {
          status: 'COMPLETED',
          review_notes: 'Approved and completed'
        }
      });
      toast('Task approved and completed!');
      await tmLoadAll();
      if (tm.selectedTask && tm.selectedTask.id === taskId) {
        tmOpenTaskDetails(taskId);
      }
    } catch (e) {
      alert(`Could not approve task: ${e.message}`);
    }
  };

  window.tmUpdateTaskTitle = async function(taskId, newTitle) {
    const titleVal = (newTitle !== undefined && newTitle !== null ? newTitle : (document.getElementById('td_title_input')?.value || '')).trim();
    if (!titleVal) {
      alert('Task title cannot be empty.');
      return;
    }
    try {
      await apiRequest(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: { title: titleVal }
      });
      toast('Task title updated successfully');
      await tmLoadAll();
      if (tm.selectedTask && tm.selectedTask.id === taskId) {
        tmOpenTaskDetails(taskId);
      }
    } catch (e) {
      alert(`Could not update title: ${e.message}`);
    }
  };

  window.tmUpdateTaskPriority = async function(taskId, newPriority) {
    try {
      await apiRequest(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: { priority: newPriority }
      });
      toast(`Priority updated to ${newPriority}`);
      await tmLoadAll();
      if (tm.selectedTask && tm.selectedTask.id === taskId) {
        tmOpenTaskDetails(taskId);
      }
    } catch (e) {
      alert(`Could not update priority: ${e.message}`);
    }
  };

  window.tmPromptDueDateChange = function(taskId, oldDueDate, newDueDate, inputEl) {
    const oldStr = extractDateStr(oldDueDate);
    const newStr = extractDateStr(newDueDate);
    if (oldStr === newStr) return;

    // Remove any existing date change modal first
    const existingModal = document.getElementById('tmDueDateReasonModal');
    if (existingModal) existingModal.remove();

    const anchor = $tm('tmModalAnchor');
    const modalHtml = `
      <div class="dup-modal-overlay" id="tmDueDateReasonModal" style="z-index: 10005;">
        <div class="dup-modal-box" style="max-width: 520px; animation: modalFadeIn 0.2s ease;">
          <div class="dup-modal-head" style="background:#FFFBEB;border-bottom:1px solid #FDE68A;">
            <div style="display:flex;align-items:center;gap:8px;">
              <span style="font-size:20px;">📅</span>
              <strong style="font-size:16px;color:#92400E;">Reason for Due Date Change</strong>
            </div>
            <button class="btn" onclick="tmCancelDueDateChange('${taskId}', '${oldStr}')" style="font-size:20px;color:var(--muted);">&times;</button>
          </div>
          <div class="dup-modal-body" style="padding:18px;gap:14px;">
            <p style="font-size:13px;color:#475569;margin:0;">
              Please provide a comment explaining why the due date for this task is being changed. This will be recorded in the task history.
            </p>

            <div style="display:flex;align-items:center;justify-content:space-between;background:#F8FAFC;padding:10px 14px;border-radius:8px;border:1px solid #E2E8F0;font-size:13px;">
              <div>
                <span style="font-size:11px;text-transform:uppercase;color:var(--muted);font-weight:700;display:block;">Current Due Date</span>
                <strong style="color:var(--navy);font-size:13.5px;">${oldStr || 'None'}</strong>
              </div>
              <div style="font-size:18px;color:#2563EB;font-weight:800;">➔</div>
              <div style="text-align:right;">
                <span style="font-size:11px;text-transform:uppercase;color:#1D4ED8;font-weight:700;display:block;">New Due Date</span>
                <strong style="color:#1D4ED8;font-size:13.5px;">${newStr || 'Cleared'}</strong>
              </div>
            </div>

            <div>
              <label style="display:block;font-size:12.5px;font-weight:700;color:var(--navy);margin-bottom:6px;">
                Comment / Reason for Date Change <span style="color:#EF4444;">*</span>
              </label>
              <textarea id="tm_due_date_reason_text" rows="3"
                placeholder="Enter reason (required, e.g. Client requested extension, Waiting for feedback, Priority reshuffle)..."
                style="width:100%;box-sizing:border-box;border:1.5px solid #CBD5E1;border-radius:8px;padding:8px 10px;font-size:13px;font-family:inherit;resize:vertical;"
                onkeydown="if(event.key==='Enter' && (event.ctrlKey || event.metaKey)){ event.preventDefault(); tmSubmitDueDateChange('${taskId}', '${newStr}'); }"></textarea>
            </div>

            <!-- Quick Suggestions -->
            <div>
              <span style="font-size:11px;font-weight:600;color:var(--muted);display:block;margin-bottom:5px;">Quick Suggestions:</span>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn btn-sm" style="font-size:11px;background:#EFF6FF;color:#1E40AF;border:1px solid #BFDBFE;border-radius:14px;padding:2px 8px;font-weight:500;" onclick="document.getElementById('tm_due_date_reason_text').value='Client requested onboarding/project extension'">Client extension</button>
                <button type="button" class="btn btn-sm" style="font-size:11px;background:#EFF6FF;color:#1E40AF;border:1px solid #BFDBFE;border-radius:14px;padding:2px 8px;font-weight:500;" onclick="document.getElementById('tm_due_date_reason_text').value='Waiting for review & managerial approval'">Waiting for review/approval</button>
                <button type="button" class="btn btn-sm" style="font-size:11px;background:#EFF6FF;color:#1E40AF;border:1px solid #BFDBFE;border-radius:14px;padding:2px 8px;font-weight:500;" onclick="document.getElementById('tm_due_date_reason_text').value='Dependent on pending team deliverables'">Pending deliverables</button>
                <button type="button" class="btn btn-sm" style="font-size:11px;background:#EFF6FF;color:#1E40AF;border:1px solid #BFDBFE;border-radius:14px;padding:2px 8px;font-weight:500;" onclick="document.getElementById('tm_due_date_reason_text').value='Scope / requirement updated'">Scope updated</button>
              </div>
            </div>

            <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px;">
              <button class="btn btn-secondary" onclick="tmCancelDueDateChange('${taskId}', '${oldStr}')" style="padding:6px 14px;font-weight:600;">
                Cancel
              </button>
              <button class="btn btn-primary" onclick="tmSubmitDueDateChange('${taskId}', '${newStr}')" style="background:#2563EB;color:#FFF;padding:6px 16px;font-weight:700;">
                Save Date Change
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
    anchor.insertAdjacentHTML('beforeend', modalHtml);
    setTimeout(() => {
      const txt = document.getElementById('tm_due_date_reason_text');
      if (txt) txt.focus();
    }, 50);
  };

  window.tmCancelDueDateChange = function(taskId, oldDueDate) {
    const modal = document.getElementById('tmDueDateReasonModal');
    if (modal) modal.remove();

    // Revert input in details modal if open
    const input = document.getElementById(`td_due_date_input_${taskId}`);
    if (input) {
      input.value = oldDueDate || '';
    }
  };

  window.tmSubmitDueDateChange = async function(taskId, newDueDate) {
    const txt = document.getElementById('tm_due_date_reason_text');
    const reason = (txt ? txt.value : '').trim();
    if (!reason || reason.length < 3) {
      alert('Please enter a comment / reason for changing the due date (minimum 3 characters).');
      if (txt) txt.focus();
      return;
    }

    try {
      await apiRequest(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: {
          due_date: newDueDate || null,
          reason: reason,
          comment: reason
        }
      });

      const modal = document.getElementById('tmDueDateReasonModal');
      if (modal) modal.remove();

      toast(newDueDate ? `Due date updated to ${newDueDate}` : 'Due date cleared');
      await tmLoadAll();
      if (tm.selectedTask && tm.selectedTask.id === taskId) {
        tmOpenTaskDetails(taskId);
      }
    } catch (e) {
      alert(`Could not update due date: ${e.message}`);
    }
  };

  window.tmUpdateTaskDueDate = async function(taskId, newDueDate, reason) {
    try {
      await apiRequest(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: {
          due_date: newDueDate || null,
          reason: reason || 'Due date updated',
          comment: reason || 'Due date updated'
        }
      });
      toast(newDueDate ? `Due date updated to ${newDueDate}` : 'Due date cleared');
      await tmLoadAll();
      if (tm.selectedTask && tm.selectedTask.id === taskId) {
        tmOpenTaskDetails(taskId);
      }
    } catch (e) {
      alert(`Could not update due date: ${e.message}`);
    }
  };

  window.tmOpenAddCommentModal = function(taskId) {
    const existing = document.getElementById('tmAddCommentModal');
    if (existing) existing.remove();

    const anchor = $tm('tmModalAnchor');
    const modalHtml = `
      <div class="dup-modal-overlay" id="tmAddCommentModal" style="z-index: 10005;">
        <div class="dup-modal-box" style="max-width: 480px; animation: modalFadeIn 0.2s ease;">
          <div class="dup-modal-head">
            <strong style="font-size:15px;color:var(--navy);">Add Comment to Task</strong>
            <button class="btn" onclick="document.getElementById('tmAddCommentModal').remove()" style="font-size:20px;color:var(--muted);">&times;</button>
          </div>
          <div class="dup-modal-body" style="padding:16px;gap:12px;">
            <textarea id="tm_general_comment_text" rows="4" placeholder="Enter task comment, update, or progress note..." style="width:100%;box-sizing:border-box;border:1.5px solid #CBD5E1;border-radius:8px;padding:8px 10px;font-size:13px;resize:vertical;"></textarea>
            <div style="display:flex;justify-content:flex-end;gap:8px;">
              <button class="btn btn-secondary" onclick="document.getElementById('tmAddCommentModal').remove()">Cancel</button>
              <button class="btn btn-primary" onclick="tmSubmitGeneralComment('${taskId}')" style="background:#2563EB;color:#FFF;font-weight:700;">Post Comment</button>
            </div>
          </div>
        </div>
      </div>
    `;
    anchor.insertAdjacentHTML('beforeend', modalHtml);
    setTimeout(() => {
      const txt = document.getElementById('tm_general_comment_text');
      if (txt) txt.focus();
    }, 50);
  };

  window.tmSubmitGeneralComment = async function(taskId) {
    const txt = document.getElementById('tm_general_comment_text');
    const comment = (txt ? txt.value : '').trim();
    if (!comment) {
      alert('Comment cannot be empty.');
      return;
    }
    try {
      await apiRequest(`/api/tasks/${taskId}/comments`, {
        method: 'POST',
        body: { comment }
      });
      const modal = document.getElementById('tmAddCommentModal');
      if (modal) modal.remove();
      toast('Comment posted successfully');
      if (tm.selectedTask && tm.selectedTask.id === taskId) {
        tmOpenTaskDetails(taskId);
      }
    } catch (e) {
      alert(`Could not post comment: ${e.message}`);
    }
  };

  window.tmUpdateTaskEvent = async function(taskId, newEventId) {
    try {
      await apiRequest(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: { event_id: newEventId || null }
      });
      toast(newEventId ? 'Task linked to event' : 'Event link removed');
      await tmLoadAll();
      if (tm.selectedTask && tm.selectedTask.id === taskId) {
        tmOpenTaskDetails(taskId);
      }
    } catch (e) {
      alert(`Could not update linked event: ${e.message}`);
    }
  };

  // =========================================================================
  // Manual Time Log Modal
  // =========================================================================
  window.tmOpenManualLogModal = function(taskId) {
    const anchor = $tm('tmModalAnchor');
    anchor.innerHTML += `
    <div class="dup-modal-overlay" id="tmLogModal" style="z-index:1100;">
      <div class="dup-modal-box" style="max-width:440px;">
        <div class="dup-modal-head">
          <h3 style="font-size:15px;font-weight:700;color:var(--navy);margin:0;">Log Time Manually</h3>
          <button class="btn" onclick="tmCloseModal('tmLogModal')" style="font-size:20px;color:var(--muted);">&times;</button>
        </div>

        <div class="dup-modal-body" style="gap:12px;">
          <div>
            <label style="display:block;font-size:12px;font-weight:700;color:var(--navy);margin-bottom:4px;">Duration (Minutes) *</label>
            <input type="number" id="tlog_mins" min="1" step="5" value="30" class="dup-search-input" style="padding:8px 12px;font-size:14px;">
          </div>
          <div>
            <label style="display:block;font-size:12px;font-weight:700;color:var(--navy);margin-bottom:4px;">Work Date</label>
            <input type="date" id="tlog_date" value="${new Date().toISOString().split('T')[0]}" class="dup-search-input" style="padding:8px 12px;font-size:13px;">
          </div>
          <div>
            <label style="display:block;font-size:12px;font-weight:700;color:var(--navy);margin-bottom:4px;">Notes / Activity</label>
            <textarea id="tlog_notes" rows="2" style="width:100%;padding:8px 12px;border:1px solid var(--border);border-radius:8px;font-size:13px;" placeholder="What was completed during this time?"></textarea>
          </div>
        </div>

        <div class="dup-actions-bar">
          <button class="btn btn-secondary" onclick="tmCloseModal('tmLogModal')">Cancel</button>
          <button class="btn btn-primary" style="background:#10B981;color:#FFF;font-weight:700;" onclick="tmSubmitManualLog('${taskId}')">
            Submit Log
          </button>
        </div>
      </div>
    </div>
    `;
  };

  window.tmSubmitManualLog = async function(taskId) {
    const mins = parseInt($tm('tlog_mins').value, 10);
    const date = $tm('tlog_date').value;
    const notes = $tm('tlog_notes').value;

    if (!mins || mins < 1) {
      alert('Please enter valid minutes.');
      return;
    }

    try {
      await apiRequest(`/api/tasks/${taskId}/time-log`, {
        method: 'POST',
        body: { durationMinutes: mins, workDate: date, notes }
      });
      tmCloseModal('tmLogModal');
      toast(`Logged ${mins} minutes`);
      await tmLoadAll();
      if (tm.selectedTask && tm.selectedTask.id === taskId) {
        tmOpenTaskDetails(taskId);
      }
    } catch (e) {
      alert(`Error logging time: ${e.message}`);
    }
  };

  // =========================================================================
  // Timer Controls (Single Device Enforcement)
  // =========================================================================
  window.tmStartTimer = async function(taskId) {
    try {
      const res = await apiRequest(`/api/tasks/${taskId}/timer/start`, { method: 'POST' });
      toast('Timer started');
      await tmLoadAll();
      if (tm.selectedTask && tm.selectedTask.id === taskId) {
        tmOpenTaskDetails(taskId);
      }
    } catch (e) {
      alert(`Could not start timer: ${e.message}`);
    }
  };

  window.tmStopTimer = async function(taskId) {
    try {
      await apiRequest(`/api/tasks/${taskId}/timer/stop`, { method: 'POST', body: {} });
      toast('Timer stopped and time recorded');
      await tmLoadAll();
      if (tm.selectedTask && tm.selectedTask.id === taskId) {
        tmOpenTaskDetails(taskId);
      }
    } catch (e) {
      alert(`Could not stop timer: ${e.message}`);
    }
  };

  window.tmStopCurrentTimer = function() {
    if (tm.activeTimer && tm.activeTimer.task_id) {
      tmStopTimer(tm.activeTimer.task_id);
    }
  };

  window.tmStopAllTimers = async function() {
    const timers = tm.activeTimers || [];
    if (timers.length === 0) return;
    try {
      await Promise.all(timers.map(t => apiRequest(`/api/tasks/${t.task_id}/timer/stop`, { method: 'POST', body: {} })));
      toast(`Stopped all ${timers.length} active timers`);
      await tmLoadAll();
      if (tm.selectedTask) tmOpenTaskDetails(tm.selectedTask.id);
    } catch (e) {
      alert(`Could not stop timers: ${e.message}`);
    }
  };

  function updateTimerBanner() {
    const banner = $tm('tmActiveTimerBanner');
    if (!banner) return;
    const timers = tm.activeTimers || [];
    if (timers.length === 0) {
      banner.style.display = 'none';
      return;
    }

    banner.style.display = 'flex';
    banner.style.flexDirection = 'column';
    banner.style.gap = '8px';
    banner.style.padding = '10px 16px';
    banner.style.maxHeight = '240px';
    banner.style.overflowY = 'auto';

    const nowMs = Date.now();
    banner.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:${timers.length > 1 ? '1px solid #A7F3D0' : 'none'};padding-bottom:${timers.length > 1 ? '6px' : '0'};">
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="timer-pulse-dot"></span>
          <strong style="font-size:13px;color:#065F46;">
            Active Work Timer${timers.length > 1 ? `s (${timers.length})` : ''}:
          </strong>
        </div>
        ${timers.length > 1 ? `
          <button class="btn btn-sm" style="background:#EF4444;color:#FFF;border-radius:6px;padding:3px 10px;font-size:11.5px;font-weight:700;" onclick="tmStopAllTimers()">
            ⏹ Stop All (${timers.length})
          </button>
        ` : ''}
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;">
        ${timers.map(t => {
          const startMs = new Date(t.start_time).getTime();
          const elapsedSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
          return `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;background:rgba(255,255,255,0.7);padding:6px 12px;border-radius:8px;border:1px solid #86EFAC;">
            <div style="display:flex;align-items:center;gap:8px;flex:1;min-width:0;cursor:pointer;" onclick="tmOpenTaskDetails('${t.task_id}')">
              <span class="task-code" style="font-size:11.5px;font-weight:800;background:#ECFDF5;color:#065F46;border-color:#A7F3D0;">${escHtml(t.task_code || 'TASK')}</span>
              <span style="font-size:13px;font-weight:700;color:#065F46;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:320px;" title="${escHtml(t.task_title || '')}">
                ${escHtml(t.task_title || 'Task in Progress')}
              </span>
            </div>
            <div style="display:flex;align-items:center;gap:10px;">
              <span class="timer-clock" id="tmTimerClock_${t.task_id}" data-start-time="${t.start_time}" style="font-size:13.5px;font-weight:800;color:#065F46;">
                ${formatTimeHMS(elapsedSec)}
              </span>
              <button class="btn btn-sm" style="background:#EF4444;color:#FFF;border-radius:6px;padding:4px 10px;font-size:12px;font-weight:700;" onclick="tmStopTimer('${t.task_id}')">
                ⏹ Stop
              </button>
            </div>
          </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function startTimerTicker() {
    if (tm.timerTickInterval) clearInterval(tm.timerTickInterval);
    tm.timerTickInterval = setInterval(() => {
      const nowMs = Date.now();
      const clocks = document.querySelectorAll('[id^="tmTimerClock_"]');
      clocks.forEach(el => {
        const startStr = el.getAttribute('data-start-time');
        if (startStr) {
          const startMs = new Date(startStr).getTime();
          const sec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
          el.textContent = formatTimeHMS(sec);
        }
      });
    }, 1000);
  }

  // =========================================================================
  // Inter-Team Handoff & Return Workflows
  // =========================================================================
  window.tmOpenHandoffModal = function(taskId) {
    const anchor = $tm('tmModalAnchor');
    // Group team members by department/team
    const teams = {};
    (tm.teamMembers || []).forEach(m => {
      const tName = m.department || 'Other';
      if (!teams[tName]) teams[tName] = [];
      teams[tName].push(m);
    });

    anchor.innerHTML += `
    <div class="dup-modal-overlay" id="tmHandoffModal" style="z-index:1150;">
      <div class="dup-modal-box" style="max-width:480px;">
        <div class="dup-modal-head">
          <h3 style="font-size:16px;font-weight:700;color:var(--navy);margin:0;display:flex;align-items:center;gap:8px;">
            <span>🔀</span> Handoff Task to Team Member
          </h3>
          <button class="btn" onclick="tmCloseModal('tmHandoffModal')" style="font-size:20px;color:var(--muted);">&times;</button>
        </div>

        <div class="dup-modal-body" style="gap:14px;">
          <p style="font-size:12.5px;color:var(--muted);margin:0;">
            Reassign this task to another team member to work on their part. Any active timer for your work will stop and log. The recipient can start their timer and return the task to you once finished.
          </p>

          <div>
            <label style="display:block;font-size:12px;font-weight:700;color:var(--navy);margin-bottom:4px;">Filter by Team</label>
            <select id="th_team_filter" onchange="tmFilterHandoffMembers()" class="dup-search-input" style="padding:8px 12px;font-size:13.5px;">
              <option value="ALL">— All Teams —</option>
              ${Object.keys(teams).map(tName => `<option value="${escHtml(tName)}">${escHtml(tName)}</option>`).join('')}
            </select>
          </div>

          <div>
            <label style="display:block;font-size:12px;font-weight:700;color:var(--navy);margin-bottom:4px;">Select Team Member *</label>
            <select id="th_target_emp_id" required class="dup-search-input" style="padding:8px 12px;font-size:13.5px;">
              <option value="">— Choose Member —</option>
              ${(tm.teamMembers || []).map(m => `
                <option value="${m.employee_id}" data-team="${escHtml(m.department || '')}" data-team-id="${m.team_id || ''}">
                  ${escHtml(m.name)} (${escHtml(m.department || 'Staff')})
                </option>
              `).join('')}
            </select>
          </div>

          <div>
            <label style="display:block;font-size:12px;font-weight:700;color:var(--navy);margin-bottom:4px;">Dependency / Handoff Instructions</label>
            <textarea id="th_notes" rows="3" class="dup-search-input" style="padding:8px 12px;font-size:13px;resize:vertical;" placeholder="E.g. Please finish the design asset so I can finalize the copy..."></textarea>
          </div>
        </div>

        <div class="dup-actions-bar">
          <button class="btn btn-secondary" onclick="tmCloseModal('tmHandoffModal')">Cancel</button>
          <button class="btn btn-primary" style="background:#2563EB;color:#FFF;font-weight:700;" onclick="tmSubmitHandoff('${taskId}')">
            Confirm Handoff
          </button>
        </div>
      </div>
    </div>
    `;
  };

  window.tmFilterHandoffMembers = function() {
    const filterEl = $tm('th_team_filter');
    const empSelect = $tm('th_target_emp_id');
    if (!filterEl || !empSelect) return;
    const filterVal = filterEl.value;

    Array.from(empSelect.options).forEach(opt => {
      if (!opt.value) return;
      const optTeam = opt.getAttribute('data-team');
      if (filterVal === 'ALL' || optTeam === filterVal) {
        opt.style.display = '';
      } else {
        opt.style.display = 'none';
      }
    });
    empSelect.value = '';
  };

  window.tmSubmitHandoff = async function(taskId) {
    const empSelect = $tm('th_target_emp_id');
    const targetEmpId = parseInt(empSelect?.value, 10);
    if (!targetEmpId) {
      alert('Please choose a team member to hand off the task to.');
      return;
    }
    const selectedOpt = empSelect.options[empSelect.selectedIndex];
    const teamId = selectedOpt?.getAttribute('data-team-id') ? parseInt(selectedOpt.getAttribute('data-team-id'), 10) : null;
    const notes = ($tm('th_notes')?.value || '').trim();

    try {
      await apiRequest(`/api/tasks/${taskId}/handoff`, {
        method: 'POST',
        body: {
          target_employee_id: targetEmpId,
          team_id: teamId,
          notes
        }
      });
      tmCloseModal('tmHandoffModal');
      toast('Task handed off successfully!');
      await tmLoadAll();
      if (tm.selectedTask && tm.selectedTask.id === taskId) {
        tmOpenTaskDetails(taskId);
      }
    } catch (err) {
      alert(`Could not hand off task: ${err.message}`);
    }
  };

  window.tmOpenReturnHandoffModal = function(taskId, prevOwnerName) {
    const anchor = $tm('tmModalAnchor');
    anchor.innerHTML += `
    <div class="dup-modal-overlay" id="tmReturnModal" style="z-index:1150;">
      <div class="dup-modal-box" style="max-width:440px;">
        <div class="dup-modal-head">
          <h3 style="font-size:16px;font-weight:700;color:var(--navy);margin:0;display:flex;align-items:center;gap:8px;">
            <span>↩</span> Return Task to ${escHtml(prevOwnerName)}
          </h3>
          <button class="btn" onclick="tmCloseModal('tmReturnModal')" style="font-size:20px;color:var(--muted);">&times;</button>
        </div>

        <div class="dup-modal-body" style="gap:14px;">
          <p style="font-size:12.5px;color:var(--muted);margin:0;">
            Completed your part of this task? This will hand the task back to <strong>${escHtml(prevOwnerName)}</strong> so they can continue, finish, and submit it for completion. Any active timer for your work will stop and record.
          </p>

          <div>
            <label style="display:block;font-size:12px;font-weight:700;color:var(--navy);margin-bottom:4px;">Completion Notes / Feedback</label>
            <textarea id="tr_notes" rows="3" class="dup-search-input" style="padding:8px 12px;font-size:13px;resize:vertical;" placeholder="E.g. Completed design assets. Ready for final review."></textarea>
          </div>
        </div>

        <div class="dup-actions-bar">
          <button class="btn btn-secondary" onclick="tmCloseModal('tmReturnModal')">Cancel</button>
          <button class="btn btn-primary" style="background:#10B981;color:#FFF;font-weight:700;" onclick="tmSubmitReturnHandoff('${taskId}')">
            Confirm &amp; Return Task
          </button>
        </div>
      </div>
    </div>
    `;
  };

  window.tmSubmitReturnHandoff = async function(taskId) {
    const notes = ($tm('tr_notes')?.value || '').trim();
    try {
      await apiRequest(`/api/tasks/${taskId}/return-handoff`, {
        method: 'POST',
        body: { notes }
      });
      tmCloseModal('tmReturnModal');
      toast('Task returned to original assignee!');
      await tmLoadAll();
      if (tm.selectedTask && tm.selectedTask.id === taskId) {
        tmOpenTaskDetails(taskId);
      }
    } catch (err) {
      alert(`Could not return task: ${err.message}`);
    }
  };

  // =========================================================================
  // Modal Helpers
  // =========================================================================
  window.tmCloseModal = function(id) {
    const m = $tm(id);
    if (m) m.remove();
  };

})(window);

