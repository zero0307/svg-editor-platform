// Keep the host's typed result intact. Only the text sent to the model is shortened.
interface Inventory {
  structure: readonly unknown[];
  graph: {
    nodes: readonly unknown[];
    edges: readonly unknown[];
    inferredEdges: readonly string[];
    unresolvedEdges: readonly string[];
  };
}

export function inspectionText(value: Inventory | { node: unknown }, detail?: string) {
  if (!('structure' in value) || detail === 'full') return JSON.stringify(value);
  const { structure, graph, ...metadata } = value;
  const { nodes, edges, inferredEdges, unresolvedEdges } = graph;
  if (detail === 'summary')
    return JSON.stringify({
      ...metadata,
      nodeCount: nodes.length,
      edgeCount: edges.length,
      inferredEdges,
      unresolvedEdges,
    });
  if (detail === 'graph' || (nodes.length && structure.length > 64))
    return JSON.stringify({ ...metadata, graph, structureOmitted: structure.length });
  return JSON.stringify(value);
}
