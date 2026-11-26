'use strict';

const SCHEMA_STATEMENTS = Object.freeze([
  `CREATE TABLE IF NOT EXISTS links (
  id CHAR(36) NOT NULL,
  title VARCHAR(120) NOT NULL,
  url TEXT NULL,
  category ENUM('Policies','Sales Team','Operations Team','HR Team','Digital Team') NOT NULL,
  source ENUM('link','file') NOT NULL,
  file_name VARCHAR(180) NULL,
  file_type VARCHAR(180) NULL,
  file_size BIGINT UNSIGNED NULL,
  file_storage_key VARCHAR(255) NULL,
  description VARCHAR(300) NOT NULL DEFAULT '',
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  open_type ENUM('same','new') NOT NULL DEFAULT 'new',
  pinned TINYINT(1) NOT NULL DEFAULT 0,
  created_by BIGINT UNSIGNED NULL,
  created_at VARCHAR(35) NOT NULL,
  updated_at VARCHAR(35) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_connect_links_category (category),
  KEY idx_connect_links_pinned (category,pinned)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS events (
  id CHAR(36) NOT NULL,
  title VARCHAR(120) NOT NULL,
  date DATE NOT NULL,
  time VARCHAR(80) NOT NULL DEFAULT '',
  type ENUM('Online','Offline','Meeting') NOT NULL DEFAULT 'Meeting',
  location VARCHAR(240) NOT NULL DEFAULT '',
  notes VARCHAR(300) NOT NULL DEFAULT '',
  created_by BIGINT UNSIGNED NULL,
  created_at VARCHAR(35) NOT NULL,
  updated_at VARCHAR(35) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_connect_events_date (date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS announcements (
  id CHAR(36) NOT NULL,
  title VARCHAR(140) NOT NULL,
  date DATE NOT NULL,
  time VARCHAR(10) NOT NULL DEFAULT '',
  body VARCHAR(600) NOT NULL DEFAULT '',
  kind ENUM('none','link','file') NOT NULL DEFAULT 'none',
  link TEXT NULL,
  file_name VARCHAR(180) NULL,
  file_type VARCHAR(180) NULL,
  file_size BIGINT UNSIGNED NULL,
  file_storage_key VARCHAR(255) NULL,
  author VARCHAR(120) NOT NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at VARCHAR(35) NOT NULL,
  updated_at VARCHAR(35) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_connect_announcements_date (date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS annonymous_message (
  id CHAR(36) NOT NULL,
  to_user_id BIGINT UNSIGNED NOT NULL,
  strengths TEXT NOT NULL,
  improvements TEXT NOT NULL,
  suggestions TEXT NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at VARCHAR(35) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_connect_anon_to_user (to_user_id),
  KEY idx_connect_anon_unread (to_user_id, is_read)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS eoq_windows (
  id CHAR(36) NOT NULL,
  year INT NOT NULL,
  quarter ENUM('Q1','Q2','Q3','Q4') NOT NULL,
  status ENUM('upcoming','open','closed') NOT NULL DEFAULT 'upcoming',
  start_time VARCHAR(35) NOT NULL DEFAULT '',
  end_time VARCHAR(35) NOT NULL DEFAULT '',
  created_at VARCHAR(35) NOT NULL,
  updated_at VARCHAR(35) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY idx_eoq_year_quarter (year, quarter)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS eoq_nominations (
  id CHAR(36) NOT NULL,
  app_code VARCHAR(50) NOT NULL DEFAULT '',
  year INT NOT NULL,
  quarter ENUM('Q1','Q2','Q3','Q4') NOT NULL,
  role ENUM('Employee','Manager') NOT NULL DEFAULT 'Employee',
  nominated_employee_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
  nominated_employee_name VARCHAR(180) NOT NULL DEFAULT '',
  submitted_by_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
  submitted_by_name VARCHAR(180) NOT NULL DEFAULT '',
  file_name VARCHAR(180) NULL,
  file_type VARCHAR(180) NULL,
  file_size BIGINT UNSIGNED NULL,
  file_storage_key VARCHAR(255) NULL,
  before_after_json LONGTEXT NULL,
  achievement_details TEXT NULL,
  benefits_json LONGTEXT NULL,
  skills_values_json LONGTEXT NULL,
  evidence_json LONGTEXT NULL,
  status ENUM('Draft','Submitted','Under Review','Reopened for Editing','Resubmitted','Approved','Not Approved') NOT NULL DEFAULT 'Draft',
  submitted_at VARCHAR(35) NOT NULL DEFAULT '',
  reopen_reason TEXT NULL,
  manager_comments TEXT NULL,
  reviewed_by_id BIGINT UNSIGNED NULL,
  reviewed_by_name VARCHAR(180) NULL,
  reviewed_at VARCHAR(35) NOT NULL DEFAULT '',
  created_at VARCHAR(35) NOT NULL,
  updated_at VARCHAR(35) NOT NULL DEFAULT '',
  PRIMARY KEY (id),
  KEY idx_eoq_year_quarter_user (year, quarter, submitted_by_id),
  KEY idx_eoq_year_quarter_nominee (year, quarter, nominated_employee_id),
  KEY idx_eoq_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  /* ============ MONTHLY 1:1 MEETING REPORT — TABLE 1 ============ */
  `CREATE TABLE IF NOT EXISTS monthly_1on1_reports (
  id CHAR(36) NOT NULL,
  record_type ENUM('report','window') NOT NULL DEFAULT 'report',
  employee_id BIGINT UNSIGNED NOT NULL,
  employee_name VARCHAR(180) NOT NULL DEFAULT '',
  reviewer_id BIGINT UNSIGNED NULL,
  reviewer_name VARCHAR(180) NOT NULL DEFAULT '',
  director_name VARCHAR(180) NOT NULL DEFAULT 'Managing Director',
  department VARCHAR(120) NOT NULL DEFAULT '',
  employee_role VARCHAR(120) NOT NULL DEFAULT '',
  reporting_month DATE NOT NULL,
  meeting_date DATE NULL,
  work_location VARCHAR(180) NOT NULL DEFAULT '',
  current_projects TEXT NULL,
  overall_status ENUM('On Track','Needs Attention','Delayed','At Risk') NULL,
  capacity_for_additional_responsibilities ENUM('Yes','No','Partially') NULL,
  additional_responsibility_details TEXT NULL,
  status ENUM('Draft','Submitted','Under Review','Revision Requested','Completed','Approved','Rejected','Open','Closed','Upcoming') NOT NULL DEFAULT 'Draft',
  submitted_at VARCHAR(35) NOT NULL DEFAULT '',
  revision_reason TEXT NULL,
  manager_notes_json LONGTEXT NULL,
  employee_acknowledged_at VARCHAR(35) NOT NULL DEFAULT '',
  reviewer_acknowledged_at VARCHAR(35) NOT NULL DEFAULT '',
  completed_at VARCHAR(35) NOT NULL DEFAULT '',
  window_start VARCHAR(35) NULL,
  window_end VARCHAR(35) NULL,
  closed_at VARCHAR(35) NULL,
  closed_by_id BIGINT UNSIGNED NULL,
  closed_by_name VARCHAR(180) NULL,
  reopened_at VARCHAR(35) NULL,
  reopened_by_id BIGINT UNSIGNED NULL,
  reopened_by_name VARCHAR(180) NULL,
  window_reopen_reason TEXT NULL,
  director_feedback_json LONGTEXT NULL,
  director_feedback_at VARCHAR(35) NULL,
  director_feedback_by_id BIGINT UNSIGNED NULL,
  director_feedback_by_name VARCHAR(180) NULL,
  approved_at VARCHAR(35) NOT NULL DEFAULT '',
  approved_by_id BIGINT UNSIGNED NULL,
  approved_by_name VARCHAR(180) NULL,
  rejected_at VARCHAR(35) NOT NULL DEFAULT '',
  rejected_by_id BIGINT UNSIGNED NULL,
  rejected_by_name VARCHAR(180) NULL,
  rejection_reason TEXT NULL,
  decision_notes TEXT NULL,
  created_at VARCHAR(35) NOT NULL,
  updated_at VARCHAR(35) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY idx_1on1_employee_month (employee_id, reporting_month),
  KEY idx_1on1_reviewer (reviewer_id, reporting_month),
  KEY idx_1on1_status (status),
  KEY idx_1on1_record_type (record_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  /* ============ MONTHLY 1:1 MEETING REPORT — TABLE 2 ============ */
  `CREATE TABLE IF NOT EXISTS monthly_1on1_items (
  id CHAR(36) NOT NULL,
  report_id CHAR(36) NOT NULL,
  section_key VARCHAR(100) NOT NULL,
  item_order INT UNSIGNED NOT NULL DEFAULT 0,
  item_json LONGTEXT NOT NULL,
  created_at VARCHAR(35) NOT NULL,
  updated_at VARCHAR(35) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY idx_1on1_item_order (report_id, section_key, item_order),
  KEY idx_1on1_report_section (report_id, section_key),
  CONSTRAINT fk_connect_1on1_report FOREIGN KEY (report_id)
    REFERENCES monthly_1on1_reports(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  /* ============ EMPLOYEE MESSAGES & DIRECTORY ============ */
  `CREATE TABLE IF NOT EXISTS connect_employee_messages (
  id CHAR(36) NOT NULL,
  from_user_id BIGINT UNSIGNED NOT NULL,
  from_employee_id BIGINT UNSIGNED NULL,
  to_employee_id BIGINT UNSIGNED NOT NULL,
  message_type ENUM('message','link') NOT NULL DEFAULT 'message',
  content TEXT NOT NULL,
  link_url TEXT NULL,
  link_title VARCHAR(255) NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at VARCHAR(35) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_emp_msg_to (to_employee_id, is_read),
  KEY idx_emp_msg_thread (from_user_id, to_employee_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  /* ============ REAL-TIME CHAT & MESSENGER ============ */
  `CREATE TABLE IF NOT EXISTS connect_chat_conversations (
    id VARCHAR(36) NOT NULL PRIMARY KEY,
    type ENUM('DIRECT', 'GROUP') NOT NULL DEFAULT 'DIRECT',
    title VARCHAR(255) NULL,
    avatar VARCHAR(255) NULL,
    created_by BIGINT UNSIGNED NULL,
    created_at VARCHAR(35) NOT NULL,
    updated_at VARCHAR(35) NOT NULL,
    last_message_text TEXT NULL,
    last_message_at VARCHAR(35) NULL,
    KEY idx_conv_updated (updated_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS connect_chat_members (
    conversation_id VARCHAR(36) NOT NULL,
    employee_id BIGINT UNSIGNED NOT NULL,
    joined_at VARCHAR(35) NOT NULL,
    last_read_message_id VARCHAR(36) NULL,
    last_read_at VARCHAR(35) NULL,
    PRIMARY KEY (conversation_id, employee_id),
    KEY idx_chat_members_emp (employee_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS connect_chat_messages (
    id VARCHAR(36) NOT NULL PRIMARY KEY,
    conversation_id VARCHAR(36) NOT NULL,
    sender_employee_id BIGINT UNSIGNED NOT NULL,
    sender_user_id BIGINT UNSIGNED NULL,
    message_type ENUM('TEXT', 'IMAGE', 'FILE', 'CALL_LOG') NOT NULL DEFAULT 'TEXT',
    content TEXT NOT NULL,
    file_url VARCHAR(500) NULL,
    file_name VARCHAR(255) NULL,
    file_size BIGINT UNSIGNED NULL,
    file_type VARCHAR(100) NULL,
    created_at VARCHAR(35) NOT NULL,
    KEY idx_chat_msg_conv (conversation_id, created_at),
    KEY idx_chat_msg_sender (sender_employee_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS connect_employee_presence (
    employee_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
    status ENUM('ONLINE', 'AWAY', 'OFFLINE') NOT NULL DEFAULT 'OFFLINE',
    custom_status VARCHAR(255) NULL,
    last_heartbeat BIGINT UNSIGNED NOT NULL DEFAULT 0,
    updated_at VARCHAR(35) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS connect_chat_calls (
    id VARCHAR(36) NOT NULL PRIMARY KEY,
    caller_employee_id BIGINT UNSIGNED NOT NULL,
    receiver_employee_id BIGINT UNSIGNED NOT NULL,
    conversation_id VARCHAR(36) NULL,
    call_type ENUM('AUDIO', 'VIDEO') NOT NULL DEFAULT 'AUDIO',
    status ENUM('RINGING', 'ACCEPTED', 'DECLINED', 'ENDED', 'MISSED', 'BUSY') NOT NULL DEFAULT 'RINGING',
    sdp_offer LONGTEXT NULL,
    sdp_answer LONGTEXT NULL,
    caller_ice LONGTEXT NULL,
    callee_ice LONGTEXT NULL,
    started_at VARCHAR(35) NOT NULL,
    connected_at VARCHAR(35) NULL,
    ended_at VARCHAR(35) NULL,
    KEY idx_call_active (receiver_employee_id, status),
    KEY idx_call_caller (caller_employee_id, status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS connect_role_menu_permissions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    role_name VARCHAR(100) NOT NULL,
    menu_key VARCHAR(100) NOT NULL,
    is_visible TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_role_menu (role_name, menu_key),
    KEY idx_role_name (role_name)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
]);

async function initializeSchema(db) {
  for (const statement of SCHEMA_STATEMENTS) await db.exec(statement);

  const eoqNomCols = [
    { col: 'app_code', type: "VARCHAR(50) NOT NULL DEFAULT ''" },
    { col: 'role', type: "ENUM('Employee','Manager') NOT NULL DEFAULT 'Employee'" },
    { col: 'nominated_employee_id', type: 'BIGINT UNSIGNED NOT NULL DEFAULT 0' },
    { col: 'nominated_employee_name', type: "VARCHAR(180) NOT NULL DEFAULT ''" },
    { col: 'submitted_by_id', type: 'BIGINT UNSIGNED NOT NULL DEFAULT 0' },
    { col: 'submitted_by_name', type: "VARCHAR(180) NOT NULL DEFAULT ''" },
    { col: 'file_name', type: 'VARCHAR(180) NULL' },
    { col: 'file_type', type: 'VARCHAR(180) NULL' },
    { col: 'file_size', type: 'BIGINT UNSIGNED NULL' },
    { col: 'file_storage_key', type: 'VARCHAR(255) NULL' },
    { col: 'before_after_json', type: 'LONGTEXT NULL' },
    { col: 'achievement_details', type: 'TEXT NULL' },
    { col: 'benefits_json', type: 'LONGTEXT NULL' },
    { col: 'skills_values_json', type: 'LONGTEXT NULL' },
    { col: 'evidence_json', type: 'LONGTEXT NULL' },
    { col: 'status', type: "ENUM('Draft','Submitted','Under Review','Reopened for Editing','Resubmitted','Approved','Not Approved') NOT NULL DEFAULT 'Draft'" },
    { col: 'submitted_at', type: "VARCHAR(35) NOT NULL DEFAULT ''" },
    { col: 'reopen_reason', type: 'TEXT NULL' },
    { col: 'manager_comments', type: 'TEXT NULL' },
    { col: 'reviewed_by_id', type: 'BIGINT UNSIGNED NULL' },
    { col: 'reviewed_by_name', type: 'VARCHAR(180) NULL' },
    { col: 'reviewed_at', type: "VARCHAR(35) NOT NULL DEFAULT ''" },
    { col: 'updated_at', type: "VARCHAR(35) NOT NULL DEFAULT ''" }
  ];

  for (const c of eoqNomCols) {
    try {
      await db.exec(`ALTER TABLE eoq_nominations ADD COLUMN ${c.col} ${c.type}`);
    } catch (e) {}
  }

  const eoqWinCols = [
    { col: 'status', type: "ENUM('upcoming','open','closed') NOT NULL DEFAULT 'upcoming'" },
    { col: 'start_time', type: "VARCHAR(35) NOT NULL DEFAULT ''" },
    { col: 'end_time', type: "VARCHAR(35) NOT NULL DEFAULT ''" }
  ];

  for (const c of eoqWinCols) {
    try {
      await db.exec(`ALTER TABLE eoq_windows ADD COLUMN ${c.col} ${c.type}`);
    } catch (e) {}
  }

  const m1on1Cols = [
    { col: 'record_type', type: "ENUM('report','window') NOT NULL DEFAULT 'report'" },
    { col: 'window_start', type: "VARCHAR(35) NULL" },
    { col: 'window_end', type: "VARCHAR(35) NULL" },
    { col: 'closed_at', type: "VARCHAR(35) NULL" },
    { col: 'closed_by_id', type: "BIGINT UNSIGNED NULL" },
    { col: 'closed_by_name', type: "VARCHAR(180) NULL" },
    { col: 'reopened_at', type: "VARCHAR(35) NULL" },
    { col: 'reopened_by_id', type: "BIGINT UNSIGNED NULL" },
    { col: 'reopened_by_name', type: "VARCHAR(180) NULL" },
    { col: 'window_reopen_reason', type: "TEXT NULL" },
    { col: 'director_feedback_json', type: "LONGTEXT NULL" },
    { col: 'director_feedback_at', type: "VARCHAR(35) NULL" },
    { col: 'director_feedback_by_id', type: "BIGINT UNSIGNED NULL" },
    { col: 'director_feedback_by_name', type: "VARCHAR(180) NULL" },
    { col: 'director_name', type: "VARCHAR(180) NOT NULL DEFAULT 'Managing Director'" },
    { col: 'approved_at', type: "VARCHAR(35) NOT NULL DEFAULT ''" },
    { col: 'approved_by_id', type: "BIGINT UNSIGNED NULL" },
    { col: 'approved_by_name', type: "VARCHAR(180) NULL" },
    { col: 'rejected_at', type: "VARCHAR(35) NOT NULL DEFAULT ''" },
    { col: 'rejected_by_id', type: "BIGINT UNSIGNED NULL" },
    { col: 'rejected_by_name', type: "VARCHAR(180) NULL" },
    { col: 'rejection_reason', type: "TEXT NULL" },
    { col: 'decision_notes', type: "TEXT NULL" }
  ];

  for (const c of m1on1Cols) {
    try {
      await db.exec(`ALTER TABLE monthly_1on1_reports ADD COLUMN ${c.col} ${c.type}`);
    } catch (e) {}
  }

  try {
    await db.exec(`ALTER TABLE monthly_1on1_reports MODIFY COLUMN status ENUM('Draft','Submitted','Under Review','Revision Requested','Completed','Approved','Rejected','Open','Closed','Upcoming') NOT NULL DEFAULT 'Draft'`);
  } catch (e) {}
}

module.exports = { SCHEMA_STATEMENTS, initializeSchema };
