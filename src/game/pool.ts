// Piscinas preasignadas con arreglos planos para evitar basura en memoria (cero GC por frame).

export class FootprintPool {
  readonly capacity: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly life: Float32Array;
  readonly maxLife: Float32Array;
  readonly radius: Float32Array;
  readonly active: Uint8Array;
  private cursor = 0;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.radius = new Float32Array(capacity);
    this.active = new Uint8Array(capacity);
  }

  spawn(x: number, y: number, life: number, radius: number): void {
    const i = this.cursor;
    this.cursor = (i + 1) % this.capacity;
    this.x[i] = x;
    this.y[i] = y;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.radius[i] = radius;
    this.active[i] = 1;
  }

  update(dt: number): void {
    const active = this.active;
    const life = this.life;
    const cap = this.capacity;
    for (let i = 0; i < cap; i++) {
      if (active[i] === 0) continue;
      const next = life[i] - dt;
      if (next <= 0) {
        life[i] = 0;
        active[i] = 0;
      } else {
        life[i] = next;
      }
    }
  }

  reset(): void {
    this.active.fill(0);
    this.cursor = 0;
  }
}

export class ParticlePool {
  readonly capacity: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly life: Float32Array;
  readonly maxLife: Float32Array;
  readonly size: Float32Array;
  readonly active: Uint8Array;
  private cursor = 0;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.active = new Uint8Array(capacity);
  }

  spawn(
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number
  ): void {
    const i = this.cursor;
    this.cursor = (i + 1) % this.capacity;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.active[i] = 1;
  }

  update(dt: number): void {
    const active = this.active;
    const life = this.life;
    const x = this.x;
    const y = this.y;
    const vx = this.vx;
    const vy = this.vy;
    const drag = Math.exp(-5.2 * dt);
    const cap = this.capacity;

    for (let i = 0; i < cap; i++) {
      if (active[i] === 0) continue;
      const next = life[i] - dt;
      if (next <= 0) {
        life[i] = 0;
        active[i] = 0;
        continue;
      }
      life[i] = next;
      x[i] += vx[i] * dt;
      y[i] += vy[i] * dt;
      vx[i] *= drag;
      vy[i] *= drag;
    }
  }

  reset(): void {
    this.active.fill(0);
    this.cursor = 0;
  }
}
