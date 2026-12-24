type Handler<T> = (event: T) => void;

/** Typed publish and subscribe. Handlers run at once, in the order they subscribed. */
export class Emitter<Events extends object> {
  private readonly handlers = new Map<keyof Events, Handler<never>[]>();

  /** Returns a function that unsubscribes. */
  on<K extends keyof Events>(name: K, handler: Handler<Events[K]>): () => void {
    this.handlers.set(name, [...(this.handlers.get(name) ?? []), handler]);
    return () => {
      this.handlers.set(name, (this.handlers.get(name) ?? []).filter((h) => h !== handler));
    };
  }

  emit<K extends keyof Events>(name: K, event: Events[K]): void {
    for (const h of this.handlers.get(name) ?? []) (h as Handler<Events[K]>)(event);
  }

  clear(): void {
    this.handlers.clear();
  }
}
