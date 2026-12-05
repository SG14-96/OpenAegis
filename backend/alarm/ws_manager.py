import logging
from fastapi import WebSocket, status

logger = logging.getLogger(__name__)


class WSManager:
    """
    The open alarm websockets. Each remembers the sign-in session that opened
    it, so ending a session (sign-out, password change, account disabled or
    deleted) can close that session's sockets straight away — otherwise a
    signed-out browser would keep receiving alarm events and could still
    send commands.
    """

    def __init__(self) -> None:
        # socket -> id of the session (refresh_tokens row) that opened it
        self._connections: dict[WebSocket, int] = {}

    async def connect(self, ws: WebSocket, session_id: int) -> None:
        await ws.accept()
        self._connections[ws] = session_id
        logger.info("WebSocket client connected. Total: %d", len(self._connections))

    def disconnect(self, ws: WebSocket) -> None:
        # Already gone if close_sessions() closed it first.
        if self._connections.pop(ws, None) is not None:
            logger.info("WebSocket client disconnected. Total: %d", len(self._connections))

    async def close_sessions(self, session_ids: list[int]) -> None:
        """Close every socket opened by one of `session_ids`."""
        ended = set(session_ids)
        for ws, session_id in list(self._connections.items()):
            if session_id in ended:
                self._connections.pop(ws, None)
                try:
                    await ws.close(code=status.WS_1008_POLICY_VIOLATION, reason="Session ended")
                except Exception:
                    pass  # already closed from the client side
                logger.info("Closed WebSocket for ended session %s", session_id)

    async def broadcast(self, data: str) -> None:
        """Send a text message to all connected clients, pruning dead connections."""
        for ws in list(self._connections):
            try:
                await ws.send_text(data)
            except Exception:
                self._connections.pop(ws, None)
