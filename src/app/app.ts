import { Component } from '@angular/core';
import { BoardComponent } from './components/board/board.component';
import { ControlPanelComponent } from './components/control-panel/control-panel.component';

@Component({
  selector: 'app-root',
  imports: [BoardComponent, ControlPanelComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {}
