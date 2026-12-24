/** What a machine does to its target. The brain decides when. Add one here, then list it in index.ts. */
export interface Attack {
  /** True while it should run straight at a target this far away instead of circling. */
  rushes(distance: number): boolean;
  /** Every tick of the tell, after the aim point has moved. */
  windup(dt: number): void;
  /** Once, as the tell ends. */
  begin(): void;
  /** Every tick until it calls `beginRecover` on its machine. */
  strike(dt: number): void;
}
