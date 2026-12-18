import React from "react";
import { Button, Card, Result } from "antd";
import { SafetyCertificateOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { useAppStore } from "../../../store/appStore";

// Shown on Home instead of the alarm controls when no alarm has been
// configured yet. Admins can start the setup wizard's alarm steps; other
// users can only wait for an admin to do it.
export const AlarmSetupPrompt: React.FC = () => {
  const navigate = useNavigate();
  const isAdmin = useAppStore((s) => !!s.user?.isSuperUser);

  return (
    <Card>
      <Result
        icon={<SafetyCertificateOutlined />}
        title="Your alarm isn't set up yet"
        subTitle={
          isAdmin
            ? "Connect OpenAegis to your alarm panel to see its status and control it from here."
            : "An administrator needs to connect OpenAegis to your alarm panel before you can use it."
        }
        extra={
          isAdmin && (
            <Button type="primary" onClick={() => navigate("/setup")}>
              Set up alarm
            </Button>
          )
        }
      />
    </Card>
  );
};
