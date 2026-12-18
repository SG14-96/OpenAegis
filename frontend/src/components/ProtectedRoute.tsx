import { Navigate } from "react-router-dom";
import { useAppStore } from "../store/appStore";
import type { JSX } from "react/jsx-dev-runtime";

type Props = {
  children: JSX.Element;
};

// For signed-in pages. A brand-new install (no users) goes to the setup
// wizard instead of the sign-in page — there's no one to sign in as.
export default function ProtectedRoute({ children }: Props) {
  const isAuthenticated = useAppStore((s) => !!s.accessToken);
  const needsAdmin = useAppStore((s) => s.setupStatus?.needs_admin);
  if (needsAdmin) {
    return <Navigate to="/setup" replace />;
  }
  if (!isAuthenticated) {
    return <Navigate to="/signin" replace />;
  }
  return children;
}
