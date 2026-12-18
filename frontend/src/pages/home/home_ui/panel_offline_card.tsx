import React, { useState } from "react";
import { Alert, Button, Space } from "antd";
import { useNavigate } from "react-router-dom";
import { useAppStore } from "../../../store/appStore";
import { reloadAlarmPlugin } from "../../../services/alarm";
import { refreshSetupStatus } from "../../../services/setup";
import { getApiErrorMessage } from "../../../utils/apiErrors";

// Shown on Home when an alarm is configured but its plugin isn't running —
// most often because the panel's USB/serial connection was missing when the
// server started. Explains why (when the backend knows) and offers a retry.
export const PanelOfflineCard: React.FC = () => {
  const navigate = useNavigate();
  const pluginError = useAppStore((s) => s.setupStatus?.plugin_error);
  const isAdmin = useAppStore((s) => !!s.user?.isSuperUser);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  const handleRetry = async () => {
    setRetrying(true);
    setRetryError(null);
    try {
      await reloadAlarmPlugin();
    } catch (err) {
      setRetryError(
        getApiErrorMessage(err, "The panel still can't be reached.")
      );
    } finally {
      // The backend also broadcasts the change over the websocket; refresh
      // here too in case this page's socket isn't connected.
      await refreshSetupStatus().catch(() => undefined);
      setRetrying(false);
    }
  };

  // A fresh retry error is more useful than the one from startup.
  const reason = retryError ?? pluginError;

  return (
    <Alert
      type="error"
      showIcon
      title="Can't reach your alarm panel"
      description={
        <>
          {reason && (
            <div
              style={{ marginBottom: 8, fontFamily: "monospace", fontSize: 12 }}
            >
              {reason}
            </div>
          )}
          Arming and panic controls are disabled until the panel reconnects.{" "}
          {isAdmin
            ? "Check its connection, then retry."
            : "Let an administrator know."}
        </>
      }
      action={
        // Reloading the plugin is admin-only on the backend.
        isAdmin && (
          <Space orientation="vertical">
            <Button
              size="small"
              type="primary"
              loading={retrying}
              onClick={handleRetry}
            >
              Retry
            </Button>
            <Button size="small" onClick={() => navigate("/settings")}>
              Plugin settings
            </Button>
          </Space>
        )
      }
    />
  );
};
