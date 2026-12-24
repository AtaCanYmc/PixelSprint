/**
 * PixelSprint Core Real-time Synchronization Engine (TypeScript)
 * Provides real-time multi-tab & multi-device sync via BroadcastChannel & WebRTC (PeerJS)
 */

import Peer, { DataConnection } from 'peerjs';
import { RealtimeMessage, RealtimeEventType } from '../types';

export type RealtimeReply = (type: RealtimeEventType, payload?: any) => void;
/** `reply` answers only the sender, over the transport the message arrived on. */
export type RealtimeCallback = (msg: RealtimeMessage, reply: RealtimeReply) => void;

const MAX_SEEN_MESSAGES = 1000;

const RETRY_BASE_MS = 500;
const RETRY_MAX_MS = 30000;
/** The broker accepts an offer to a hub that just vanished without reporting an error. */
const CONNECT_TIMEOUT_MS = 15000;

class RealtimeSyncEngine {
  private channel: BroadcastChannel | null = null;
  private clientId: string;
  private currentSessionId: string | null = null;
  private listeners: RealtimeCallback[] = [];
  private ws: WebSocket | null = null;
  private customWsUrl: string | null = null;

  // WebRTC (PeerJS) P2P Mesh Network
  private peer: Peer | null = null;
  private peerConnections: Map<string, DataConnection> = new Map();
  private connectionListeners: (() => void)[] = [];

  // Pending retry, or the deadline of the attempt in progress
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private retryCount: number = 0;
  private guestCount: number = 0;

  // The same event can arrive over several transports, or directly and through the hub
  private messageCount: number = 0;
  private seenMessageIds: Set<string> = new Set();

  constructor() {
    this.clientId = 'client-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 6);

    // Closing a tab does not close its WebRTC connections, so the other devices would wait about
    // 15 seconds for them to fail. `pageshow` follows only if the browser restores this page.
    window.addEventListener('pagehide', () => {
      const sessionId = this.currentSessionId;
      if (!sessionId) return;
      this.disconnect();
      window.addEventListener('pageshow', () => this.init(sessionId), { once: true });
    });
  }

  public init(sessionId: string): void {
    if (this.currentSessionId === sessionId) return;
    this.disconnect();

    this.currentSessionId = sessionId;

    // 1. BroadcastChannel API for instant cross-tab / multi-window sync
    if ('BroadcastChannel' in window) {
      try {
        this.channel = new BroadcastChannel(`pixelsprint_session_${sessionId}`);
        this.channel.onmessage = (event: MessageEvent<RealtimeMessage>) => {
          this.handleIncomingMessage(event.data, (reply) => this.channel?.postMessage(reply));
        };
      } catch (e) {
        console.warn('[RealtimeSync] BroadcastChannel init failed:', e);
      }
    }

    // 2. WebRTC P2P Multi-Device Synchronization (PeerJS)
    this.initP2PMesh(sessionId);

    // 3. Optional WebSocket connection if custom server URL is set
    const savedWsUrl = localStorage.getItem('pixelsprint_ws_server_url');
    if (savedWsUrl) {
      this.customWsUrl = savedWsUrl;
      this.connectWebSocket(savedWsUrl, sessionId);
    }

    // Request initial state from active peers
    this.broadcast('REQUEST_SYNC');
  }

  /**
   * Star topology: the first device online claims the hub ID, everyone else dials it.
   * Each device holds one Peer, so a guest has exactly one connection. When the hub is lost,
   * every guest starts over here: one wins the hub ID and the others dial it.
   */
  private initP2PMesh(sessionId: string): void {
    const sanitizedSessionId = sessionId.replace(/[^a-zA-Z0-9]/g, '');
    const hubPeerId = `pxs-host-${sanitizedSessionId}`;

    this.releasePeer();
    this.startConnectDeadline();

    try {
      const hub = new Peer(hubPeerId, { debug: 0 });
      this.peer = hub;

      hub.on('open', () => {
        if (this.peer === hub) this.markConnected();
      });
      hub.on('connection', (conn) => this.setupPeerConnection(conn, hub, false));
      hub.on('error', (err) => {
        if (this.peer !== hub) return;
        if (err.type === 'unavailable-id') {
          this.releasePeer();
          // A new ID per attempt: the broker can hold the previous one for a while after a drop
          this.joinHub(`pxs-${sanitizedSessionId}-${this.clientId}-${++this.guestCount}`, hubPeerId);
        } else {
          console.warn('[RealtimeSync P2P] Peer error:', err.type);
        }
      });
      // Follows every fatal error. Without the broker the hub cannot accept new guests.
      hub.on('disconnected', () => {
        if (this.peer === hub) this.scheduleRetry();
      });
    } catch (e) {
      console.warn('[RealtimeSync P2P] PeerJS init failed:', e);
    }
  }

  private joinHub(peerId: string, hubPeerId: string): void {
    this.startConnectDeadline();
    const guest = new Peer(peerId, { debug: 0 });
    this.peer = guest;

    guest.on('open', () => {
      if (this.peer !== guest) return;
      this.setupPeerConnection(guest.connect(hubPeerId, { reliable: true }), guest, true);
    });
    guest.on('error', (err) => {
      console.warn('[RealtimeSync P2P] Peer error:', err.type);
      if (this.peer === guest && err.type === 'peer-unavailable') this.scheduleRetry();
    });
    guest.on('disconnected', () => {
      // An open connection to the hub works without the broker
      if (this.peer === guest && this.peerConnections.size === 0) this.scheduleRetry();
    });
  }

  private startConnectDeadline(): void {
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(this.scheduleRetry, CONNECT_TIMEOUT_MS);
  }

  private markConnected(): void {
    clearTimeout(this.retryTimer);
    this.retryCount = 0;
  }

  /** Jitter spreads the guests out. While offline, wait for the network instead of a timer. */
  private scheduleRetry = (): void => {
    clearTimeout(this.retryTimer);
    if (!navigator.onLine) {
      window.addEventListener('online', this.scheduleRetry, { once: true });
      return;
    }
    const ceiling = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** this.retryCount++);
    this.retryTimer = setTimeout(this.retry, ceiling * (0.5 + Math.random() / 2));
  };

  private retry = (): void => {
    if (!this.currentSessionId) return;
    if (this.peer?.disconnected && !this.peer.destroyed && this.peerConnections.size > 0) {
      // A hub that only lost the broker reclaims its ID and keeps its guests. If another device
      // took the ID meanwhile, `unavailable-id` turns this one into a guest.
      this.startConnectDeadline();
      this.peer.reconnect();
    } else {
      this.initP2PMesh(this.currentSessionId);
    }
  };

  /** Clears `this.peer` first, so the events that destroying it emits do not start a retry. */
  private releasePeer(): void {
    const peer = this.peer;
    this.peer = null;
    peer?.destroy();
  }

  private setupPeerConnection(conn: DataConnection, owner: Peer, isDialer: boolean): void {
    conn.on('open', () => {
      console.log('[RealtimeSync P2P] Connected to P2P peer:', conn.peer);
      this.peerConnections.set(conn.peer, conn);
      this.notifyConnectionChange();

      // A crashed or sleeping peer never says goodbye, and PeerJS watches only the ICE state, which
      // can stay `disconnected` forever
      const rtc = conn.peerConnection;
      rtc.addEventListener('connectionstatechange', () => {
        if (rtc.connectionState === 'failed') conn.close();
      });

      // Only the joiner asks. If both sides did, the crossing replies would swap their states.
      if (isDialer) {
        this.markConnected();
        conn.send(this.createMessage('REQUEST_SYNC'));
      }
    });

    conn.on('data', (data) => {
      try {
        const msg = typeof data === 'string' ? JSON.parse(data) : (data as RealtimeMessage);
        this.relay(msg, conn);
        this.handleIncomingMessage(msg, (reply) => conn.send(reply));
      } catch (e) {}
    });

    conn.on('close', () => {
      this.peerConnections.delete(conn.peer);
      this.notifyConnectionChange();
      if (isDialer && this.peer === owner) this.scheduleRetry();
    });
  }

  /**
   * Forward a guest's event to the other guests. A guest's only connection is the source, so only
   * the hub ever forwards and no loop can form. Does not depend on `seenMessageIds`: the hub may
   * already know the event from a tab in its own profile while the other guests do not.
   */
  private relay(msg: RealtimeMessage, source: DataConnection): void {
    if (msg.sessionId !== this.currentSessionId) return;
    if (msg.type === 'REQUEST_SYNC' || msg.type === 'SYNC_STATE') return;
    this.sendToPeers(msg, source);
  }

  private sendToPeers(msg: RealtimeMessage, except?: DataConnection): void {
    this.peerConnections.forEach((conn) => {
      if (conn !== except && conn.open) {
        try {
          conn.send(msg);
        } catch (e) {}
      }
    });
  }

  public getPeerCount(): number {
    return this.peerConnections.size;
  }

  public onConnectionChange(callback: () => void): void {
    this.connectionListeners.push(callback);
  }

  private notifyConnectionChange(): void {
    this.connectionListeners.forEach((cb) => cb());
  }

  public setCustomWebSocketServer(url: string | null): void {
    this.customWsUrl = url;
    if (url) {
      localStorage.setItem('pixelsprint_ws_server_url', url);
      if (this.currentSessionId) {
        this.connectWebSocket(url, this.currentSessionId);
      }
    } else {
      localStorage.removeItem('pixelsprint_ws_server_url');
      if (this.ws) {
        this.ws.close();
        this.ws = null;
      }
    }
  }

  public getCustomWebSocketServer(): string | null {
    return this.customWsUrl;
  }

  private connectWebSocket(url: string, sessionId: string): void {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
        console.warn('[RealtimeSync] Invalid WebSocket protocol:', parsed.protocol);
        return;
      }
      parsed.searchParams.set('session', sessionId);
      this.ws = new WebSocket(parsed.toString());
      this.ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as RealtimeMessage;
          this.handleIncomingMessage(msg, (reply) => this.ws?.send(JSON.stringify(reply)));
        } catch (e) {}
      };
      this.ws.onopen = () => {
        console.log('[RealtimeSync] WebSocket connected to server:', url);
        this.broadcast('REQUEST_SYNC');
      };
    } catch (e) {
      console.warn('[RealtimeSync] WebSocket connection failed:', e);
    }
  }

  private createMessage(type: RealtimeEventType, payload?: any, targetId?: string): RealtimeMessage {
    return {
      id: `${this.clientId}-${++this.messageCount}`,
      type,
      sessionId: this.currentSessionId || '',
      senderId: this.clientId,
      ...(targetId && { targetId }),
      timestamp: Date.now(),
      payload
    };
  }

  public broadcast(type: RealtimeEventType, payload?: any): void {
    if (!this.currentSessionId) return;

    const msg = this.createMessage(type, payload);

    // 1. BroadcastChannel (Cross-tab)
    if (this.channel) {
      try {
        this.channel.postMessage(msg);
      } catch (e) {}
    }

    // 2. WebRTC P2P DataChannels (Cross-Device Mobile ↔ Desktop)
    this.sendToPeers(msg);

    // 3. WebSocket (Custom Server)
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(msg));
      } catch (e) {}
    }
  }

  private handleIncomingMessage(msg: RealtimeMessage, send: (reply: RealtimeMessage) => void): void {
    if (msg.senderId === this.clientId) return;
    if (msg.sessionId !== this.currentSessionId) return;
    if (msg.targetId && msg.targetId !== this.clientId) return;

    if (msg.id) {
      if (this.seenMessageIds.has(msg.id)) return;
      this.seenMessageIds.add(msg.id);
      if (this.seenMessageIds.size > MAX_SEEN_MESSAGES) {
        this.seenMessageIds.delete(this.seenMessageIds.values().next().value!);
      }
    }

    const reply: RealtimeReply = (type, payload) => send(this.createMessage(type, payload, msg.senderId));
    this.listeners.forEach((cb) => cb(msg, reply));
  }

  public onMessage(callback: RealtimeCallback): () => void {
    this.listeners.push(callback);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== callback);
    };
  }

  public disconnect(): void {
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    clearTimeout(this.retryTimer);
    window.removeEventListener('online', this.scheduleRetry);
    this.retryCount = 0;
    this.releasePeer();
    this.currentSessionId = null;
  }

  public getClientId(): string {
    return this.clientId;
  }
}

export const realtimeSync = new RealtimeSyncEngine();
