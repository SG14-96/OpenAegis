import React from "react";
import { Button, Result } from "antd";

// The end of the wizard — and what an admin sees if they open /setup when
// the alarm is already configured.
export const SetupCompleteStep: React.FC<{
  onGoHome: () => void;
  onChangePanel: () => void;
}> = ({ onGoHome, onChangePanel }) => (
  <Result
    status="success"
    title="Your alarm is set up"
    subTitle="You can change the panel or its connection settings later under Settings › Plugins."
    extra={[
      <Button key="home" type="primary" onClick={onGoHome}>
        Go to Home
      </Button>,
      <Button key="plugins" onClick={onChangePanel}>
        Plugin settings
      </Button>,
    ]}
  />
);
