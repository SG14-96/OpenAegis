import { Navigate } from "react-router-dom";
import { useAppStore } from "../store/appStore";

// Sends "/" and any unknown path to wherever the app currently starts:
// the setup wizard on a brand-new install, otherwise home or sign-in.
export function StartRedirect() {
  const isAuthenticated = useAppStore((s) => !!s.accessToken);
  const needsAdmin = useAppStore((s) => s.setupStatus?.needs_admin);
  if (needsAdmin) return <Navigate to="/setup" replace />;
  return <Navigate to={isAuthenticated ? "/home" : "/signin"} replace />;
}
