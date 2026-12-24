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
  private isP2PConnected: boolean = false;

  // The same event can arrive over several transports, or directly and through the hub
  private messageCount: number = 0;
  private seenMessageIds: Set<string> = new Set();

  constructor() {
    this.clientId = 'client-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 6);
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
   * Each device holds one Peer, so a guest has exactly one connection.
   */
  private initP2PMesh(sessionId: string): void {
    const sanitizedSessionId = sessionId.replace(/[^a-zA-Z0-9]/g, '');
    const hubPeerId = `pxs-host-${sanitizedSessionId}`;

    try {
      const hub = new Peer(hubPeerId, { debug: 0 });
      this.peer = hub;

      hub.on('connection', (conn) => this.setupPeerConnection(conn, false));
      hub.on('error', (err) => {
        if (this.peer !== hub) return;
        if (err.type === 'unavailable-id') {
          hub.destroy();
          this.joinHub(`pxs-${sanitizedSessionId}-${this.clientId}`, hubPeerId);
        } else {
          console.warn('[RealtimeSync P2P] Peer error:', err.type);
        }
      });
    } catch (e) {
      console.warn('[RealtimeSync P2P] PeerJS init failed:', e);
    }
  }

  private joinHub(peerId: string, hubPeerId: string): void {
    const guest = new Peer(peerId, { debug: 0 });
    this.peer = guest;

    guest.on('open', () => {
      if (this.peer !== guest) return;
      this.setupPeerConnection(guest.connect(hubPeerId, { reliable: true }), true);
    });
    guest.on('error', (err) => {
      console.warn('[RealtimeSync P2P] Peer error:', err.type);
    });
  }

  private setupPeerConnection(conn: DataConnection, isDialer: boolean): void {
    conn.on('open', () => {
      console.log('[RealtimeSync P2P] Connected to P2P peer:', conn.peer);
      this.peerConnections.set(conn.peer, conn);
      this.isP2PConnected = true;
      this.updateP2PStatusBadge();

      // Only the joiner asks. If both sides did, the crossing replies would swap their states.
      if (isDialer) {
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
      this.isP2PConnected = this.peerConnections.size > 0;
      this.updateP2PStatusBadge();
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

  private updateP2PStatusBadge(): void {
    const badge = document.getElementById('network-status-badge');
    if (!badge) return;
    if (this.peerConnections.size > 0) {
      badge.textContent = `🟢 P2P SYNC (${this.peerConnections.size + 1} Cihaz)`;
      badge.className = 'network-badge online';
      badge.title = `${this.peerConnections.size + 1} cihaz WebRTC P2P ile anlık senkronize.`;
    }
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
    this.peerConnections.forEach((conn) => conn.close());
    this.peerConnections.clear();
    if (this.peer) {
      this.peer.destroy();
      this.peer = null;
    }
    this.isP2PConnected = false;
    this.currentSessionId = null;
  }

  public getClientId(): string {
    return this.clientId;
  }
}

export const realtimeSync = new RealtimeSyncEngine();
