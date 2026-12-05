import React, { useState } from "react";
import { Alert, Button, Form, Input, Typography } from "antd";
import { createFirstAdmin, refreshSetupStatus } from "../../../services/setup";
import { getApiErrorMessage, getApiErrorStatus } from "../../../utils/apiErrors";
import type { FirstAdminCreate } from "../../../types/setup";

const { Paragraph, Text } = Typography;

type AdminFormValues = FirstAdminCreate & { confirm_password: string };

// Step 1 on a brand-new install: create the administrator account. Needs
// the one-time setup code the server prints to its log on startup.
export const CreateAdminStep: React.FC<{ onCreated: () => void }> = ({ onCreated }) => {
  const [form] = Form.useForm<AdminFormValues>();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFinish = async (values: AdminFormValues) => {
    setSubmitting(true);
    setError(null);
    try {
      // Signs the new admin in as well.
      await createFirstAdmin({
        setup_code: values.setup_code,
        username: values.username,
        password: values.password,
        email: values.email?.trim() || undefined,
        full_name: values.full_name?.trim() || undefined,
      });
      onCreated();
    } catch (err) {
      const status = getApiErrorStatus(err);
      if (status === 409) {
        // Someone else finished setup first. Refreshing the status lets the
        // route guard send us to the sign-in page.
        await refreshSetupStatus().catch(() => undefined);
      } else if (status === 403) {
        setError(
          "Incorrect setup code. Check the server log for the current code — a new one is printed after 5 wrong attempts."
        );
      } else {
        setError(getApiErrorMessage(err, "Couldn't create the administrator account."));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Paragraph type="secondary">
        This is a new installation. Create the administrator account to get started.
      </Paragraph>
      {error && <Alert type="error" title={error} showIcon style={{ marginBottom: 16 }} />}
      <Form form={form} layout="vertical" onFinish={handleFinish} requiredMark="optional">
        <Form.Item
          name="setup_code"
          label="Setup code"
          extra={
            <>
              Printed in the server log at startup, e.g. <Text code>docker logs openaegis_backend</Text>.
            </>
          }
          rules={[{ required: true, message: "Enter the setup code from the server log." }]}
        >
          <Input placeholder="XXXX-XXXX" autoComplete="off" style={{ fontFamily: "monospace" }} />
        </Form.Item>
        <Form.Item
          name="username"
          label="Username"
          rules={[{ required: true, whitespace: true, message: "Choose a username." }]}
        >
          <Input autoComplete="username" />
        </Form.Item>
        <Form.Item name="full_name" label="Full name">
          <Input autoComplete="name" />
        </Form.Item>
        <Form.Item name="email" label="Email" rules={[{ type: "email", message: "Enter a valid email." }]}>
          <Input autoComplete="email" />
        </Form.Item>
        <Form.Item
          name="password"
          label="Password"
          rules={[
            { required: true, message: "Choose a password." },
            { min: 8, message: "Use at least 8 characters." },
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item
          name="confirm_password"
          label="Confirm password"
          dependencies={["password"]}
          rules={[
            { required: true, message: "Re-enter the password." },
            ({ getFieldValue }) => ({
              validator: (_, value) =>
                !value || value === getFieldValue("password")
                  ? Promise.resolve()
                  : Promise.reject(new Error("Passwords don't match.")),
            }),
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={submitting} block>
          Create administrator
        </Button>
      </Form>
    </>
  );
};
