import {
  BOARD_COLS,
  BOARD_ROWS,
  BOT_PLAYER,
  CellValue,
  HUMAN_PLAYER,
  Move,
  Player
} from '../models/game.models';

interface ScoredMove extends Move {
  score: number;
}

interface BotWorkerRequest {
  id: number;
  board: CellValue[][];
}

interface BotWorkerResponse {
  id: number;
  move: Move;
}

const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1]
];

const WIN_SCORE = 1_000_000_000;
const TIME_LIMIT_MS = 1_900;
const ROOT_CANDIDATE_LIMIT = 16;
const DEEP_CANDIDATE_LIMIT = 12;
const MAX_DEPTH = 5;

addEventListener('message', ({ data }: MessageEvent<BotWorkerRequest>) => {
  const engine = new BotEngine();
  const move = engine.getBestMove(data.board);

  postMessage({ id: data.id, move } satisfies BotWorkerResponse);
});

class BotEngine {
  private board: CellValue[][] = [];
  private startTime = 0;
  private timedOut = false;
  private cache = new Map<string, number>();

  getBestMove(board: CellValue[][]): Move {
    this.board = board.map((row) => [...row]);
    this.startTime = performance.now();
    this.timedOut = false;
    this.cache.clear();

    const stones = this.getStones();
    const candidates = this.getCandidateMoves(stones, 2, ROOT_CANDIDATE_LIMIT);

    if (candidates.length === 0) {
      return this.centerMove();
    }

    const tacticalMove = this.findTacticalMove(candidates, stones);
    if (tacticalMove) {
      return tacticalMove;
    }

    let bestMove = candidates[0];
    let orderedMoves = candidates;

    for (let depth = 1; depth <= MAX_DEPTH; depth++) {
      if (this.isTimedOut()) break;

      let depthBestMove = bestMove;
      let depthBestScore = -Infinity;

      for (const move of orderedMoves) {
        if (this.isTimedOut()) break;

        this.play(move, BOT_PLAYER, stones);
        const score = this.minimax(depth - 1, false, -Infinity, Infinity, move, stones);
        this.undo(move, stones);

        if (this.timedOut) break;

        if (score > depthBestScore) {
          depthBestScore = score;
          depthBestMove = move;
        }
      }

      if (!this.timedOut) {
        bestMove = depthBestMove;
        orderedMoves = this.prioritizeBestMove(orderedMoves, bestMove);
      }
    }

    return bestMove;
  }

  private minimax(
    depth: number,
    isMaximizing: boolean,
    alpha: number,
    beta: number,
    lastMove: Move,
    stones: Move[]
  ): number {
    if (this.isTimedOut()) {
      this.timedOut = true;
      return this.evaluateBoard(stones);
    }

    const lastPlayer = isMaximizing ? HUMAN_PLAYER : BOT_PLAYER;
    if (this.checkWinFromMove(lastMove, lastPlayer)) {
      return lastPlayer === BOT_PLAYER ? WIN_SCORE + depth : -WIN_SCORE - depth;
    }

    if (depth === 0) {
      return this.evaluateBoard(stones);
    }

    const key = this.hash(depth, isMaximizing);
    const cached = this.cache.get(key);
    if (cached !== undefined) {
      return cached;
    }

    const moves = this.getCandidateMoves(stones, 2, DEEP_CANDIDATE_LIMIT);
    if (moves.length === 0) {
      return this.evaluateBoard(stones);
    }

    let value = isMaximizing ? -Infinity : Infinity;
    const player = isMaximizing ? BOT_PLAYER : HUMAN_PLAYER;

    for (const move of moves) {
      if (this.isTimedOut()) {
        this.timedOut = true;
        return this.evaluateBoard(stones);
      }

      this.play(move, player, stones);
      const score = this.minimax(depth - 1, !isMaximizing, alpha, beta, move, stones);
      this.undo(move, stones);

      if (isMaximizing) {
        value = Math.max(value, score);
        alpha = Math.max(alpha, value);
      } else {
        value = Math.min(value, score);
        beta = Math.min(beta, value);
      }

      if (alpha >= beta) {
        break;
      }
    }

    this.cache.set(key, value);
    return value;
  }

  private findTacticalMove(candidates: ScoredMove[], stones: Move[]): Move | null {
    return (
      this.findImmediateMove(BOT_PLAYER, candidates) ??
      this.findImmediateMove(HUMAN_PLAYER, candidates) ??
      this.findDoubleThreatMove(BOT_PLAYER, candidates) ??
      this.findForkMove(BOT_PLAYER, candidates, stones) ??
      this.findDoubleThreatMove(HUMAN_PLAYER, candidates) ??
      this.findForkMove(HUMAN_PLAYER, candidates, stones)
    );
  }

  private findImmediateMove(player: Player, moves: Move[]): Move | null {
    for (const move of moves) {
      this.board[move.row][move.col] = player;
      const wins = this.checkWinFromMove(move, player);
      this.board[move.row][move.col] = 0;

      if (wins) {
        return move;
      }
    }

    return null;
  }

  private findDoubleThreatMove(player: Player, moves: Move[]): Move | null {
    for (const move of moves) {
      this.board[move.row][move.col] = player;
      const threats = this.countOpenThreats(move, player);
      this.board[move.row][move.col] = 0;

      if (threats >= 2) {
        return move;
      }
    }

    return null;
  }

  private findForkMove(player: Player, moves: Move[], stones: Move[]): Move | null {
    for (const move of moves) {
      this.play(move, player, stones);

      let winningReplies = 0;
      const replies = this.getCandidateMoves(stones, 1, 8);

      for (const reply of replies) {
        this.board[reply.row][reply.col] = player;

        if (this.checkWinFromMove(reply, player)) {
          winningReplies++;
        }

        this.board[reply.row][reply.col] = 0;

        if (winningReplies >= 2) {
          break;
        }
      }

      this.undo(move, stones);

      if (winningReplies >= 2) {
        return move;
      }
    }

    return null;
  }

  private evaluateBoard(stones: Move[]): number {
    let score = 0;

    for (const stone of stones) {
      const player = this.board[stone.row][stone.col];
      if (!this.isPlayer(player)) continue;

      for (const [dr, dc] of DIRECTIONS) {
        const line = this.getLine(stone.row, stone.col, dr, dc, player);
        const value = this.evaluatePattern(line);

        score += player === BOT_PLAYER ? value : -value * 1.3;
      }
    }

    return score;
  }

  private evaluatePattern(line: string): number {
    if (line.includes('XXXXX')) return WIN_SCORE;
    if (line.includes('_XXXX_')) return 8_000_000;
    if (line.includes('XXXX_') || line.includes('_XXXX')) return 900_000;
    if (line.includes('_XXX_')) return 180_000;
    if (line.includes('XXX_') || line.includes('_XXX')) return 45_000;
    if (line.includes('_XX_')) return 9_000;
    if (line.includes('XX_') || line.includes('_XX')) return 1_500;

    return 0;
  }

  private getCandidateMoves(stones: Move[], radius: number, limit: number): ScoredMove[] {
    if (stones.length === 0) {
      return [{ ...this.centerMove(), score: 0 }];
    }

    const moves: ScoredMove[] = [];
    const seen = new Set<number>();

    for (const stone of stones) {
      for (let dr = -radius; dr <= radius; dr++) {
        for (let dc = -radius; dc <= radius; dc++) {
          if (dr === 0 && dc === 0) continue;

          const row = stone.row + dr;
          const col = stone.col + dc;
          const key = row * BOARD_COLS + col;

          if (!this.isInside(row, col) || this.board[row][col] !== 0 || seen.has(key)) {
            continue;
          }

          seen.add(key);
          moves.push({
            row,
            col,
            score: this.scoreMove(row, col)
          });
        }
      }
    }

    return moves.sort((a, b) => b.score - a.score).slice(0, limit);
  }

  private scoreMove(row: number, col: number): number {
    let score = this.centerBias(row, col);

    this.board[row][col] = BOT_PLAYER;
    score += this.localPatternScore(row, col, BOT_PLAYER);
    this.board[row][col] = HUMAN_PLAYER;
    score += this.localPatternScore(row, col, HUMAN_PLAYER) * 1.25;
    this.board[row][col] = 0;

    return score;
  }

  private localPatternScore(row: number, col: number, player: Player): number {
    let score = 0;

    for (const [dr, dc] of DIRECTIONS) {
      score += this.evaluatePattern(this.getLine(row, col, dr, dc, player));
    }

    return score;
  }

  private countOpenThreats(move: Move, player: Player): number {
    let count = 0;

    for (const [dr, dc] of DIRECTIONS) {
      const line = this.getLine(move.row, move.col, dr, dc, player);

      if (
        line.includes('_XXXX_') ||
        line.includes('_XXX_') ||
        line.includes('_XX_X_') ||
        line.includes('_X_XX_')
      ) {
        count++;
      }
    }

    return count;
  }

  private getLine(row: number, col: number, dr: number, dc: number, player: Player): string {
    let line = '';

    for (let i = -4; i <= 4; i++) {
      const nextRow = row + dr * i;
      const nextCol = col + dc * i;

      if (!this.isInside(nextRow, nextCol)) {
        line += '#';
      } else if (this.board[nextRow][nextCol] === player) {
        line += 'X';
      } else if (this.board[nextRow][nextCol] === 0) {
        line += '_';
      } else {
        line += 'O';
      }
    }

    return line;
  }

  private checkWinFromMove(move: Move, player: Player): boolean {
    const opponent = player === HUMAN_PLAYER ? BOT_PLAYER : HUMAN_PLAYER;

    for (const [dr, dc] of DIRECTIONS) {
      const forward = this.countDirection(move, dr, dc, player);
      const backward = this.countDirection(move, -dr, -dc, player);
      const total = 1 + forward.count + backward.count;

      if (total >= 5 && !(forward.blockedBy === opponent && backward.blockedBy === opponent)) {
        return true;
      }
    }

    return false;
  }

  private countDirection(
    move: Move,
    dr: number,
    dc: number,
    player: Player
  ): { count: number; blockedBy: CellValue | null } {
    let count = 0;
    let row = move.row + dr;
    let col = move.col + dc;

    while (this.isInside(row, col) && this.board[row][col] === player) {
      count++;
      row += dr;
      col += dc;
    }

    return {
      count,
      blockedBy: this.isInside(row, col) ? this.board[row][col] : null
    };
  }

  private play(move: Move, player: Player, stones: Move[]): void {
    this.board[move.row][move.col] = player;
    stones.push(move);
  }

  private undo(move: Move, stones: Move[]): void {
    this.board[move.row][move.col] = 0;
    stones.pop();
  }

  private getStones(): Move[] {
    const stones: Move[] = [];

    for (let row = 0; row < BOARD_ROWS; row++) {
      for (let col = 0; col < BOARD_COLS; col++) {
        if (this.board[row][col] !== 0) {
          stones.push({ row, col });
        }
      }
    }

    return stones;
  }

  private hash(depth: number, isMaximizing: boolean): string {
    return `${this.board.map((row) => row.join('')).join('|')}:${depth}:${isMaximizing ? 1 : 0}`;
  }

  private prioritizeBestMove(moves: ScoredMove[], bestMove: Move): ScoredMove[] {
    return [...moves].sort((a, b) => {
      if (a.row === bestMove.row && a.col === bestMove.col) return -1;
      if (b.row === bestMove.row && b.col === bestMove.col) return 1;

      return b.score - a.score;
    });
  }

  private centerBias(row: number, col: number): number {
    return 50 - Math.abs(row - BOARD_ROWS / 2) - Math.abs(col - BOARD_COLS / 2);
  }

  private centerMove(): Move {
    return {
      row: Math.floor(BOARD_ROWS / 2),
      col: Math.floor(BOARD_COLS / 2)
    };
  }

  private isInside(row: number, col: number): boolean {
    return row >= 0 && row < BOARD_ROWS && col >= 0 && col < BOARD_COLS;
  }

  private isPlayer(cell: CellValue): cell is Player {
    return cell === BOT_PLAYER || cell === HUMAN_PLAYER;
  }

  private isTimedOut(): boolean {
    return performance.now() - this.startTime >= TIME_LIMIT_MS;
  }
}
