import React, { useState } from "react";
import { Alert, Checkbox, Form, Input, Modal } from "antd";
import { createUser, type NewUser } from "../../../services/adminUsers";
import { getApiErrorMessage } from "../../../utils/apiErrors";
import { NewPasswordFields } from "./password_fields";

type CreateUserFormValues = NewUser & { confirm_password: string };

// Admin-only dialog for adding an account (Settings › Other Accounts).
// There's no self-registration: apart from the first admin, created by the
// setup wizard, every account is made here.
export const CreateUserModal: React.FC<{
  open: boolean;
  onCreated: (user: User) => void;
  onClose: () => void;
}> = ({ open, onCreated, onClose }) => {
  const [form] = Form.useForm<CreateUserFormValues>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    form.resetFields();
    setError(null);
    onClose();
  };

  const handleCreate = async () => {
    let values: CreateUserFormValues;
    try {
      values = await form.validateFields();
    } catch {
      return; // antd already shows the field-level errors
    }

    setSaving(true);
    setError(null);
    try {
      const user = await createUser({
        username: values.username,
        password: values.password,
        full_name: values.full_name?.trim() || undefined,
        email: values.email?.trim() || undefined,
        isSuperUser: !!values.isSuperUser,
      });
      onCreated(user);
      close();
    } catch (err) {
      setError(getApiErrorMessage(err, "Couldn't create the user."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Add User"
      open={open}
      onOk={handleCreate}
      onCancel={close}
      confirmLoading={saving}
      okText="Create User"
      destroyOnHidden
    >
      {error && <Alert type="error" title={error} showIcon style={{ marginBottom: 12 }} />}
      <Form form={form} layout="vertical" requiredMark="optional">
        <Form.Item
          name="username"
          label="Username"
          rules={[{ required: true, whitespace: true, message: "Choose a username." }]}
        >
          <Input autoComplete="off" />
        </Form.Item>
        <Form.Item name="full_name" label="Full name">
          <Input autoComplete="off" />
        </Form.Item>
        <Form.Item name="email" label="Email" rules={[{ type: "email", message: "Enter a valid email." }]}>
          <Input autoComplete="off" />
        </Form.Item>
        <NewPasswordFields
          name="password"
          label="Password"
          extra="You'll need to pass this on to them yourself."
        />
        <Form.Item name="isSuperUser" valuePropName="checked" style={{ marginBottom: 0 }}>
          <Checkbox>Administrator — can add and manage other users</Checkbox>
        </Form.Item>
      </Form>
    </Modal>
  );
};
