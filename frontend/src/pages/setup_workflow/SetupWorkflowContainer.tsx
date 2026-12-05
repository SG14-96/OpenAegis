import React, { useCallback, useState } from "react";
import { Card, Steps, Typography } from "antd";
import { useNavigate } from "react-router-dom";
import { useAppStore } from "../../store/appStore";
import { refreshSetupStatus } from "../../services/setup";
import type { AlarmStateSnapshot } from "../../types/alarm";
import { CreateAdminStep } from "./steps/CreateAdminStep";
import { NameAlarmStep } from "./steps/NameAlarmStep";
import { ChoosePanelStep } from "./steps/ChoosePanelStep";
import { ConnectStep } from "./steps/ConnectStep";
import { ReviewZonesStep } from "./steps/ReviewZonesStep";
import { SetupCompleteStep } from "./steps/SetupCompleteStep";
import type { SetupStatus } from "../../types/setup";

const { Title } = Typography;

// The wizard's steps, in order. "done" is the finished screen after the
// last numbered step.
type WizardStep = "admin" | "name" | "panel" | "connect" | "review" | "done";

const NUMBERED_STEPS: { step: WizardStep; title: string }[] = [
  { step: "admin", title: "Administrator" },
  { step: "name", title: "Name" },
  { step: "panel", title: "Panel" },
  { step: "connect", title: "Connect" },
  { step: "review", title: "Review" },
];

// Where to start, given how far setup already got. Lets an admin resume —
// e.g. after "Skip for now", the Home page's "Set up alarm" lands on "name".
function firstStepFor(status: SetupStatus | null): WizardStep {
  if (status?.needs_admin) return "admin";
  if (status?.has_alarm) return "done";
  return "name";
}

// First-run setup wizard at /setup:
//   admin -> name -> panel -> connect -> review -> done
//
// "admin" is only reachable on a brand-new install (SetupRoute lets anyone
// in then). Once an admin exists, only admins can open /setup, and they
// start at "name" — or at "done" if an alarm is already configured.
export const SetupWorkflowContainer: React.FC = () => {
  const navigate = useNavigate();
  const setupStatus = useAppStore((s) => s.setupStatus);

  const [step, setStep] = useState<WizardStep>(() => firstStepFor(setupStatus));
  // Carried between steps:
  const [alarmName, setAlarmName] = useState("Home");
  const [pluginName, setPluginName] = useState("");
  const [snapshot, setSnapshot] = useState<AlarmStateSnapshot | null>(null);

  const goHome = () => navigate("/home");

  // Stable identity: ConnectStep restarts its polling if this changes.
  const handleConnected = useCallback((result: AlarmStateSnapshot) => {
    setSnapshot(result);
    setStep("review");
  }, []);

  const handleFinish = async () => {
    // Make sure Home sees the new alarm straight away.
    await refreshSetupStatus().catch(() => undefined);
    setStep("done");
  };

  const stepIndex = NUMBERED_STEPS.findIndex((s) => s.step === step);
  // The plugin picker shows a grid of cards; give it more room.
  const cardWidth = step === "panel" ? 760 : 520;

  return (
    <div className="signin-screen-container" style={{ height: "auto", minHeight: "100vh", padding: "48px 16px" }}>
      <Card style={{ width: "100%", maxWidth: cardWidth }}>
        <Title level={2} style={{ marginTop: 0 }}>
          Welcome to OpenAegis
        </Title>
        <Steps
          current={stepIndex === -1 ? NUMBERED_STEPS.length : stepIndex}
          size="small"
          // Titles under the icons, so five steps fit the narrow card.
          titlePlacement="vertical"
          style={{ marginBottom: 24 }}
          items={NUMBERED_STEPS.map((s) => ({ title: s.title }))}
        />

        {step === "admin" && <CreateAdminStep onCreated={() => setStep("name")} />}

        {step === "name" && (
          <NameAlarmStep
            initialName={alarmName}
            onNext={(name) => {
              setAlarmName(name);
              setStep("panel");
            }}
            onSkip={goHome}
          />
        )}

        {step === "panel" && (
          <ChoosePanelStep
            alarmName={alarmName}
            onInstalled={(name) => {
              setPluginName(name);
              setStep("connect");
            }}
            onBack={() => setStep("name")}
            onSkip={goHome}
          />
        )}

        {step === "connect" && <ConnectStep pluginName={pluginName} onConnected={handleConnected} />}

        {step === "review" && snapshot && <ReviewZonesStep snapshot={snapshot} onFinish={handleFinish} />}

        {step === "done" && <SetupCompleteStep onGoHome={goHome} onChangePanel={() => navigate("/settings")} />}
      </Card>
    </div>
  );
};
