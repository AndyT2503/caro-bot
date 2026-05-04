import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FirstPlayer } from '../../models/game.models';
import { GameService } from '../../services/game.service';

@Component({
  selector: 'app-control-panel',
  imports: [FormsModule],
  templateUrl: './control-panel.component.html',
  styleUrl: './control-panel.component.scss'
})
export class ControlPanelComponent {
  private readonly gameService = inject(GameService);

  protected readonly firstPlayer = signal<FirstPlayer>('human');
  protected readonly botDepth = signal(3);
  protected readonly state = this.gameService.state;

  protected chooseFirstPlayer(firstPlayer: FirstPlayer): void {
    this.firstPlayer.set(firstPlayer);
    this.restart();
  }

  protected updateDepth(depth: string | number): void {
    const nextDepth = Number(depth);
    this.botDepth.set(nextDepth);
    this.gameService.setBotDepth(nextDepth);
  }

  protected restart(): void {
    this.gameService.setBotDepth(this.botDepth());
    this.gameService.startGame(this.firstPlayer());
  }
}
