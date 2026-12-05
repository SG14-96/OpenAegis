import { Navigate } from "react-router-dom";
import { useAppStore } from "../store/appStore";
import type { JSX } from "react/jsx-dev-runtime";

type Props = {
  children: JSX.Element;
};

// For /setup. Open to anyone while no users exist (that's how the first
// admin gets created); after that, only admins may continue — the alarm
// steps of the wizard — and everyone else is sent on.
export default function SetupRoute({ children }: Props) {
  const needsAdmin = useAppStore((s) => s.setupStatus?.needs_admin);
  const isAuthenticated = useAppStore((s) => !!s.accessToken);
  const isSuperUser = useAppStore((s) => !!s.user?.isSuperUser);
  if (needsAdmin) {
    return children;
  }
  if (!isAuthenticated) {
    return <Navigate to="/signin" replace />;
  }
  if (!isSuperUser) {
    return <Navigate to="/home" replace />;
  }
  return children;
}
