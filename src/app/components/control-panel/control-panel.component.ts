import { Component, inject, signal } from '@angular/core';
import { FirstPlayer } from '../../models/game.models';
import { GameService } from '../../services/game.service';

@Component({
  selector: 'app-control-panel',
  imports: [],
  templateUrl: './control-panel.component.html',
  styleUrl: './control-panel.component.scss'
})
export class ControlPanelComponent {
  private readonly gameService = inject(GameService);

  protected readonly firstPlayer = signal<FirstPlayer>('human');
  protected readonly state = this.gameService.state;

  protected chooseFirstPlayer(firstPlayer: FirstPlayer): void {
    this.firstPlayer.set(firstPlayer);
    this.restart();
  }

  protected restart(): void {
    this.gameService.startGame(this.firstPlayer());
  }
}
