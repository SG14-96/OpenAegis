import React from "react";
import { Button, Empty, List, Tag, Typography } from "antd";
import type { AlarmStateSnapshot, ZoneState } from "../../../types/alarm";

const { Paragraph, Text } = Typography;

// Zone/partition ids are object keys (strings); show them in numeric order.
function sortedById<T>(record: Record<string, T>): T[] {
  return Object.entries(record)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, value]) => value);
}

function zoneStatusTag(zone: ZoneState) {
  if (zone.is_open === null) return <Tag>Unknown</Tag>;
  return zone.is_open ? <Tag color="orange">Open</Tag> : <Tag color="green">Closed</Tag>;
}

// One list row: a name on the left, a status tag on the right.
const Row: React.FC<{ name: React.ReactNode; status: React.ReactNode }> = ({ name, status }) => (
  <List.Item>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
      <span>{name}</span>
      {status}
    </div>
  </List.Item>
);

// Shows what the panel reported, so the user can check it's the right panel
// and that the zones look as expected before finishing.
export const ReviewZonesStep: React.FC<{
  snapshot: AlarmStateSnapshot;
  onFinish: () => void;
}> = ({ snapshot, onFinish }) => {
  const partitions = sortedById(snapshot.partitions);
  const zones = sortedById(snapshot.zones);

  return (
    <>
      <Paragraph>Here's what your panel reported. Names come from the panel's own programming.</Paragraph>

      {partitions.length === 0 && zones.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="No partitions or zones reported yet. They'll appear on the Home page once the panel sends them."
        />
      ) : (
        <>
          {partitions.length > 0 && (
            <List
              size="small"
              header={<Text strong>Partitions</Text>}
              dataSource={partitions}
              rowKey="partition_id"
              renderItem={(p) => (
                <Row name={p.label || `Partition ${p.partition_id}`} status={<Tag>{p.state.replace(/_/g, " ")}</Tag>} />
              )}
              style={{ marginBottom: 16 }}
            />
          )}
          {zones.length > 0 && (
            <List
              size="small"
              header={<Text strong>Zones ({zones.length})</Text>}
              dataSource={zones}
              rowKey="zone_id"
              renderItem={(z) => (
                <Row
                  name={
                    <>
                      <Text type="secondary" style={{ marginRight: 8 }}>
                        {z.zone_id}
                      </Text>
                      {z.label || `Zone ${z.zone_id}`}
                    </>
                  }
                  status={zoneStatusTag(z)}
                />
              )}
            />
          )}
        </>
      )}

      <Button type="primary" block style={{ marginTop: 24 }} onClick={onFinish}>
        Finish setup
      </Button>
    </>
  );
};
