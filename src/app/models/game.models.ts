export const BOARD_ROWS = 15;
export const BOARD_COLS = 19;
export const HUMAN_PLAYER = 1;
export const BOT_PLAYER = 2;

export type CellValue = 0 | typeof HUMAN_PLAYER | typeof BOT_PLAYER;
export type Player = typeof HUMAN_PLAYER | typeof BOT_PLAYER;
export type FirstPlayer = 'human' | 'bot';

export interface Move {
  row: number;
  col: number;
}

export type GameStatus = 'idle' | 'playing' | 'human-win' | 'bot-win' | 'draw';

export interface GameState {
  board: CellValue[][];
  currentTurn: Player;
  status: GameStatus;
  firstPlayer: FirstPlayer;
  moveCount: number;
  winner: Player | null;
  lastMove: Move | null;
  message: string;
  isBotThinking: boolean;
}

