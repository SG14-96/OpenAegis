import React, { useEffect, useState } from "react";
import { Button, Result, Spin } from "antd";
import { useAppStore } from "../store/appStore";
import { refreshSetupStatus } from "../services/setup";
import { getCurrentUser } from "../services/user";

// Holds the router back until the first GET /api/v1/setup/status answers,
// so every route guard can decide from a known first-run state instead of
// flashing the sign-in page on a brand-new install.
//
// Re-reads the status whenever the access token changes: signed-in reads
// include active_plugin/plugin_error, and signing out should drop them.
export const SetupGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const setupStatus = useAppStore((s) => s.setupStatus);
  const accessToken = useAppStore((s) => s.accessToken);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    refreshSetupStatus()
      .then((status) => {
        if (cancelled) return;
        setError(null);
        const { signOut, user, setUser } = useAppStore.getState();
        if (status.needs_admin && accessToken) {
          // A token from before the database was reset — its user is gone.
          signOut();
        } else if (accessToken && !user?.user_uuid) {
          // Sessions from before sign-in stored the full user record.
          getCurrentUser()
            .then(setUser)
            .catch((err) => console.error("Failed to load current user", err));
        }
      })
      .catch(() => {
        if (!cancelled) setError("Can't reach the OpenAegis server.");
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, attempt]);

  // Only block on the first load; a later failed refresh keeps the app up.
  if (setupStatus === null) {
    return (
      <div className="signin-screen-container">
        {error ? (
          <Result
            status="warning"
            title={error}
            subTitle="Check that the backend is running, then try again."
            extra={
              <Button type="primary" onClick={() => setAttempt((n) => n + 1)}>
                Retry
              </Button>
            }
          />
        ) : (
          <Spin size="large" />
        )}
      </div>
    );
  }

  return <>{children}</>;
};

export default SetupGate;
