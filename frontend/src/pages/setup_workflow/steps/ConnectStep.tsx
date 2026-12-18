import React, { useEffect, useState } from "react";
import { Button, Result, Spin, Typography } from "antd";
import { getAlarmState } from "../../../services/alarm";
import type { AlarmStateSnapshot } from "../../../types/alarm";

const { Paragraph } = Typography;

// How often to ask the backend whether the panel has reported in, and how
// long to wait before suggesting the user carry on anyway.
const POLL_INTERVAL_MS = 1000;
const GIVE_UP_AFTER_MS = 20_000;

function hasPanelData(snapshot: AlarmStateSnapshot): boolean {
  return Object.keys(snapshot.partitions).length > 0 || Object.keys(snapshot.zones).length > 0;
}

// The plugin is running; wait for the panel's first state report (its
// partitions and zones). Arriving at all proves the connection works end to
// end — the plugin started, and the panel answered it.
//
// Polls GET /api/v1/alarm/state rather than using the alarm websocket,
// which only runs inside the main app shell, not on the setup page.
export const ConnectStep: React.FC<{
  pluginName: string;
  onConnected: (snapshot: AlarmStateSnapshot) => void;
}> = ({ pluginName, onConnected }) => {
  const [timedOut, setTimedOut] = useState(false);
  const [lastSnapshot, setLastSnapshot] = useState<AlarmStateSnapshot | null>(null);

  useEffect(() => {
    let stopped = false;

    const poll = async () => {
      try {
        const snapshot = await getAlarmState();
        if (stopped) return;
        setLastSnapshot(snapshot);
        if (hasPanelData(snapshot)) {
          stopped = true;
          onConnected(snapshot);
        }
      } catch {
        // A failed poll is retried on the next tick.
      }
    };

    poll();
    const interval = setInterval(() => !stopped && poll(), POLL_INTERVAL_MS);
    const timeout = setTimeout(() => setTimedOut(true), GIVE_UP_AFTER_MS);
    return () => {
      stopped = true;
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [onConnected]);

  if (timedOut) {
    return (
      <Result
        status="warning"
        title="The panel hasn't reported in yet"
        subTitle={
          <>
            {pluginName} is running, but the panel hasn't sent its zones. Some panels only report after something
            changes — open and close a door, or continue and check the Home page later.
          </>
        }
        extra={
          <Button type="primary" onClick={() => onConnected(lastSnapshot ?? { partitions: {}, zones: {} })}>
            Continue anyway
          </Button>
        }
      />
    );
  }

  return (
    <div style={{ textAlign: "center", padding: "24px 0" }}>
      <Spin size="large" />
      <Paragraph style={{ marginTop: 16 }}>Waiting for your panel to report in…</Paragraph>
      <Paragraph type="secondary">{pluginName} is running and asking the panel for its status.</Paragraph>
    </div>
  );
};
