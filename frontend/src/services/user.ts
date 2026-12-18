import axios from "../utils/axiosClient";
import { useAppStore } from "../store/appStore";

const API_BASE = "/api/v1/users";

export async function getCurrentUser(): Promise<any> {
  const res = await axios.get(`${API_BASE}/me`);
  return res.data;
}

export interface OwnDetails {
  full_name?: string | null;
  username?: string;
  email?: string | null;
}

// Saves the signed-in user's own name, username and email (how admins edit
// their own account too). Updates the stored user so the rest of the app
// sees the change straight away.
export async function updateOwnDetails(details: OwnDetails): Promise<User> {
  const res = await axios.put(`${API_BASE}/me`, details);
  useAppStore.getState().setUser(res.data);
  return res.data;
}

// Changes the signed-in user's own password. The backend signs out every
// other session and returns fresh tokens for this one, which are stored so
// this browser stays signed in.
export async function changeOwnPassword(currentPassword: string, newPassword: string): Promise<void> {
  const res = await axios.put(`${API_BASE}/me/password`, {
    current_password: currentPassword,
    new_password: newPassword,
  });
  useAppStore.getState().signIn({ access: res.data.access_token, refresh: res.data.refresh_token });
}

// Deletes the signed-in user's own account. The backend refuses (409, with
// detail.error "last_admin") if they're the only administrator left.
export async function deleteOwnAccount(): Promise<void> {
  await axios.delete(`${API_BASE}/me`);
}

// Disables the signed-in user's own account; only an admin can re-enable it.
// Same last-admin rule as deleteOwnAccount.
export async function disableOwnAccount(): Promise<void> {
  await axios.patch(`${API_BASE}/me/disable`);
}
