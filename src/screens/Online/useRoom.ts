import { useEffect, useState } from 'react';
import { post, RoomRequestError } from './roomClient';
import type { Seat, Snapshot } from './roomClient';

export type Connection = 'connecting' | 'online' | 'retrying' | 'expired' | 'replaced';

export function useRoom(seat: Seat) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [connection, setConnection] = useState<Connection>('connecting');

  useEffect(() => {
    let disposed = false;
    let reconnect = 0;
    let heartbeat = 0;
    let deadline = 0;
    let socket: WebSocket | undefined;
    let attempts = 0;

    const path = '/' + seat.code;
    const stopTimers = () => {
      window.clearInterval(heartbeat);
      window.clearTimeout(deadline);
      window.clearTimeout(reconnect);
    };

    async function connect() {
      try {
        const initial = await post<Snapshot>(path + '/state', { token: seat.token });
        if (disposed) return;
        setSnapshot(initial);
      } catch (error) {
        if (disposed) return;
        if (error instanceof RoomRequestError && ['unauthorized', 'room_not_found'].includes(error.code)) {
          setConnection('expired');
          return;
        }
        scheduleReconnect();
        return;
      }

      const url = new URL('/api/rooms' + path + '/live', location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(url, ['social-room.v1', 'seat.' + seat.token]);
      socket = ws;
      const waitForResponse = (ms: number) => {
        window.clearTimeout(deadline);
        deadline = window.setTimeout(() => ws.close(), ms);
      };
      waitForResponse(8000);
      ws.addEventListener('open', () => {
        heartbeat = window.setInterval(() => {
          if (ws.readyState !== WebSocket.OPEN) return;
          ws.send('ping');
          waitForResponse(6000);
        }, 15000);
      });
      ws.addEventListener('message', ({ data }) => {
        if (disposed || socket !== ws) return;
        window.clearTimeout(deadline);
        if (data === 'pong') return;
        attempts = 0;
        setSnapshot(JSON.parse(data) as Snapshot);
        setConnection('online');
      });
      ws.addEventListener('close', ({ code }) => {
        if (disposed || socket !== ws) return;
        stopTimers();
        if (code === 4001) setConnection('replaced');
        else if (code === 4003 || code === 4004) setConnection('expired');
        else scheduleReconnect();
      });
    }

    function scheduleReconnect() {
      setConnection('retrying');
      reconnect = window.setTimeout(() => void connect(), Math.min(8000, 500 * 2 ** attempts++));
    }

    void connect();
    return () => {
      disposed = true;
      stopTimers();
      if (socket && socket.readyState < WebSocket.CLOSING) socket.close();
    };
  }, [seat.code, seat.token]);

  return { snapshot, connection };
}
