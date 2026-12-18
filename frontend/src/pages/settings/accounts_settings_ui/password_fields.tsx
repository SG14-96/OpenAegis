import React from "react";
import { Form, Input } from "antd";

// Minimum length the backend enforces for every password.
export const MIN_PASSWORD_LENGTH = 8;

// A "new password" field plus a matching "confirm" field, for use inside an
// antd <Form>. `name` is the form field the password is stored under; the
// confirmation is stored under `confirm_<name>` and only checked, never sent.
export const NewPasswordFields: React.FC<{
  name: string;
  label?: string;
  extra?: React.ReactNode;
}> = ({ name, label = "New password", extra }) => (
  <>
    <Form.Item
      name={name}
      label={label}
      extra={extra}
      rules={[
        { required: true, message: "Enter a password." },
        { min: MIN_PASSWORD_LENGTH, message: `Use at least ${MIN_PASSWORD_LENGTH} characters.` },
      ]}
    >
      <Input.Password autoComplete="new-password" />
    </Form.Item>
    <Form.Item
      name={`confirm_${name}`}
      label="Confirm password"
      dependencies={[name]}
      rules={[
        { required: true, message: "Re-enter the password." },
        ({ getFieldValue }) => ({
          validator: (_, value) =>
            !value || value === getFieldValue(name)
              ? Promise.resolve()
              : Promise.reject(new Error("Passwords don't match.")),
        }),
      ]}
    >
      <Input.Password autoComplete="new-password" />
    </Form.Item>
  </>
);
