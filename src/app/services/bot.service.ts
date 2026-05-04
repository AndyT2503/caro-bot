import { Injectable } from '@angular/core';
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

@Injectable({
  providedIn: 'root'
})
export class BotService {
  private readonly directions: ReadonlyArray<readonly [number, number]> = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1]
  ];

  private readonly winScore = 100_000_000;
  private maxDepth = 3;
  private cache = new Map<string, number>();

  setDepth(depth: number): void {
    this.maxDepth = Math.max(1, Math.min(4, Math.trunc(depth)));
  }

  getBestMove(board: CellValue[][], depth = this.maxDepth): Move {
    this.cache.clear();

    const candidates = this.getCandidateMoves(board, 2, 32);

    if (candidates.length === 0) {
      return this.centerMove();
    }

    // 1. win ngay
    const winMove = this.findImmediateMove(board, BOT_PLAYER, candidates);
    if (winMove) return winMove;

    // 2. block ngay
    const blockMove = this.findImmediateMove(board, HUMAN_PLAYER, candidates);
    if (blockMove) return blockMove;

    // 3. fork (double threat)
    const forkMove = this.findForkMove(board, BOT_PLAYER, candidates);
    if (forkMove) return forkMove;

    let bestMove = candidates[0];
    let bestScore = -Infinity;
    let alpha = -Infinity;
    const beta = Infinity;

    for (const move of candidates) {
      board[move.row][move.col] = BOT_PLAYER;
      const score = this.minimax(board, depth - 1, false, alpha, beta);
      board[move.row][move.col] = 0;

      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
      }

      alpha = Math.max(alpha, bestScore);
    }

    return bestMove;
  }

  minimax(
    board: CellValue[][],
    depth: number,
    isMaximizing: boolean,
    alpha: number,
    beta: number
  ): number {
    const key = board.map((r) => r.join('')).join('|') + depth + isMaximizing;
    if (this.cache.has(key)) return this.cache.get(key)!;

    if (this.hasAnyWin(board, BOT_PLAYER)) {
      return this.winScore + depth;
    }

    if (this.hasAnyWin(board, HUMAN_PLAYER)) {
      return -this.winScore - depth;
    }

    if (depth === 0 || this.isBoardFull(board)) {
      return this.evaluateBoard(board);
    }

    const moves = this.getCandidateMoves(board, 2, 24);

    let value = isMaximizing ? -Infinity : Infinity;

    for (const move of moves) {
      board[move.row][move.col] = isMaximizing ? BOT_PLAYER : HUMAN_PLAYER;

      const score = this.minimax(board, depth - 1, !isMaximizing, alpha, beta);

      board[move.row][move.col] = 0;

      if (isMaximizing) {
        value = Math.max(value, score);
        alpha = Math.max(alpha, value);
      } else {
        value = Math.min(value, score);
        beta = Math.min(beta, value);
      }

      if (alpha >= beta) break;
    }

    this.cache.set(key, value);
    return value;
  }

  evaluateBoard(board: CellValue[][]): number {
    return (
      this.evaluateForPlayer(board, BOT_PLAYER) -
      this.evaluateForPlayer(board, HUMAN_PLAYER) * 1.2
    );
  }

  private evaluateForPlayer(board: CellValue[][], player: Player): number {
    let total = 0;

    for (let row = 0; row < BOARD_ROWS; row++) {
      for (let col = 0; col < BOARD_COLS; col++) {
        if (board[row][col] !== player) continue;

        for (const [dr, dc] of this.directions) {
          total += this.evaluateDirection(board, row, col, dr, dc, player);
        }
      }
    }

    return total;
  }

  private evaluateDirection(
    board: CellValue[][],
    row: number,
    col: number,
    dr: number,
    dc: number,
    player: Player
  ): number {
    const str = this.getLineString(board, row, col, dr, dc, player);
    return this.evaluatePattern(str);
  }

  private getLineString(
    board: CellValue[][],
    row: number,
    col: number,
    dr: number,
    dc: number,
    player: Player
  ): string {
    let str = '';

    for (let i = -4; i <= 4; i++) {
      const r = row + i * dr;
      const c = col + i * dc;

      if (!this.isInside(r, c)) {
        str += '#';
      } else if (board[r][c] === player) {
        str += 'X';
      } else if (board[r][c] === 0) {
        str += '_';
      } else {
        str += 'O';
      }
    }

    return str;
  }

  private evaluatePattern(str: string): number {
    if (str.includes('XXXXX')) return this.winScore;

    if (str.includes('_XXXX_')) return 1_000_000;
    if (str.includes('XXXX_') || str.includes('_XXXX')) return 120_000;

    if (str.includes('_XXX_')) return 25_000;
    if (str.includes('XXX_') || str.includes('_XXX')) return 4_000;

    if (str.includes('_XX_')) return 1_200;

    return 0;
  }

  private findForkMove(board: CellValue[][], player: Player, moves: Move[]): Move | null {
    for (const move of moves) {
      board[move.row][move.col] = player;

      let threats = 0;

      for (const [dr, dc] of this.directions) {
        const str = this.getLineString(board, move.row, move.col, dr, dc, player);
        if (str.includes('_XXXX') || str.includes('XXXX_')) {
          threats++;
        }
      }

      board[move.row][move.col] = 0;

      if (threats >= 2) return move;
    }

    return null;
  }

  private findImmediateMove(
    board: CellValue[][],
    player: Player,
    moves: Move[]
  ): Move | null {
    for (const move of moves) {
      board[move.row][move.col] = player;

      if (this.checkWinFromMove(board, move, player)) {
        board[move.row][move.col] = 0;
        return move;
      }

      board[move.row][move.col] = 0;
    }

    return null;
  }

  private getCandidateMoves(board: CellValue[][], radius: number, limit: number): ScoredMove[] {
    const moves: ScoredMove[] = [];
    const seen = new Set<string>();

    for (let row = 0; row < BOARD_ROWS; row++) {
      for (let col = 0; col < BOARD_COLS; col++) {
        if (board[row][col] === 0) continue;

        for (let dr = -radius; dr <= radius; dr++) {
          for (let dc = -radius; dc <= radius; dc++) {
            const r = row + dr;
            const c = col + dc;
            const key = `${r}:${c}`;

            if (
              !this.isInside(r, c) ||
              board[r][c] !== 0 ||
              seen.has(key)
            ) continue;

            seen.add(key);

            moves.push({
              row: r,
              col: c,
              score: this.scoreCandidate(board, r, c)
            });
          }
        }
      }
    }

    return moves.sort((a, b) => b.score - a.score).slice(0, limit);
  }

  private scoreCandidate(board: CellValue[][], row: number, col: number): number {
    let score = 0;

    for (const [dr, dc] of this.directions) {
      const botStr = this.getLineString(board, row, col, dr, dc, BOT_PLAYER);
      const humanStr = this.getLineString(board, row, col, dr, dc, HUMAN_PLAYER);

      score += this.evaluatePattern(botStr);
      score += this.evaluatePattern(humanStr) * 1.3;
    }

    return score;
  }

  private hasAnyWin(board: CellValue[][], player: Player): boolean {
    for (let row = 0; row < BOARD_ROWS; row++) {
      for (let col = 0; col < BOARD_COLS; col++) {
        if (board[row][col] === player &&
          this.checkWinFromMove(board, { row, col }, player)) {
          return true;
        }
      }
    }
    return false;
  }

  private checkWinFromMove(board: CellValue[][], move: Move, player: Player): boolean {
    const opponent = player === HUMAN_PLAYER ? BOT_PLAYER : HUMAN_PLAYER;

    for (const [dr, dc] of this.directions) {
      let count = 1;
      let blocks = 0;

      for (const dir of [1, -1]) {
        let r = move.row + dr * dir;
        let c = move.col + dc * dir;

        while (this.isInside(r, c) && board[r][c] === player) {
          count++;
          r += dr * dir;
          c += dc * dir;
        }

        if (!this.isInside(r, c) || board[r][c] === opponent) {
          blocks++;
        }
      }

      if (count >= 5 && blocks < 2) return true;
    }

    return false;
  }

  private isBoardFull(board: CellValue[][]): boolean {
    return board.every(row => row.every(cell => cell !== 0));
  }

  private isInside(row: number, col: number): boolean {
    return row >= 0 && row < BOARD_ROWS && col >= 0 && col < BOARD_COLS;
  }

  private centerMove(): Move {
    return {
      row: Math.floor(BOARD_ROWS / 2),
      col: Math.floor(BOARD_COLS / 2)
    };
  }
}
