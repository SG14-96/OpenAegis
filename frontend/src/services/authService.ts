import { useAppStore } from "../store/appStore";
import { loginRequest, logoutRequest } from "./auth";
import { getCurrentUser } from "./user";

// Stores freshly issued tokens, then loads the full user record — the token
// response doesn't say whether the user is an admin, and routing needs that.
export async function completeSignIn(accessToken: string, refreshToken?: string): Promise<void> {
  const { signIn, setUser } = useAppStore.getState();
  signIn({ access: accessToken, refresh: refreshToken });
  setUser(await getCurrentUser());
}

export async function login(username: string, password: string): Promise<void> {
  const data = await loginRequest(username, password);
  await completeSignIn(data.access_token, data.refresh_token);
}

export async function logout(): Promise<void> {
  const { refreshToken, signOut } = useAppStore.getState();
  try {
    if (refreshToken) await logoutRequest(refreshToken);
  } catch {
    // always clear local state even if the network call fails
  }
  signOut();
}
