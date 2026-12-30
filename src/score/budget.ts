/**
 * The origin splits the budget before any world starts. A world can never spend more than its share,
 * so all worlds together can never pass the limit, even though they cannot talk to each other.
 */
export class Budget {
  readonly limitMicros: number;
  #committed = 0;
  #open = new Map<string, number>();

  constructor(limitMicros: number, alreadySpentMicros = 0) {
    if (!Number.isSafeInteger(limitMicros) || limitMicros < 0) throw new Error("budget must be a whole number of micro-dollars");
    this.limitMicros = limitMicros;
    this.#committed = alreadySpentMicros;
  }

  get availableMicros(): number { return this.limitMicros - this.#committed; }

  allocate(name: string, micros: number): number {
    if (this.#open.has(name)) throw new Error(`${name} already has a share`);
    if (micros > this.availableMicros) throw new Error(`budget: ${name} asks for ${micros}, ${this.availableMicros} left`);
    this.#open.set(name, micros);
    this.#committed += micros;
    return micros;
  }

  /** Gives back what a world did not use. */
  settle(name: string, spentMicros: number): void {
    const share = this.#open.get(name);
    if (share === undefined) throw new Error(`${name} has no open share`);
    if (spentMicros > share) throw new Error(`${name} spent more than its share`);
    this.#open.delete(name);
    this.#committed -= share - spentMicros;
  }
}
