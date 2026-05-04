import { Injectable, computed, signal } from '@angular/core';
import {
  BOARD_COLS,
  BOARD_ROWS,
  BOT_PLAYER,
  CellValue,
  FirstPlayer,
  GameState,
  HUMAN_PLAYER,
  Move,
  Player
} from '../models/game.models';
import { BotService } from './bot.service';

@Injectable({
  providedIn: 'root'
})
export class GameService {
  readonly rows = BOARD_ROWS;
  readonly cols = BOARD_COLS;

  private readonly directions: ReadonlyArray<readonly [number, number]> = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1]
  ];

  private readonly stateSignal = signal<GameState>(this.createInitialState('human'));
  private botTurnId = 0;

  readonly state = this.stateSignal.asReadonly();
  readonly board = computed(() => this.state().board);
  readonly canHumanPlay = computed(
    () => this.state().status === 'playing' && this.state().currentTurn === HUMAN_PLAYER
  );

  constructor(private readonly botService: BotService) {
    this.startGame('human');
  }

  startGame(firstPlayer: FirstPlayer): void {
    this.botTurnId++;
    this.stateSignal.set(this.createInitialState(firstPlayer));

    const firstMoveOwner = firstPlayer === 'human' ? HUMAN_PLAYER : BOT_PLAYER;
    this.placeMove(this.centerMove(), firstMoveOwner);

    if (firstPlayer === 'human' && this.state().status === 'playing') {
      this.playBotMove();
      return;
    }

    if (firstPlayer === 'bot') {
      this.patchState({
        currentTurn: HUMAN_PLAYER,
        message: 'Bot opened at center. Your turn.'
      });
    }
  }

  playHumanMove(row: number, col: number): void {
    if (!this.canHumanPlay() || !this.isInside(row, col) || this.board()[row][col] !== 0) {
      return;
    }

    this.placeMove({ row, col }, HUMAN_PLAYER);

    if (this.state().status === 'playing') {
      this.playBotMove();
    }
  }

  checkWin(board: CellValue[][], move: Move, player: Player): boolean {
    const opponent = player === HUMAN_PLAYER ? BOT_PLAYER : HUMAN_PLAYER;

    for (const [dr, dc] of this.directions) {
      const forward = this.countDirection(board, move, dr, dc, player);
      const backward = this.countDirection(board, move, -dr, -dc, player);
      const total = 1 + forward.count + backward.count;

      // Five or more only fails when the two outside ends are both opponent pieces.
      if (total >= 5 && !(forward.blockedBy === opponent && backward.blockedBy === opponent)) {
        return true;
      }
    }

    return false;
  }

  private async playBotMove(): Promise<void> {
    const turnId = ++this.botTurnId;

    this.patchState({
      currentTurn: BOT_PLAYER,
      isBotThinking: true,
      message: 'Bot is thinking...'
    });

    const boardCopy = this.cloneBoard(this.board());
    const botMove = await this.botService.getBestMove(boardCopy);

    if (
      turnId !== this.botTurnId ||
      this.state().status !== 'playing' ||
      this.state().currentTurn !== BOT_PLAYER
    ) {
      return;
    }

    this.placeMove(this.getLegalBotMove(botMove), BOT_PLAYER);
  }

  private placeMove(move: Move, player: Player): void {
    const board = this.cloneBoard(this.board());

    if (!this.isInside(move.row, move.col) || board[move.row][move.col] !== 0) {
      return;
    }

    board[move.row][move.col] = player;

    const moveCount = this.state().moveCount + 1;
    const hasWinner = this.checkWin(board, move, player);
    const isDraw = !hasWinner && moveCount === BOARD_ROWS * BOARD_COLS;
    const nextTurn = player === HUMAN_PLAYER ? BOT_PLAYER : HUMAN_PLAYER;

    this.stateSignal.set({
      ...this.state(),
      board,
      currentTurn: nextTurn,
      moveCount,
      lastMove: move,
      winner: hasWinner ? player : null,
      status: hasWinner ? (player === HUMAN_PLAYER ? 'human-win' : 'bot-win') : isDraw ? 'draw' : 'playing',
      isBotThinking: false,
      message: this.getMessage(hasWinner, isDraw, player, nextTurn)
    });
  }

  private getMessage(
    hasWinner: boolean,
    isDraw: boolean,
    player: Player,
    nextTurn: Player
  ): string {
    if (hasWinner) {
      return player === HUMAN_PLAYER ? 'Human wins.' : 'Bot wins.';
    }

    if (isDraw) {
      return 'The board is full. Draw game.';
    }

    return nextTurn === HUMAN_PLAYER ? 'Your turn.' : 'Bot turn.';
  }

  private createInitialState(firstPlayer: FirstPlayer): GameState {
    return {
      board: Array.from({ length: BOARD_ROWS }, () =>
        Array.from({ length: BOARD_COLS }, () => 0 as CellValue)
      ),
      currentTurn: firstPlayer === 'human' ? HUMAN_PLAYER : BOT_PLAYER,
      status: 'playing',
      firstPlayer,
      moveCount: 0,
      winner: null,
      lastMove: null,
      message: 'Opening at center...',
      isBotThinking: true
    };
  }

  private countDirection(
    board: CellValue[][],
    move: Move,
    dr: number,
    dc: number,
    player: Player
  ): { count: number; blockedBy: CellValue | null } {
    let count = 0;
    let row = move.row + dr;
    let col = move.col + dc;

    while (this.isInside(row, col) && board[row][col] === player) {
      count++;
      row += dr;
      col += dc;
    }

    return {
      count,
      blockedBy: this.isInside(row, col) ? board[row][col] : null
    };
  }

  private patchState(partial: Partial<GameState>): void {
    this.stateSignal.update((state) => ({ ...state, ...partial }));
  }

  private cloneBoard(board: CellValue[][]): CellValue[][] {
    return board.map((row) => [...row]);
  }

  private centerMove(): Move {
    return {
      row: Math.floor(BOARD_ROWS / 2),
      col: Math.floor(BOARD_COLS / 2)
    };
  }

  private getLegalBotMove(move: Move): Move {
    if (this.isInside(move.row, move.col) && this.board()[move.row][move.col] === 0) {
      return move;
    }

    const center = this.centerMove();
    if (this.board()[center.row][center.col] === 0) {
      return center;
    }

    for (let row = 0; row < BOARD_ROWS; row++) {
      for (let col = 0; col < BOARD_COLS; col++) {
        if (this.board()[row][col] === 0) {
          return { row, col };
        }
      }
    }

    return center;
  }

  private isInside(row: number, col: number): boolean {
    return row >= 0 && row < BOARD_ROWS && col >= 0 && col < BOARD_COLS;
  }
}
