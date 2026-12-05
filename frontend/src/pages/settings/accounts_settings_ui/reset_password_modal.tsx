import React, { useState } from "react";
import { Alert, Form, Modal, Typography } from "antd";
import { resetUserPassword } from "../../../services/adminUsers";
import { getApiErrorMessage } from "../../../utils/apiErrors";
import { NewPasswordFields } from "./password_fields";

type ResetPasswordFormValues = { new_password: string };

// Settings › Other Accounts (admins only): set a new password for a user who
// has forgotten theirs. Their current password isn't needed.
export const ResetPasswordModal: React.FC<{
  user: User | null; // the user being reset; null when closed
  onDone: (user: User) => void;
  onClose: () => void;
}> = ({ user, onDone, onClose }) => {
  const [form] = Form.useForm<ResetPasswordFormValues>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    form.resetFields();
    setError(null);
    onClose();
  };

  const handleSave = async () => {
    if (!user) return;
    let values: ResetPasswordFormValues;
    try {
      values = await form.validateFields();
    } catch {
      return; // antd already shows the field-level errors
    }

    setSaving(true);
    setError(null);
    try {
      await resetUserPassword(user.user_uuid, values.new_password);
      onDone(user);
      close();
    } catch (err) {
      setError(getApiErrorMessage(err, "Couldn't reset the password."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`Reset password for ${user?.username ?? ""}`}
      open={user !== null}
      onOk={handleSave}
      onCancel={close}
      confirmLoading={saving}
      okText="Reset Password"
      destroyOnHidden
    >
      {error && <Alert type="error" title={error} showIcon style={{ marginBottom: 12 }} />}
      <Typography.Paragraph type="secondary">
        They'll be signed out everywhere and will need this new password to sign back in. You'll need to pass it on
        to them yourself.
      </Typography.Paragraph>
      <Form form={form} layout="vertical">
        <NewPasswordFields name="new_password" />
      </Form>
    </Modal>
  );
};
