import axios from "../utils/axiosClient";

const API_BASE = "/api/v1/admin/users";

export async function listUsers(): Promise<User[]> {
  const res = await axios.get(`${API_BASE}/`);
  return res.data;
}

export async function updateUser(
  userUuid: string,
  update: {
    username?: string;
    email?: string;
    full_name?: string;
    disabled?: boolean;
  }
): Promise<User> {
  const res = await axios.put(`${API_BASE}/${userUuid}`, update);
  return res.data;
}

export async function disableUser(userUuid: string): Promise<User> {
  const res = await axios.patch(`${API_BASE}/${userUuid}/disable`);
  return res.data;
}

// There's no dedicated "enable" endpoint on the backend — re-enabling
// goes through the generic update endpoint with disabled: false.
export async function enableUser(userUuid: string): Promise<User> {
  return updateUser(userUuid, { disabled: false });
}

export async function deleteUser(userUuid: string): Promise<void> {
  await axios.delete(`${API_BASE}/${userUuid}`);
}

export interface NewUser {
  username: string;
  password: string;
  full_name?: string;
  email?: string;
  // Make the new account an administrator too.
  isSuperUser?: boolean;
}

// Admin-only: the backend rejects this with 403 for anyone else.
export async function createUser(newUser: NewUser): Promise<User> {
  const res = await axios.post(`${API_BASE}/`, newUser);
  return res.data;
}

// Admin-only: set a (non-admin) user's password, e.g. when they've forgotten
// it. The backend signs them out of every session.
export async function resetUserPassword(userUuid: string, newPassword: string): Promise<void> {
  await axios.put(`${API_BASE}/${userUuid}/password`, { new_password: newPassword });
}

// Admin-only: make a regular user an administrator. After this, other
// admins can no longer edit or remove them.
export async function promoteToAdmin(userUuid: string): Promise<User> {
  const res = await axios.post(`${API_BASE}/${userUuid}/promote`);
  return res.data;
}
