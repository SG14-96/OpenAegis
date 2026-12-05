import React from "react";
import { Button, Form, Input, Space, Typography } from "antd";

const { Paragraph } = Typography;

// Asks what to call this alarm (e.g. "Home", "Cabin"). The name is shown
// around the app and is stored with the alarm's configuration.
export const NameAlarmStep: React.FC<{
  initialName: string;
  onNext: (alarmName: string) => void;
  onSkip: () => void;
}> = ({ initialName, onNext, onSkip }) => (
  <>
    <Paragraph>Next, connect OpenAegis to your alarm panel. First, give this alarm a name.</Paragraph>
    <Form
      layout="vertical"
      initialValues={{ alarm_name: initialName }}
      onFinish={({ alarm_name }: { alarm_name: string }) => onNext(alarm_name.trim())}
    >
      <Form.Item
        name="alarm_name"
        label="Alarm name"
        rules={[{ required: true, whitespace: true, message: "Give the alarm a name." }]}
      >
        <Input placeholder="e.g. Home" autoFocus />
      </Form.Item>
      <Space>
        <Button type="primary" htmlType="submit">
          Next
        </Button>
        <Button onClick={onSkip}>Skip for now</Button>
      </Space>
    </Form>
  </>
);
