import { Injectable, OnDestroy } from '@angular/core';
import { BOARD_COLS, BOARD_ROWS, CellValue, Move } from '../models/game.models';

interface BotWorkerRequest {
  id: number;
  board: CellValue[][];
}

interface BotWorkerResponse {
  id: number;
  move: Move;
}

@Injectable({
  providedIn: 'root'
})
export class BotService implements OnDestroy {
  private worker: Worker | null = null;
  private requestId = 0;
  private pending = new Map<number, (move: Move) => void>();

  getBestMove(board: CellValue[][]): Promise<Move> {
    if (typeof Worker === 'undefined') {
      return Promise.resolve(this.getFallbackMove(board));
    }

    const worker = this.getWorker();
    const id = ++this.requestId;

    return new Promise<Move>((resolve) => {
      this.pending.set(id, resolve);
      worker.postMessage({ id, board } satisfies BotWorkerRequest);
    });
  }

  ngOnDestroy(): void {
    this.worker?.terminate();
    this.worker = null;
    this.pending.clear();
  }

  private getWorker(): Worker {
    if (this.worker) {
      return this.worker;
    }

    this.worker = new Worker(new URL('./bot.worker', import.meta.url), { type: 'module' });

    this.worker.onmessage = ({ data }: MessageEvent<BotWorkerResponse>) => {
      const resolve = this.pending.get(data.id);
      if (!resolve) return;

      this.pending.delete(data.id);
      resolve(data.move);
    };

    this.worker.onerror = () => {
      for (const resolve of this.pending.values()) {
        resolve(this.centerMove());
      }

      this.pending.clear();
      this.worker?.terminate();
      this.worker = null;
    };

    return this.worker;
  }

  private getFallbackMove(board: CellValue[][]): Move {
    const center = this.centerMove();

    if (board[center.row]?.[center.col] === 0) {
      return center;
    }

    for (let row = 0; row < BOARD_ROWS; row++) {
      for (let col = 0; col < BOARD_COLS; col++) {
        if (board[row][col] === 0) {
          return { row, col };
        }
      }
    }

    return center;
  }

  private centerMove(): Move {
    return {
      row: Math.floor(BOARD_ROWS / 2),
      col: Math.floor(BOARD_COLS / 2)
    };
  }
}
