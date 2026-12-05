import axios from "../utils/axiosClient";
import { useAppStore } from "../store/appStore";
import { completeSignIn } from "./authService";
import type { FirstAdminCreate, SetupStatus } from "../types/setup";

const API_BASE = "/api/v1/setup";

// Public: works signed out. Signed-in callers also get active_plugin and
// plugin_error (the axios client attaches the token when there is one).
export async function getSetupStatus(): Promise<SetupStatus> {
  const res = await axios.get(`${API_BASE}/status`);
  return res.data;
}

// Re-reads the setup status into the store, along with the active plugin
// it reports. Called on load, on sign-in/out, and whenever the backend
// broadcasts "plugin_status" over the alarm websocket.
export async function refreshSetupStatus(): Promise<SetupStatus> {
  const status = await getSetupStatus();
  const { setSetupStatus, setActivePlugin, accessToken } = useAppStore.getState();
  setSetupStatus(status);
  // active_plugin is only reported to signed-in users; don't let a
  // signed-out read clobber what an earlier signed-in read set.
  if (accessToken) {
    setActivePlugin(
      status.active_plugin
        ? { plugin: status.active_plugin, status: "loaded" }
        : { plugin: "None", status: "not_loaded" }
    );
  }
  return status;
}

// Creates the first administrator (needs the setup code from the server
// log) and signs them in.
export async function createFirstAdmin(body: FirstAdminCreate): Promise<void> {
  const res = await axios.post(`${API_BASE}/admin`, body);
  await completeSignIn(res.data.access_token, res.data.refresh_token);
  await refreshSetupStatus();
}
