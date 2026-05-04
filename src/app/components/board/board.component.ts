import { Component, computed, inject } from '@angular/core';
import { NgClass } from '@angular/common';
import { BOT_PLAYER, CellValue, HUMAN_PLAYER, Move } from '../../models/game.models';
import { GameService } from '../../services/game.service';

@Component({
  selector: 'app-board',
  imports: [NgClass],
  templateUrl: './board.component.html',
  styleUrl: './board.component.scss'
})
export class BoardComponent {
  private readonly gameService = inject(GameService);

  protected readonly state = this.gameService.state;
  protected readonly board = this.gameService.board;
  protected readonly canHumanPlay = this.gameService.canHumanPlay;
  protected readonly gridTemplateColumns = `repeat(${this.gameService.cols}, minmax(24px, 1fr))`;
  protected readonly humanPlayer = HUMAN_PLAYER;
  protected readonly botPlayer = BOT_PLAYER;
  protected readonly statusLabel = computed(() => this.state().message);

  protected play(row: number, col: number): void {
    this.gameService.playHumanMove(row, col);
  }

  protected cellLabel(cell: CellValue): string {
    if (cell === HUMAN_PLAYER) {
      return 'X';
    }

    if (cell === BOT_PLAYER) {
      return 'O';
    }

    return '';
  }

  protected isLastMove(row: number, col: number): boolean {
    const lastMove: Move | null = this.state().lastMove;
    return lastMove?.row === row && lastMove.col === col;
  }
}
