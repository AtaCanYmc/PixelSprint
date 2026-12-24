/**
 * PixelSprint Core State Store (TypeScript)
 * Handles Retro Sessions, Per-Session Cards, Per-Device Vote Locking, and Real-time Synchronization
 */

import {
  RetroCard,
  RetroCategory,
  RetroSession,
  StateChangeListener,
  RealtimeMessage,
  RetroTimerState
} from '../types';
import { STORAGE_KEYS, INITIAL_DEMO_CARDS, DEMO_ID_PREFIX, SHARED_DEMO_ID } from '../utils/constants';
import { generateAnonymousCodename, generateSessionId, getCurrentTimeString } from '../utils/helpers';
import { audioSynth } from './audio';
import { realtimeSync, RealtimeReply } from './sync';

import { i18n } from '../i18n';

export type UserVoteState = 'up' | 'down' | null;

const VALID_CATEGORIES: readonly RetroCategory[] = ['went_well', 'improvement', 'action'];
const MAX_CARDS_PER_SESSION = 500;
const MAX_CARD_TEXT_LEN = 2000;
const MAX_AUTHOR_LEN = 64;
const MAX_ID_LEN = 80;
const MAX_DELETED_IDS = 1000;

function sanitizeIncomingCard(raw: unknown): RetroCard | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj['id'] !== 'string' || !obj['id'] || obj['id'].length > MAX_ID_LEN) return null;
  const cat = obj['category'] as RetroCategory;
  if (!VALID_CATEGORIES.includes(cat)) return null;
  if (typeof obj['text'] !== 'string') return null;
  const author = typeof obj['author'] === 'string' && obj['author'] ? obj['author'].slice(0, MAX_AUTHOR_LEN) : 'Anon';
  const timestamp =
    typeof obj['timestamp'] === 'string' && obj['timestamp'] ? obj['timestamp'].slice(0, 32) : getCurrentTimeString();
  const upvotes =
    typeof obj['upvotes'] === 'number' && Number.isFinite(obj['upvotes'])
      ? Math.max(0, Math.min(10000, Math.floor(obj['upvotes'])))
      : 0;
  const downvotes =
    typeof obj['downvotes'] === 'number' && Number.isFinite(obj['downvotes'])
      ? Math.max(0, Math.min(10000, Math.floor(obj['downvotes'])))
      : 0;
  return {
    id: obj['id'],
    category: cat,
    text: obj['text'].slice(0, MAX_CARD_TEXT_LEN),
    upvotes,
    downvotes,
    timestamp,
    author
  };
}

function sanitizeIncomingTimer(raw: unknown): RetroTimerState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const dur =
    typeof obj['durationSeconds'] === 'number' && Number.isFinite(obj['durationSeconds'])
      ? Math.max(1, Math.min(86400, Math.floor(obj['durationSeconds'])))
      : 300;
  const rem =
    typeof obj['remainingSeconds'] === 'number' && Number.isFinite(obj['remainingSeconds'])
      ? Math.max(0, Math.min(86400, Math.floor(obj['remainingSeconds'])))
      : 0;
  return {
    durationSeconds: dur,
    remainingSeconds: rem,
    isRunning: Boolean(obj['isRunning']),
    isExpired: Boolean(obj['isExpired'])
  };
}

class RetroStore {
  private sessions: RetroSession[] = [];
  private activeSessionId: string | null = null;
  private cards: RetroCard[] = [];
  private deletedCardIds: Set<string> = new Set();
  private userVotes: Record<string, UserVoteState> = {};
  private cardsRevealedMap: Record<string, boolean> = {};
  private timerMap: Record<string, RetroTimerState> = {};
  private timerTicker: number | null = null;
  private hostedSessionIds: string[] = [];
  private showButtonLabels: boolean = false;
  private listeners: StateChangeListener[] = [];

  public init(): void {
    this.migrateSharedDemo();
    this.loadHostedSessions();
    this.loadCardsRevealed();
    this.loadTimerState();
    this.loadShowButtonLabels();
    this.loadSessions();
    this.loadUserVotes();
    this.setupRealtimeListeners();
    this.checkUrlHash();

    window.addEventListener('hashchange', () => {
      this.checkUrlHash();
    });
  }

  /** Move data saved under the shared demo ID to an ID of this visitor's own. */
  private migrateSharedDemo(): void {
    const read = <T>(key: string, fallback: T): T => {
      try {
        return (JSON.parse(localStorage.getItem(key) || 'null') as T) ?? fallback;
      } catch (e) {
        return fallback;
      }
    };

    const sessions = read<RetroSession[]>(STORAGE_KEYS.SESSIONS, []);
    const demo = sessions.find((s) => s.id === SHARED_DEMO_ID);
    if (!demo) return;
    demo.id = generateSessionId(DEMO_ID_PREFIX);

    const prefixes = [STORAGE_KEYS.CARDS_PREFIX, STORAGE_KEYS.DELETED_PREFIX];
    prefixes.forEach((prefix) => {
      const saved = localStorage.getItem(prefix + SHARED_DEMO_ID);
      if (saved !== null) localStorage.setItem(prefix + demo.id, saved);
    });

    ['pixelsprint_cards_revealed', 'pixelsprint_timer_state'].forEach((key) => {
      const map = read<Record<string, unknown>>(key, {});
      if (SHARED_DEMO_ID in map) {
        map[demo.id] = map[SHARED_DEMO_ID];
        localStorage.setItem(key, JSON.stringify(map));
      }
    });

    // Nobody else knows the new ID, so this visitor is its host even if they had joined as a guest
    const hosted = read<string[]>('pixelsprint_hosted_sessions', []).filter((id) => id !== SHARED_DEMO_ID);
    localStorage.setItem('pixelsprint_hosted_sessions', JSON.stringify([...hosted, demo.id]));

    // The old copies go last, so an interrupted migration can run again
    localStorage.setItem(STORAGE_KEYS.SESSIONS, JSON.stringify(sessions));
    prefixes.forEach((prefix) => localStorage.removeItem(prefix + SHARED_DEMO_ID));
  }

  private loadTimerState(): void {
    const saved = localStorage.getItem('pixelsprint_timer_state');
    if (saved) {
      try {
        this.timerMap = JSON.parse(saved) as Record<string, RetroTimerState>;
      } catch (e) {
        this.timerMap = {};
      }
    }
  }

  private saveTimerState(): void {
    localStorage.setItem('pixelsprint_timer_state', JSON.stringify(this.timerMap));
  }

  public getTimerState(sessionId?: string): RetroTimerState | null {
    const sid = sessionId || this.activeSessionId;
    if (!sid) return null;
    return this.timerMap[sid] || null;
  }

  public isTimerExpired(sessionId?: string): boolean {
    const state = this.getTimerState(sessionId);
    return state ? state.isExpired : false;
  }

  public setTimer(minutes: number): void {
    if (!this.activeSessionId || !this.isCurrentSessionHost()) return;
    const seconds = Math.max(1, minutes * 60);
    const timerState: RetroTimerState = {
      durationSeconds: seconds,
      remainingSeconds: seconds,
      isRunning: true,
      isExpired: false,
      startedAt: Date.now()
    };
    this.timerMap[this.activeSessionId] = timerState;
    this.saveTimerState();
    this.startTicker();
    realtimeSync.broadcast('UPDATE_TIMER', { timerState });
    this.notify();
  }

  public pauseTimer(): void {
    if (!this.activeSessionId || !this.isCurrentSessionHost()) return;
    const timerState = this.getTimerState();
    if (timerState && timerState.isRunning) {
      timerState.isRunning = false;
      this.timerMap[this.activeSessionId] = timerState;
      this.saveTimerState();
      this.stopTicker();
      realtimeSync.broadcast('UPDATE_TIMER', { timerState });
      this.notify();
    }
  }

  public resumeTimer(): void {
    if (!this.activeSessionId || !this.isCurrentSessionHost()) return;
    const timerState = this.getTimerState();
    if (timerState && !timerState.isRunning && !timerState.isExpired && timerState.remainingSeconds > 0) {
      timerState.isRunning = true;
      this.timerMap[this.activeSessionId] = timerState;
      this.saveTimerState();
      this.startTicker();
      realtimeSync.broadcast('UPDATE_TIMER', { timerState });
      this.notify();
    }
  }

  public extendTimer(minutesToAdd: number): void {
    if (!this.activeSessionId || !this.isCurrentSessionHost()) return;
    const addSec = minutesToAdd * 60;
    const timerState = this.getTimerState();
    if (timerState) {
      timerState.durationSeconds += addSec;
      timerState.remainingSeconds += addSec;
      timerState.isExpired = false;
      timerState.isRunning = true;
      this.timerMap[this.activeSessionId] = timerState;
      this.saveTimerState();
      this.startTicker();
      realtimeSync.broadcast('UPDATE_TIMER', { timerState });
      this.notify();
    } else {
      this.setTimer(minutesToAdd);
    }
  }

  public resetTimer(): void {
    if (!this.activeSessionId || !this.isCurrentSessionHost()) return;
    if (this.activeSessionId && this.timerMap[this.activeSessionId]) {
      delete this.timerMap[this.activeSessionId];
      this.saveTimerState();
      this.stopTicker();
      realtimeSync.broadcast('UPDATE_TIMER', { timerState: null });
      this.notify();
    }
  }

  private startTicker(): void {
    this.stopTicker();
    this.timerTicker = window.setInterval(() => {
      if (!this.activeSessionId) {
        this.stopTicker();
        return;
      }
      const state = this.getTimerState();
      if (!state || !state.isRunning) {
        this.stopTicker();
        return;
      }

      if (state.remainingSeconds > 1) {
        state.remainingSeconds -= 1;
        this.timerMap[this.activeSessionId] = state;
        this.saveTimerState();
        this.notify();
      } else {
        state.remainingSeconds = 0;
        state.isRunning = false;
        state.isExpired = true;
        this.timerMap[this.activeSessionId] = state;
        this.saveTimerState();
        this.stopTicker();
        audioSynth.playSuccess();
        realtimeSync.broadcast('UPDATE_TIMER', { timerState: state });
        this.notify();
      }
    }, 1000);
  }

  private stopTicker(): void {
    if (this.timerTicker !== null) {
      clearInterval(this.timerTicker);
      this.timerTicker = null;
    }
  }

  private loadShowButtonLabels(): void {
    const saved = localStorage.getItem('pixelsprint_show_button_labels');
    this.showButtonLabels = saved === 'true';
  }

  public isShowButtonLabels(): boolean {
    return this.showButtonLabels;
  }

  public toggleButtonLabels(): boolean {
    this.showButtonLabels = !this.showButtonLabels;
    localStorage.setItem('pixelsprint_show_button_labels', String(this.showButtonLabels));
    this.notify();
    return this.showButtonLabels;
  }

  private loadCardsRevealed(): void {
    const saved = localStorage.getItem('pixelsprint_cards_revealed');
    if (saved) {
      try {
        this.cardsRevealedMap = JSON.parse(saved) as Record<string, boolean>;
      } catch (e) {
        this.cardsRevealedMap = {};
      }
    } else {
      this.cardsRevealedMap = {};
    }
  }

  private saveCardsRevealed(): void {
    localStorage.setItem('pixelsprint_cards_revealed', JSON.stringify(this.cardsRevealedMap));
  }

  public isCardsRevealed(sessionId?: string): boolean {
    const id = sessionId || this.activeSessionId;
    if (!id) return false;
    return this.cardsRevealedMap[id] ?? false;
  }

  public toggleCardsRevealed(): boolean {
    if (!this.isCurrentSessionHost() || !this.activeSessionId) return this.isCardsRevealed();
    const current = this.isCardsRevealed();
    const nextState = !current;
    this.cardsRevealedMap[this.activeSessionId] = nextState;
    this.saveCardsRevealed();
    realtimeSync.broadcast('TOGGLE_REVEAL_CARDS', { revealed: nextState });
    this.notify();
    return nextState;
  }

  private loadHostedSessions(): void {
    const saved = localStorage.getItem('pixelsprint_hosted_sessions');
    if (saved) {
      try {
        this.hostedSessionIds = JSON.parse(saved) as string[];
      } catch (e) {
        this.hostedSessionIds = [];
      }
    }
  }

  private saveHostedSessions(): void {
    localStorage.setItem('pixelsprint_hosted_sessions', JSON.stringify(this.hostedSessionIds));
  }

  public isHost(sessionId?: string): boolean {
    const targetId = sessionId || this.activeSessionId;
    if (!targetId) return false;
    return this.hostedSessionIds.includes(targetId);
  }

  public isCurrentSessionHost(): boolean {
    return this.isHost(this.activeSessionId || undefined);
  }

  private loadUserVotes(): void {
    const saved = localStorage.getItem('pixelsprint_user_votes');
    if (saved) {
      try {
        this.userVotes = JSON.parse(saved) as Record<string, UserVoteState>;
      } catch (e) {
        this.userVotes = {};
      }
    } else {
      this.userVotes = {};
    }
  }

  private saveUserVotes(): void {
    localStorage.setItem('pixelsprint_user_votes', JSON.stringify(this.userVotes));
  }

  public getUserVote(cardId: string): UserVoteState {
    return this.userVotes[cardId] || null;
  }

  private setupRealtimeListeners(): void {
    realtimeSync.onMessage((msg: RealtimeMessage, reply: RealtimeReply) => {
      switch (msg.type) {
        case 'ADD_CARD': {
          const validCard = sanitizeIncomingCard(msg.payload);
          if (
            validCard &&
            !this.deletedCardIds.has(validCard.id) &&
            this.cards.length < MAX_CARDS_PER_SESSION &&
            !this.cards.some((c) => c.id === validCard.id)
          ) {
            this.cards.unshift(validCard);
            this.saveCardsForActiveSession();
            audioSynth.playSuccess();
          }
          break;
        }

        case 'UPVOTE_CARD':
        case 'DOWNVOTE_CARD':
          if (typeof msg.payload?.id === 'string') {
            const card = this.cards.find((c) => c.id === msg.payload.id);
            if (card) {
              if (typeof msg.payload.upvotes === 'number' && Number.isFinite(msg.payload.upvotes)) {
                card.upvotes = Math.max(0, Math.min(10000, Math.floor(msg.payload.upvotes)));
              }
              if (typeof msg.payload.downvotes === 'number' && Number.isFinite(msg.payload.downvotes)) {
                card.downvotes = Math.max(0, Math.min(10000, Math.floor(msg.payload.downvotes)));
              }
              this.saveCardsForActiveSession();
              if (msg.type === 'UPVOTE_CARD') audioSynth.playUpvote();
              else audioSynth.playDownvote();
            }
          }
          break;

        case 'MOVE_CARD':
          if (typeof msg.payload?.id === 'string' && VALID_CATEGORIES.includes(msg.payload?.category)) {
            const card = this.cards.find((c) => c.id === msg.payload.id);
            if (card) {
              card.category = msg.payload.category as RetroCategory;
              this.saveCardsForActiveSession();
              audioSynth.playClick();
            }
          }
          break;

        case 'DELETE_CARD': {
          this.rememberDeleted(msg.payload?.ids ?? [msg.payload?.id]);
          const removed = this.cards.filter((c) => this.deletedCardIds.has(c.id));
          if (removed.length > 0) {
            this.cards = this.cards.filter((c) => !this.deletedCardIds.has(c.id));
            removed.forEach((c) => delete this.userVotes[c.id]);
            this.saveUserVotes();
            this.saveCardsForActiveSession();
            audioSynth.playDelete();
          }
          break;
        }

        case 'CLEAR_CARDS':
          this.rememberDeleted(this.cards.map((c) => c.id));
          this.cards = [];
          this.userVotes = {};
          this.saveUserVotes();
          this.saveCardsForActiveSession();
          audioSynth.playDelete();
          break;

        case 'TOGGLE_REVEAL_CARDS':
          if (msg.payload?.revealed !== undefined && this.activeSessionId) {
            this.cardsRevealedMap[this.activeSessionId] = !!msg.payload.revealed;
            this.saveCardsRevealed();
            audioSynth.playClick();
            this.notify();
          }
          break;

        case 'UPDATE_TIMER':
          if (this.activeSessionId) {
            const validTimer = sanitizeIncomingTimer(msg.payload?.timerState);
            if (validTimer) {
              this.timerMap[this.activeSessionId] = validTimer;
            } else {
              delete this.timerMap[this.activeSessionId];
            }
            this.saveTimerState();
            this.notify();
          }
          break;

        case 'REQUEST_SYNC':
          reply('SYNC_STATE', {
            cards: this.cards,
            deletedIds: [...this.deletedCardIds],
            revealed: this.isCardsRevealed(),
            timerState: this.getTimerState()
          });
          break;

        case 'SYNC_STATE':
          if (msg.payload) {
            const rawList = Array.isArray(msg.payload)
              ? msg.payload
              : Array.isArray(msg.payload.cards)
                ? msg.payload.cards
                : null;
            if (rawList) {
              this.rememberDeleted(msg.payload.deletedIds);
              this.mergeCards(
                rawList
                  .slice(0, MAX_CARDS_PER_SESSION)
                  .map((item: unknown) => sanitizeIncomingCard(item))
                  .filter((c: RetroCard | null): c is RetroCard => c !== null),
                Array.isArray(msg.payload.deletedIds) ? msg.payload.deletedIds : []
              );

              if (!Array.isArray(msg.payload)) {
                if (msg.payload.revealed !== undefined && this.activeSessionId) {
                  this.cardsRevealedMap[this.activeSessionId] = !!msg.payload.revealed;
                  this.saveCardsRevealed();
                }
                if (msg.payload.timerState !== undefined && this.activeSessionId) {
                  const validTimer = sanitizeIncomingTimer(msg.payload.timerState);
                  if (validTimer) {
                    this.timerMap[this.activeSessionId] = validTimer;
                  } else {
                    delete this.timerMap[this.activeSessionId];
                  }
                  this.saveTimerState();
                }
              }
              this.saveCardsForActiveSession();
            }
          }
          break;
      }
    });
  }

  /**
   * Merge a peer's board into ours. The peer wins for cards both sides have. Cards and deletions
   * the peer has not seen are kept and sent on, so a connect never loses or revives a card.
   */
  private mergeCards(incoming: RetroCard[], peerDeletedIds: unknown[]): void {
    const incomingIds = new Set(incoming.map((c) => c.id));
    const kept = incoming.filter((c) => !this.deletedCardIds.has(c.id));
    const localOnly = this.cards
      .filter((c) => !incomingIds.has(c.id) && !this.deletedCardIds.has(c.id))
      .slice(0, MAX_CARDS_PER_SESSION - kept.length);
    this.cards = [...localOnly, ...kept];

    const knownToPeer = new Set(peerDeletedIds);
    const unseenDeletions = [...this.deletedCardIds].filter((id) => !knownToPeer.has(id));
    if (unseenDeletions.length > 0) {
      realtimeSync.broadcast('DELETE_CARD', { ids: unseenDeletions });
    }
    // Receivers prepend each card, so send the oldest first to end up in the same order
    localOnly.reverse().forEach((c) => realtimeSync.broadcast('ADD_CARD', c));
  }

  private rememberDeleted(ids: unknown): void {
    if (!this.activeSessionId || !Array.isArray(ids)) return;
    ids
      .slice(-MAX_DELETED_IDS)
      .filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= MAX_ID_LEN)
      .forEach((id) => this.deletedCardIds.add(id));
    this.deletedCardIds = new Set([...this.deletedCardIds].slice(-MAX_DELETED_IDS));
    localStorage.setItem(STORAGE_KEYS.DELETED_PREFIX + this.activeSessionId, JSON.stringify([...this.deletedCardIds]));
  }

  private loadDeletedCardIds(): void {
    this.deletedCardIds = new Set();
    const saved = localStorage.getItem(STORAGE_KEYS.DELETED_PREFIX + this.activeSessionId);
    if (saved) {
      try {
        this.deletedCardIds = new Set(JSON.parse(saved) as string[]);
      } catch (e) {}
    }
  }

  private checkUrlHash(): void {
    const hash = window.location.hash;
    const match = hash.match(/#session=([a-zA-Z0-9_-]+)/);
    if (match && match[1]) {
      this.setActiveSession(match[1]);
    } else {
      this.activeSessionId = null;
      this.cards = [];
      realtimeSync.disconnect();
      this.notify();
    }
  }

  public loadSessions(): void {
    const saved = localStorage.getItem(STORAGE_KEYS.SESSIONS);
    if (saved) {
      try {
        this.sessions = JSON.parse(saved) as RetroSession[];
      } catch (e) {
        this.sessions = [];
      }
    } else {
      const demoSession: RetroSession = {
        id: generateSessionId(DEMO_ID_PREFIX),
        title: 'Demo Sprint Retrospective',
        createdAt: new Date().toLocaleDateString(),
        updatedAt: getCurrentTimeString(),
        cardCount: INITIAL_DEMO_CARDS.length
      };
      this.sessions = [demoSession];
      localStorage.setItem(STORAGE_KEYS.SESSIONS, JSON.stringify(this.sessions));
      this.hostedSessionIds.unshift(demoSession.id);
      this.saveHostedSessions();
      // Votes are stored per card ID, so another visitor's demo must not reuse these card IDs
      const demoCards = INITIAL_DEMO_CARDS.map((c) => ({ ...c, id: `${c.id}-${demoSession.id}` }));
      localStorage.setItem(STORAGE_KEYS.CARDS_PREFIX + demoSession.id, JSON.stringify(demoCards));
    }
  }

  public saveSessions(): void {
    localStorage.setItem(STORAGE_KEYS.SESSIONS, JSON.stringify(this.sessions));
  }

  public createSession(title: string): RetroSession {
    const cleanTitle = title.trim() || 'Sprint Retrospective';
    const id = generateSessionId();
    const newSession: RetroSession = {
      id,
      title: cleanTitle,
      createdAt: new Date().toLocaleDateString(),
      updatedAt: getCurrentTimeString(),
      cardCount: 0
    };

    if (!this.hostedSessionIds.includes(id)) {
      this.hostedSessionIds.unshift(id);
      this.saveHostedSessions();
    }

    this.sessions.unshift(newSession);
    this.saveSessions();
    this.setActiveSession(id);
    return newSession;
  }

  public setActiveSession(rawSessionId: string): void {
    let sessionId = rawSessionId
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, MAX_ID_LEN);
    if (!sessionId) return;
    if (sessionId === SHARED_DEMO_ID) {
      // Old links and typed IDs lead to this visitor's own demo, or to the dashboard once it is deleted
      const ownDemo = this.sessions.find((s) => s.id.startsWith(`${DEMO_ID_PREFIX}-`) && this.isHost(s.id));
      if (!ownDemo) {
        this.exitSession();
        return;
      }
      sessionId = ownDemo.id;
    }
    let session = this.sessions.find((s) => s.id === sessionId);
    if (!session) {
      session = {
        id: sessionId,
        title: `Retro Board (${sessionId})`,
        createdAt: new Date().toLocaleDateString(),
        updatedAt: getCurrentTimeString(),
        cardCount: 0
      };
      this.sessions.unshift(session);
      this.saveSessions();
    }

    this.activeSessionId = sessionId;
    window.location.hash = `session=${sessionId}`;
    realtimeSync.init(sessionId);
    this.loadCardsForActiveSession();
  }

  public exitSession(): void {
    this.activeSessionId = null;
    window.location.hash = '';
    this.cards = [];
    realtimeSync.disconnect();
    this.notify();
  }

  public deleteSession(sessionId: string): void {
    if (!this.isHost(sessionId)) return;
    this.sessions = this.sessions.filter((s) => s.id !== sessionId);
    this.hostedSessionIds = this.hostedSessionIds.filter((id) => id !== sessionId);
    this.saveHostedSessions();
    localStorage.removeItem(STORAGE_KEYS.CARDS_PREFIX + sessionId);
    localStorage.removeItem(STORAGE_KEYS.DELETED_PREFIX + sessionId);
    this.saveSessions();

    if (this.activeSessionId === sessionId) {
      this.exitSession();
    } else {
      this.notify();
    }
  }

  private loadCardsForActiveSession(): void {
    if (!this.activeSessionId) {
      this.cards = [];
      this.notify();
      return;
    }

    this.loadDeletedCardIds();
    const saved = localStorage.getItem(STORAGE_KEYS.CARDS_PREFIX + this.activeSessionId);
    if (saved) {
      try {
        const rawCards = JSON.parse(saved) as RetroCard[];
        this.cards = rawCards.map((c) => ({
          ...c,
          upvotes: c.upvotes !== undefined ? c.upvotes : c.likes || 0,
          downvotes: c.downvotes !== undefined ? c.downvotes : 0
        }));
      } catch (e) {
        this.cards = [];
      }
    } else {
      this.cards = [];
    }

    this.updateActiveSessionCardCount();
    this.notify();
  }

  private saveCardsForActiveSession(): void {
    if (!this.activeSessionId) return;
    localStorage.setItem(STORAGE_KEYS.CARDS_PREFIX + this.activeSessionId, JSON.stringify(this.cards));
    this.updateActiveSessionCardCount();
    this.notify();
  }

  private updateActiveSessionCardCount(): void {
    if (!this.activeSessionId) return;
    const session = this.sessions.find((s) => s.id === this.activeSessionId);
    if (session) {
      session.cardCount = this.cards.length;
      session.updatedAt = getCurrentTimeString();
      this.saveSessions();
    }
  }

  public subscribe(listener: StateChangeListener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener(this.cards));
  }

  public addCard(category: RetroCategory, text: string): RetroCard | null {
    if (!this.activeSessionId) return null;

    if (this.isTimerExpired() && !this.isCurrentSessionHost()) {
      alert(i18n.t('timerExpiredAlert'));
      return null;
    }

    const newCard: RetroCard = {
      id: 'card-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
      category: category,
      text: text.trim(),
      upvotes: 0,
      downvotes: 0,
      timestamp: getCurrentTimeString(),
      author: generateAnonymousCodename()
    };
    this.cards.unshift(newCard);
    this.saveCardsForActiveSession();
    realtimeSync.broadcast('ADD_CARD', newCard);
    return newCard;
  }

  public upvoteCard(id: string): void {
    const card = this.cards.find((c) => c.id === id);
    if (!card) return;

    const currentVote = this.getUserVote(id);

    if (currentVote === 'up') {
      // Untoggle upvote
      card.upvotes = Math.max(0, (card.upvotes || 0) - 1);
      delete this.userVotes[id];
    } else if (currentVote === 'down') {
      // Switch from downvote to upvote
      card.downvotes = Math.max(0, (card.downvotes || 0) - 1);
      card.upvotes = (card.upvotes || 0) + 1;
      this.userVotes[id] = 'up';
    } else {
      // New upvote
      card.upvotes = (card.upvotes || 0) + 1;
      this.userVotes[id] = 'up';
    }

    this.saveUserVotes();
    this.saveCardsForActiveSession();
    realtimeSync.broadcast('UPVOTE_CARD', { id, upvotes: card.upvotes, downvotes: card.downvotes });
  }

  public downvoteCard(id: string): void {
    const card = this.cards.find((c) => c.id === id);
    if (!card) return;

    const currentVote = this.getUserVote(id);

    if (currentVote === 'down') {
      // Untoggle downvote
      card.downvotes = Math.max(0, (card.downvotes || 0) - 1);
      delete this.userVotes[id];
    } else if (currentVote === 'up') {
      // Switch from upvote to downvote
      card.upvotes = Math.max(0, (card.upvotes || 0) - 1);
      card.downvotes = (card.downvotes || 0) + 1;
      this.userVotes[id] = 'down';
    } else {
      // New downvote
      card.downvotes = (card.downvotes || 0) + 1;
      this.userVotes[id] = 'down';
    }

    this.saveUserVotes();
    this.saveCardsForActiveSession();
    realtimeSync.broadcast('DOWNVOTE_CARD', { id, upvotes: card.upvotes, downvotes: card.downvotes });
  }

  public moveCard(id: string, targetCategory: RetroCategory): void {
    if (!this.isCurrentSessionHost()) return;
    const card = this.cards.find((c) => c.id === id);
    if (card) {
      card.category = targetCategory;
      this.saveCardsForActiveSession();
      realtimeSync.broadcast('MOVE_CARD', { id, category: targetCategory });
    }
  }

  public deleteCard(id: string): void {
    if (!this.isCurrentSessionHost()) return;
    this.rememberDeleted([id]);
    this.cards = this.cards.filter((c) => c.id !== id);
    delete this.userVotes[id];
    this.saveUserVotes();
    this.saveCardsForActiveSession();
    realtimeSync.broadcast('DELETE_CARD', { id });
  }

  public clearAll(): void {
    if (!this.isCurrentSessionHost()) return;
    this.rememberDeleted(this.cards.map((c) => c.id));
    this.cards = [];
    this.userVotes = {};
    this.saveUserVotes();
    this.saveCardsForActiveSession();
    realtimeSync.broadcast('CLEAR_CARDS');
  }

  public getCards(): RetroCard[] {
    return [...this.cards];
  }

  public getSessions(): RetroSession[] {
    return [...this.sessions];
  }

  public getActiveSession(): RetroSession | null {
    if (!this.activeSessionId) return null;
    return this.sessions.find((s) => s.id === this.activeSessionId) || null;
  }

  public getActiveSessionId(): string | null {
    return this.activeSessionId;
  }
}

export const store = new RetroStore();
