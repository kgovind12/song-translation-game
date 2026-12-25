export type RoundStatus =
  | "idle"
  | "loading"
  | "ready"
  | "buzzed"
  | "solved"
  | "error";

export interface RoomSnapshot {
  code: string;
  status: "lobby" | "playing";
  fromLang: string | null;
  toLang: string | null;
  players: Array<{
    id: string;
    name: string;
    online: boolean;
    score: number;
  }>;
  round: {
    status: RoundStatus;
    buzzedPlayerId: string | null;
    buzzedPlayerName: string | null;
    solvedByPlayerId: string | null;
    solvedByName: string | null;
  };
}

export interface SongData {
  artist: string;
  track: string;
  translated: string;
}

export interface SocketReply {
  ok: boolean;
  error?: string;
  snapshot?: RoomSnapshot;
  playerId?: string;
  hostToken?: string;
  song?: SongData | null;
  correct?: boolean;
  correctedAnswer?: string;
}
