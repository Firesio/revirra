/** Charted ground, shared by every chassis of one LEO Recovery Node. */

export interface ChartEntry {
  readonly nodeId: string;
  readonly h3: string;
}

export class NodeCharts {
  private readonly byNode = new Map<string, Set<string>>();
  private readonly everyone = new Set<string>();
  private unsaved: ChartEntry[] = [];

  static restore(entries: readonly ChartEntry[]): NodeCharts {
    const charts = new NodeCharts();
    for (const { nodeId, h3 } of entries) charts.reveal(nodeId, [h3]);
    charts.unsaved = [];
    return charts;
  }

  reveal(nodeId: string, cells: Iterable<string>): void {
    const known = this.byNode.get(nodeId) ?? new Set<string>();
    this.byNode.set(nodeId, known);
    for (const h3 of cells) {
      if (known.has(h3)) continue;
      known.add(h3);
      this.everyone.add(h3);
      this.unsaved.push({ nodeId, h3 });
    }
  }

  knownTo(nodeId: string): ReadonlySet<string> {
    return this.byNode.get(nodeId) ?? new Set<string>();
  }

  /** Ground charted by anybody: what the public map may show in detail. */
  union(): ReadonlySet<string> {
    return this.everyone;
  }

  /** Entries added since the last call. */
  takeUnsaved(): ChartEntry[] {
    const entries = this.unsaved;
    this.unsaved = [];
    return entries;
  }
}
