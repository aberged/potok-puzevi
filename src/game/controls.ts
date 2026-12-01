// The viewer's buttons: the keyboard and the buttons on the screen, as one
// mask of held buttons (sim/input.ts), plus choices that happen between
// ticks (a weapon, the fuse, a teleport target). The game screen reads the
// mask at every tick of the viewer's own turn.

import { DOWN, FIRE, JUMP, LEFT, RIGHT, UP } from '../sim/input';

export type Choice = { k: 'weapon'; id: number } | { k: 'fuse'; delta: number } | { k: 'target'; x: number; y: number };

const KEYS: Record<string, number> = {
  ArrowLeft: LEFT,
  ArrowRight: RIGHT,
  ArrowUp: UP,
  ArrowDown: DOWN,
  Enter: JUMP,
  Space: FIRE,
  KeyA: LEFT,
  KeyD: RIGHT,
  KeyW: UP,
  KeyS: DOWN,
};

export class Controls {
  private keys = 0;
  private touch = 0;
  private choices: Choice[] = [];
  /** Keys work only while the viewer plays a turn. */
  active = false;

  attach(signal: AbortSignal) {
    const options = { signal };
    window.addEventListener(
      'keydown',
      (event) => {
        if (!this.active || isTyping(event)) return;
        const bit = KEYS[event.code];
        if (bit) {
          this.keys |= bit;
          event.preventDefault();
          return;
        }
        const digit = /^Digit([1-5])$/.exec(event.code);
        if (digit) this.choose({ k: 'weapon', id: Number(digit[1]) - 1 });
        else if (event.code === 'KeyQ' || event.code === 'Minus') this.choose({ k: 'fuse', delta: -1 });
        else if (event.code === 'KeyE' || event.code === 'Equal') this.choose({ k: 'fuse', delta: 1 });
      },
      options,
    );
    window.addEventListener(
      'keyup',
      (event) => {
        const bit = KEYS[event.code];
        if (bit) this.keys &= ~bit;
      },
      options,
    );
    // A tab in the background gets no keyup: let go of everything.
    window.addEventListener('blur', () => this.release(), options);
  }

  mask(): number {
    return this.keys | this.touch;
  }

  setTouch(bit: number, on: boolean) {
    this.touch = on ? this.touch | bit : this.touch & ~bit;
  }

  choose(choice: Choice) {
    if (this.active) this.choices.push(choice);
  }

  take(): Choice[] {
    const taken = this.choices;
    this.choices = [];
    return taken;
  }

  release() {
    this.keys = 0;
    this.touch = 0;
  }
}

function isTyping(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null;
  return !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
}
