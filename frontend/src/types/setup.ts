// Mirrors backend/schema/setup.py — GET /api/v1/setup/status.
export interface SetupStatus {
  // No users exist yet; the setup wizard must create the first admin.
  needs_admin: boolean;
  // An alarm configuration has been saved.
  has_alarm: boolean;
  // The saved alarm's plugin is loaded and running right now.
  plugin_loaded: boolean;
  // Only sent to signed-in users.
  active_plugin?: string;
  plugin_error?: string;
}

// POST /api/v1/setup/admin body.
export interface FirstAdminCreate {
  setup_code: string;
  username: string;
  password: string;
  email?: string;
  full_name?: string;
}
