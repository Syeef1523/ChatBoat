export class WebSocketServer {
  on() {}
  close() {}
}

export const WebSocket = {
  CONNECTING: 0,
  OPEN: 1,
  CLOSING: 2,
  CLOSED: 3,
};

export default { WebSocketServer, WebSocket };
