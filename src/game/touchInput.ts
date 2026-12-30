// Entrada exclusiva para pantalla táctil mediante Pointer Events (joystick flotante de un pulgar).

import { gameAudio } from './audio';
import { TOUCH_DEAD_ZONE, TOUCH_MAX_RADIUS } from './constants';

export class TouchInput {
  active = false;
  dirX = 0;
  dirY = 0;
  magnitude = 0;
  anchorX = 0;
  anchorY = 0;
  currentX = 0;
  currentY = 0;

  private pointerId = -1;
  private element: HTMLElement;
  private hasInteracted = false;
  private onFirstTouch: (() => void) | null;

  constructor(element: HTMLElement, onFirstTouch?: () => void) {
    this.element = element;
    this.onFirstTouch = onFirstTouch ?? null;

    this.handlePointerDown = this.handlePointerDown.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.handlePointerEnd = this.handlePointerEnd.bind(this);

    element.addEventListener('pointerdown', this.handlePointerDown, { passive: false });
    element.addEventListener('pointermove', this.handlePointerMove, { passive: false });
    element.addEventListener('pointerup', this.handlePointerEnd, { passive: false });
    element.addEventListener('pointercancel', this.handlePointerEnd, { passive: false });
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.pointerId !== -1) return;
    e.preventDefault();

    this.pointerId = e.pointerId;
    try {
      this.element.setPointerCapture(e.pointerId);
    } catch {
      // Ignora si el navegador no soporta captura en este contexto.
    }

    this.active = true;
    this.anchorX = e.clientX;
    this.anchorY = e.clientY;
    this.currentX = e.clientX;
    this.currentY = e.clientY;
    this.dirX = 0;
    this.dirY = 0;
    this.magnitude = 0;

    gameAudio.unlock();

    if (!this.hasInteracted) {
      this.hasInteracted = true;
      if (this.onFirstTouch) {
        this.onFirstTouch();
        this.onFirstTouch = null;
      }
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (e.pointerId !== this.pointerId) return;
    e.preventDefault();

    const dx = e.clientX - this.anchorX;
    const dy = e.clientY - this.anchorY;
    const distSq = dx * dx + dy * dy;

    if (distSq < TOUCH_DEAD_ZONE * TOUCH_DEAD_ZONE) {
      this.currentX = e.clientX;
      this.currentY = e.clientY;
      this.dirX = 0;
      this.dirY = 0;
      this.magnitude = 0;
      return;
    }

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    const clampedDist = dist > TOUCH_MAX_RADIUS ? TOUCH_MAX_RADIUS : dist;

    this.dirX = nx;
    this.dirY = ny;
    this.magnitude = (clampedDist - TOUCH_DEAD_ZONE) / (TOUCH_MAX_RADIUS - TOUCH_DEAD_ZONE);
    this.currentX = this.anchorX + nx * clampedDist;
    this.currentY = this.anchorY + ny * clampedDist;
  }

  private handlePointerEnd(e: PointerEvent): void {
    if (e.pointerId !== this.pointerId) return;
    e.preventDefault();

    try {
      this.element.releasePointerCapture(e.pointerId);
    } catch {
      // Ignora si la captura ya fue liberada.
    }

    this.pointerId = -1;
    this.active = false;
    this.dirX = 0;
    this.dirY = 0;
    this.magnitude = 0;
  }

  reset(): void {
    this.pointerId = -1;
    this.active = false;
    this.dirX = 0;
    this.dirY = 0;
    this.magnitude = 0;
  }

  destroy(): void {
    this.element.removeEventListener('pointerdown', this.handlePointerDown);
    this.element.removeEventListener('pointermove', this.handlePointerMove);
    this.element.removeEventListener('pointerup', this.handlePointerEnd);
    this.element.removeEventListener('pointercancel', this.handlePointerEnd);
  }
}
