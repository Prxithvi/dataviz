export interface TimingOptions<State> {
  /** Repeat the first successful draw of each visualization in this renderer bundle when onComplete is set. */
  measureWarmup?: boolean;
  /** Once per completed render or update. This does not guarantee that animations have settled. */
  onComplete?: (result: { state: State; ms: number; warmupMs?: number }) => void;
}
