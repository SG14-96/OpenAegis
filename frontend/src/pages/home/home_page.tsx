import { Typography, Row, Col } from "antd";
import { useAppStore } from "../../store/appStore";
import { AlarmStatusCard } from "./home_ui/alarm_status_card";
import { AlarmPanicCard } from "./home_ui/alarm_panic_card";
import { ServerStatusCard } from "./home_ui/server_status_card";
import { PluginConnectionCard } from "./home_ui/plugin_connection_card";
import { PartitionsZonesCard } from "./home_ui/partitions_zones_card";
import { AlarmSetupPrompt } from "./home_ui/alarm_setup_prompt";
import { PanelOfflineCard } from "./home_ui/panel_offline_card";

const { Title } = Typography;

// Every card spans the same centred column.
const COLUMN = { span: 18, offset: 3 };

// The home page adapts to how far the alarm is set up (see SetupGate for
// where setupStatus comes from):
//   1. No alarm configured     -> a prompt to set one up, no controls.
//   2. Alarm configured, but its plugin isn't running (panel unplugged at
//      boot, bad port, ...)    -> a "can't reach your panel" card with a
//                                 retry; the controls are shown but disabled.
//   3. Plugin running          -> the full dashboard.
const HomePage = () => {
  const setupStatus = useAppStore((s) => s.setupStatus);
  const { activePlugin, alarmState, triggerType, setAlarmState, trigger, partitions, zones, troubles } =
    useAppStore();

  // The cards support a loading state, but their data is already in the
  // store by the time this page renders (SetupGate + the alarm websocket).
  const loading = false;

  if (setupStatus && !setupStatus.has_alarm) {
    return (
      <div>
        <Title>Welcome to OpenAegis</Title>
        <Row>
          <Col {...COLUMN}>
            <AlarmSetupPrompt />
          </Col>
        </Row>
      </div>
    );
  }

  const panelOffline = setupStatus ? !setupStatus.plugin_loaded : false;

  return (
    <div>
      <Title>Welcome to OpenAegis</Title>
      <Row gutter={[16, 16]} align="top">
        {panelOffline && (
          <Col {...COLUMN}>
            <PanelOfflineCard />
          </Col>
        )}

        <Col {...COLUMN}>
          <AlarmStatusCard
            loading={loading}
            alarmState={alarmState}
            triggerType={triggerType}
            partition={partitions["1"]}
            zones={zones}
            troubles={troubles}
            stateUnknown={panelOffline}
          />
        </Col>

        <Col {...COLUMN}>
          <AlarmPanicCard
            loading={loading}
            disabled={panelOffline}
            alarmState={alarmState}
            setAlarmState={setAlarmState}
            trigger={trigger}
          />
        </Col>

        <Col {...COLUMN}>
          <ServerStatusCard loading={loading} />
        </Col>

        <Col {...COLUMN}>
          <PluginConnectionCard loading={loading} activePlugin={activePlugin} />
        </Col>

        <Col {...COLUMN}>
          <PartitionsZonesCard loading={loading} partitions={partitions} zones={zones} />
        </Col>
      </Row>
    </div>
  );
};

export default HomePage;
