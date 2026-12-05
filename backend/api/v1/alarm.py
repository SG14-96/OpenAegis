from datetime import datetime

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, HTTPException, Depends, Query, Request
from pydantic import ValidationError
from sqlalchemy.orm import Session

from schema.settings import AlarmCreateRequestBody, AlarmUpdateRequestBody
from schema.events import AlarmHistoryEvent
from schema.state import AlarmStateSnapshot
from alarm.commands import CommandPayload
from alarm.manager import AlarmManager, PluginLoadError
from alarm.ws_manager import WSManager
from dependencies import SocketSession, get_current_user, get_current_user_ws, get_db, require_super_user
from plugins.exceptions import IllegalCommandError

# Who can use what (see require_super_user in dependencies.py):
#   - Admins: everything here, including the alarm's configuration and plugin.
#   - Any signed-in user: GET /state, GET /events, and the /ws websocket,
#     which is how arm/disarm/panic/bypass commands are sent.
router = APIRouter()


def _get_manager(request: Request) -> AlarmManager:
    return request.app.state.alarm_manager


async def _announce_plugin_status(manager: AlarmManager = Depends(_get_manager)):
    """
    Broadcast PLUGIN_STATUS once the route finishes — success or failure,
    since a failed load still changes last_load_error. Runs after the
    route's DB commit, so clients re-reading /setup/status see the change.
    """
    try:
        yield
    finally:
        await manager.broadcast_plugin_status()


# ------------------------------------------------------------------ #
#  Alarm creation and management                                       #
# ------------------------------------------------------------------ #
@router.get("/")
async def get_alarm_settings(
    manager: AlarmManager = Depends(_get_manager),
    db: Session = Depends(get_db),
    _=Depends(require_super_user),
):
    from crud.settings import get_alarm_settings

    record = get_alarm_settings(db)
    if record is None:
        raise HTTPException(status_code=404, detail="No alarm configured.")

    plugin_info = None
    if record.plugin_settings:
        plugin_info = {
            "plugin_name": record.plugin_settings.plugin_name,
            "module_path": record.plugin_settings.data.get("module_path"),
            "setup_values": record.plugin_settings.data.get("setup_values"),
        }

    return {
        "alarm_name": record.alarm_name,
        "plugin": plugin_info,
        # Name of the plugin actually running right now — None if the saved
        # plugin failed to load (e.g. the serial device was unplugged).
        "active_plugin": manager.active_plugin,
        "partitions": manager.partitions,
    }

@router.post("/create", status_code=201, dependencies=[Depends(_announce_plugin_status)])
async def create_alarm(
    body: AlarmCreateRequestBody,
    manager: AlarmManager = Depends(_get_manager),
    db: Session = Depends(get_db),
    _=Depends(require_super_user),
):
    from crud.settings import get_alarm_settings, create_alarm_settings, persist_plugin_config

    if get_alarm_settings(db) is not None:
        raise HTTPException(status_code=409, detail="An alarm is already configured. Remove it before creating a new one.")

    if manager.active_plugin is not None:
        raise HTTPException(status_code=409, detail=f"Plugin '{manager.active_plugin}' is already loaded.")

    try:
        plugin_name = manager.load_plugin(body.module_path, body.setup_values)
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except PluginLoadError as exc:
        raise HTTPException(
            status_code=422,
            detail={"error": "plugin_load_failed", "plugin": exc.plugin_name, "reason": str(exc.cause)},
        )
    except (FileNotFoundError, AttributeError) as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    plugin_settings = persist_plugin_config(db, plugin_name, body.module_path, body.setup_values)
    create_alarm_settings(db, body.alarm_name, plugin_settings)

    return {"status": "created", "alarm_name": body.alarm_name, "plugin": plugin_name}


@router.patch("/update", dependencies=[Depends(_announce_plugin_status)])
async def update_alarm(
    body: AlarmUpdateRequestBody,
    manager: AlarmManager = Depends(_get_manager),
    db: Session = Depends(get_db),
    _=Depends(require_super_user),
):
    from crud.settings import get_alarm_settings, update_alarm_settings, persist_plugin_config

    alarm = get_alarm_settings(db)
    if alarm is None:
        raise HTTPException(status_code=404, detail="No alarm configured.")

    needs_plugin_reload = body.module_path is not None or body.setup_values is not None

    if needs_plugin_reload:
        existing = alarm.plugin_settings
        old_module_path = existing.data.get("module_path") if existing else None
        old_setup_values = existing.data.get("setup_values") if existing else None

        new_module_path = body.module_path or old_module_path
        if new_module_path is None:
            raise HTTPException(
                status_code=422,
                detail="Cannot reload plugin: no module_path is set and none was provided.",
            )
        new_setup_values = body.setup_values if body.setup_values is not None else old_setup_values

        try:
            new_plugin_name = manager.reload_plugin(
                new_module_path, new_setup_values, old_module_path, old_setup_values
            )
        except RuntimeError as exc:
            raise HTTPException(status_code=409, detail=str(exc))
        except PluginLoadError as exc:
            raise HTTPException(
                status_code=422,
                detail={"error": "plugin_load_failed", "plugin": exc.plugin_name, "reason": str(exc.cause)},
            )
        except (FileNotFoundError, AttributeError) as exc:
            raise HTTPException(status_code=422, detail=str(exc))
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc))

        persist_plugin_config(db, new_plugin_name, new_module_path, new_setup_values)

    updated = update_alarm_settings(db, body.alarm_name)
    return {"status": "updated", "alarm_name": updated.alarm_name, "plugin": manager.active_plugin}


@router.delete("/delete", status_code=200, dependencies=[Depends(_announce_plugin_status)])
async def delete_alarm(
    manager: AlarmManager = Depends(_get_manager),
    db: Session = Depends(get_db),
    _=Depends(require_super_user),
):
    from crud.settings import get_alarm_settings, delete_alarm_settings

    alarm = get_alarm_settings(db)
    if alarm is None:
        raise HTTPException(status_code=404, detail="No alarm configured.")

    if manager.active_plugin is not None:
        try:
            manager.unload_plugin()
        except Exception as exc:
            # Log but don't block deletion — DB record is removed regardless.
            import logging
            logging.getLogger(__name__).warning("Plugin unload raised during alarm deletion: %s", exc)

    delete_alarm_settings(db)
    return {"status": "deleted"}


@router.post("/reload", dependencies=[Depends(_announce_plugin_status)])
async def reload_alarm_plugin(
    manager: AlarmManager = Depends(_get_manager),
    db: Session = Depends(get_db),
    _=Depends(require_super_user),
):
    """Retry loading the saved plugin, e.g. after reconnecting the panel."""
    try:
        plugin_name = manager.reload_saved_plugin(db)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PluginLoadError as exc:
        raise HTTPException(
            status_code=422,
            detail={"error": "plugin_load_failed", "plugin": exc.plugin_name, "reason": str(exc.cause)},
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"status": "reloaded", "plugin": plugin_name}


# ------------------------------------------------------------------ #
#  Live state                                                          #
# ------------------------------------------------------------------ #

@router.get("/state", response_model=AlarmStateSnapshot)
async def get_alarm_state(
    manager: AlarmManager = Depends(_get_manager),
    _=Depends(get_current_user),
):
    """
    Current known partitions/zones, as last reported by the active plugin.
    Called once on frontend load to hydrate app-wide state; live updates
    after that arrive over the /ws websocket instead of polling this route.
    """
    return manager.state_snapshot


@router.get("/events", response_model=list[AlarmHistoryEvent])
async def get_alarm_events(
    limit: int = Query(default=50, ge=1, le=500),
    before: datetime | None = Query(default=None, description="Only return events older than this timestamp."),
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    """Arm/disarm and alarm/panic history, newest first."""
    from crud.events import list_alarm_history

    return list_alarm_history(db, limit, before)


# ------------------------------------------------------------------ #
#  Plugin info                                                         #
# ------------------------------------------------------------------ #

@router.get("/plugins/available")
async def list_available_plugins(
    manager: AlarmManager = Depends(_get_manager),
    _=Depends(require_super_user),
):
    return {"plugins": manager.list_available_plugins}

# ------------------------------------------------------------------ #
#  WebSocket                                                           #
# ------------------------------------------------------------------ #

@router.websocket("/ws")
async def websocket_endpoint(
    ws: WebSocket,
    session: SocketSession = Depends(get_current_user_ws),
):
    ws_manager: WSManager = ws.app.state.ws_manager
    alarm_manager: AlarmManager = ws.app.state.alarm_manager

    # Remember which sign-in session opened this socket, so ending that
    # session (sign-out, account disabled, ...) closes it straight away.
    await ws_manager.connect(ws, session.session_id)
    try:
        while True:
            data: dict = await ws.receive_json()
            try:
                payload = CommandPayload(**data)
            except ValidationError:
                # Not a recognized alarm command — accept it as raw client data.
                await ws.send_json({"status": "received", "data": data})
                continue

            try:
                alarm_manager.dispatch_command(payload)
            except IllegalCommandError as exc:
                await ws.send_json({
                    "error": "illegal_command",
                    "command": payload.command.value,
                    "reason": exc.reason,
                })
            except RuntimeError as exc:
                await ws.send_json({"error": str(exc)})
    except WebSocketDisconnect:
        ws_manager.disconnect(ws)
