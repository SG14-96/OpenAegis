class AlarmEvent:
    # Zone events — payload must include "zone_id: int"
    ZONE_OPEN       = "zone_open"
    ZONE_CLOSED     = "zone_closed"
    ZONE_BYPASSED   = "zone_bypassed"   # payload: "zone_id", "bypassed: bool"

    # Partition arm/disarm — payload must include "partition_id: int", and
    # may include "last_user: int" (panel user number responsible)
    ARMED_STAY      = "armed_stay"
    ARMED_AWAY      = "armed_away"
    DISARMED        = "disarmed"

    # Alarm events — payload must include "partition_id: int"
    ALARM_TRIGGERED = "alarm_triggered"
    ALARM_RESTORED  = "alarm_restored"
    ALARM_PANICKED   = "alarm_panicked"  # payload: "partition_id", "panicked: bool", "panic_type: str" (panic/fire/auxiliary)

    # System-wide trouble condition (AC loss, low battery, ...) — payload:
    # "trouble_type: str", "restored: bool". Not partition-scoped.
    TROUBLE         = "trouble"

    # Plugin lifecycle
    READY           = "ready"
    ERROR           = "error"           # payload: "detail: str"

    # Sent by the host (not plugins) whenever the alarm configuration or the
    # loaded plugin may have changed — payload: "active_plugin: str | None",
    # "error: str | None". Clients re-read GET /api/v1/setup/status.
    PLUGIN_STATUS   = "plugin_status"

    # Full state refresh — payload must include "partitions: dict" and
    # "zones: dict", matching StateStore.snapshot() from py-dsc-it100 (or an
    # equivalent shape from another plugin). The manager caches the latest
    # one it sees and serves it from GET /api/v1/alarm/state.
    STATE_SNAPSHOT  = "state_snapshot"
