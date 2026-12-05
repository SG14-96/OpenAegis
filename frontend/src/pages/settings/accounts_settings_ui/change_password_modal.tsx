import React, { useState } from "react";
import { Alert, Form, Input, Modal, message } from "antd";
import { changeOwnPassword } from "../../../services/user";
import { getApiErrorMessage } from "../../../utils/apiErrors";
import { NewPasswordFields } from "./password_fields";

type ChangePasswordFormValues = { current_password: string; new_password: string };

// Settings › My Account: change your own password. Needs the current one.
export const ChangePasswordModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const [form] = Form.useForm<ChangePasswordFormValues>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messageApi, messageContext] = message.useMessage();

  const close = () => {
    form.resetFields();
    setError(null);
    onClose();
  };

  const handleSave = async () => {
    let values: ChangePasswordFormValues;
    try {
      values = await form.validateFields();
    } catch {
      return; // antd already shows the field-level errors
    }

    setSaving(true);
    setError(null);
    try {
      await changeOwnPassword(values.current_password, values.new_password);
      messageApi.success("Password changed. Other devices have been signed out.");
      close();
    } catch (err) {
      setError(getApiErrorMessage(err, "Couldn't change the password."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {messageContext}
      <Modal
        title="Change Password"
        open={open}
        onOk={handleSave}
        onCancel={close}
        confirmLoading={saving}
        okText="Change Password"
        destroyOnHidden
      >
        {error && <Alert type="error" title={error} showIcon style={{ marginBottom: 12 }} />}
        <Form form={form} layout="vertical">
          <Form.Item
            name="current_password"
            label="Current password"
            rules={[{ required: true, message: "Enter your current password." }]}
          >
            <Input.Password autoComplete="current-password" />
          </Form.Item>
          <NewPasswordFields
            name="new_password"
            extra="Changing it signs you out on every other device."
          />
        </Form>
      </Modal>
    </>
  );
};
