/**
 * PixelSprint Type Definitions
 */

export type RetroCategory = 'went_well' | 'improvement' | 'action';

export interface RetroCard {
  id: string;
  category: RetroCategory;
  text: string;
  upvotes: number;
  downvotes: number;
  likes?: number;
  timestamp: string;
  author: string;
}

export interface RetroSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  cardCount?: number;
  isHost?: boolean;
  cardsRevealed?: boolean;
}

export type UserRole = 'host' | 'guest';

export interface CategoryConfig {
  key: RetroCategory;
  title: string;
}

export type StateChangeListener = (cards: RetroCard[]) => void;

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface RetroTimerState {
  durationSeconds: number;
  remainingSeconds: number;
  isRunning: boolean;
  isExpired: boolean;
  startedAt?: number;
}

export type RealtimeEventType =
  | 'ADD_CARD'
  | 'UPVOTE_CARD'
  | 'DOWNVOTE_CARD'
  | 'MOVE_CARD'
  | 'DELETE_CARD'
  | 'CLEAR_CARDS'
  | 'TOGGLE_REVEAL_CARDS'
  | 'UPDATE_TIMER'
  | 'SYNC_STATE'
  | 'REQUEST_SYNC';

export interface RealtimeMessage {
  id?: string; // Absent on messages from clients older than the relay
  type: RealtimeEventType;
  sessionId: string;
  senderId: string;
  targetId?: string; // Set on replies; every other client ignores the message
  timestamp: number;
  payload?: any;
}

export type Language = 'tr' | 'en' | 'fr';
export type ThemeMode = 'light' | 'dark';

export type AiAnalysisType = 'summary' | 'action_plan' | 'root_cause' | 'sentiment' | 'jira';
export type AiRole = 'agile_coach' | 'scrum_master' | 'executive' | 'peer';
