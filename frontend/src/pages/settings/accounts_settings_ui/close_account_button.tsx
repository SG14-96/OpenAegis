import React, { useState } from "react";
import { Alert, Button, Modal, Typography } from "antd";
import { ExclamationCircleFilled } from "@ant-design/icons";
import { deleteOwnAccount, disableOwnAccount } from "../../../services/user";
import { logout } from "../../../services/authService";
import { getApiErrorMessage, getApiErrorStatus } from "../../../utils/apiErrors";

const { Paragraph } = Typography;

type CloseAction = "delete" | "disable";

// Wording and API call for each way of closing your own account.
const ACTIONS: Record<
  CloseAction,
  { button: string; title: string; explanation: string; run: () => Promise<void> }
> = {
  delete: {
    button: "Delete Account",
    title: "Delete your account?",
    explanation: "This permanently deletes your account and signs you out everywhere. It can't be undone.",
    run: deleteOwnAccount,
  },
  disable: {
    button: "Disable Account",
    title: "Disable your account?",
    explanation:
      "You'll be signed out everywhere and won't be able to sign back in until an administrator re-enables your account.",
    run: disableOwnAccount,
  },
};

// The backend's reason when the only remaining admin tries to close their
// account, or null if the error was something else.
function lastAdminReason(err: unknown): string | null {
  const detail = (err as { response?: { data?: { detail?: { error?: string; reason?: string } } } })?.response
    ?.data?.detail;
  return getApiErrorStatus(err) === 409 && detail?.error === "last_admin" ? detail.reason ?? null : null;
}

// Settings › My Account: "Delete Account" / "Disable Account".
//
//   1. A confirmation dialog.
//   2. If the backend refuses because this is the only administrator, a
//      second dialog explains that someone else has to be made an admin
//      first (otherwise nobody could manage the app afterwards).
//   3. On success, sign out — the backend has already ended every session.
export const CloseAccountButton: React.FC<{ action: CloseAction }> = ({ action }) => {
  const copy = ACTIONS[action];
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockedReason, setBlockedReason] = useState<string | null>(null);

  const closeConfirm = () => {
    setConfirmOpen(false);
    setError(null);
  };

  const handleConfirm = async () => {
    setWorking(true);
    setError(null);
    try {
      await copy.run();
      // Clears local state; the route guards then show the sign-in page.
      await logout();
    } catch (err) {
      const reason = lastAdminReason(err);
      if (reason) {
        // Swap the confirmation for the explanation.
        closeConfirm();
        setBlockedReason(reason);
      } else {
        setError(getApiErrorMessage(err, `Couldn't ${action} your account.`));
      }
    } finally {
      setWorking(false);
    }
  };

  return (
    <>
      <Button
        variant="outlined"
        color={action === "delete" ? "danger" : "orange"}
        onClick={() => setConfirmOpen(true)}
      >
        {copy.button}
      </Button>

      <Modal
        title={copy.title}
        open={confirmOpen}
        onOk={handleConfirm}
        onCancel={closeConfirm}
        confirmLoading={working}
        okText={copy.button}
        okButtonProps={{ danger: true }}
      >
        {error && <Alert type="error" title={error} showIcon style={{ marginBottom: 12 }} />}
        <Paragraph>{copy.explanation}</Paragraph>
      </Modal>

      <Modal
        title={
          <span>
            <ExclamationCircleFilled style={{ color: "#faad14", marginRight: 8 }} />
            Make someone else an administrator first
          </span>
        }
        open={blockedReason !== null}
        onCancel={() => setBlockedReason(null)}
        footer={
          <Button type="primary" onClick={() => setBlockedReason(null)}>
            OK
          </Button>
        }
      >
        <Paragraph>{blockedReason}</Paragraph>
        <Paragraph type="secondary">
          Every installation needs at least one administrator to manage users and the alarm.
        </Paragraph>
      </Modal>
    </>
  );
};
