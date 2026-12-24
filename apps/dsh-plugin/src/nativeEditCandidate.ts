import type { Element } from '@xmldom/xmldom';
import {
  bodyOf,
  chartNode,
  elements,
  memorySession,
  nativeGraph,
  parseSvg,
  serialize,
} from './chartDocument.js';
import { indexFlowchart, validPortName, type ChartNode, type GraphEdge } from './flowchart.js';
import { SvgTools } from './SvgTools.js';
import { checkInsertSpace, checkPlacement, shapeGeometry } from './editGeometry.js';
import type { Bounds } from './edgeRouting.js';
import { renameLine } from './renameLine.js';
import { verifyEditStyle } from './curveRoute.js';
import type { EditRequest } from './editFlowchart.js';

import { connectorSegments } from './connectorSegments.js';
import { insertion, inheritNodeStyle } from './insertNode.js';
import { captionBoxes } from './labelSpace.js';
import { edgeTargets } from './edgeTargets.js';

type LocalEdit = Omit<EditRequest, 'operation'> &
  ({ operation: 'reshape'; bounds: Bounds } | { operation: 'title'; label: string });

// Map each soft-wrapped row back to the author's logical line. A subtitle may
// have its own ink and weight even when wrapping changes the number of rows.
function logicalLines(labels: Element[]) {
  const lines: Element[][] = [];
  for (const label of labels) {
    if (!lines.length || label.getAttribute('data-dsh-break') !== 'soft') lines.push([]);
    lines.at(-1)!.push(label);
  }
  return lines;
}

function inheritTypography(original: Element, target: Element) {
  for (const key of ['fill', 'font-family', 'font-weight', 'text-anchor']) {
    if (original.hasAttribute(key)) target.setAttribute(key, original.getAttribute(key)!);
  }
}

export async function prepareNativeEdit(before: string, req: EditRequest | LocalEdit) {
  const { graph, warnings } = await nativeGraph(before);
  if (warnings.length || graph.unresolvedEdges.length || graph.inferredEdges.length)
    throw new RangeError(
      'Fix unresolved edges/import warnings or convert legacy edges before editing.',
    );
  const root = parseSvg(before);
  const all = elements(root);
  if (all.some((e) => e.hasAttribute('transform')))
    throw new RangeError('Editing transformed groups requires flattening their coordinates first.');
  const original = new Map(all.map((e) => [e.getAttribute('id'), e]));
  const byId = (id: string) => {
    const e = original.get(id);
    if (!e) throw new RangeError('Missing element ' + id);
    return e;
  };
  const nodes = graph.nodes.map((n) => chartNode(byId(n.id), n.label));
  const resolve = (key?: string) => {
    const exact = nodes.find((n) => n.id === key);
    const matches = exact
      ? [exact]
      : nodes.filter((n) => n.label === key || n.label.split(/\r?\n/)[0] === key);
    if (matches.length !== 1) throw new RangeError('Choose a unique node ID for ' + String(key));
    return matches[0]!;
  };
  const drop = new Set<string>();
  const removedEdges = new Set<string>();
  const addEdges: GraphEdge[] = [];
  const context: ChartNode[] = [];
  let newNode: ChartNode | undefined;
  let template: ChartNode | undefined;
  let rename: ChartNode | undefined;
  let keepLabelLayout = false;
  let lineEdit: ReturnType<typeof renameLine> | undefined;
  let edgeColor: string | undefined;
  let previousRoute: Element[] = [];
  let autoDirection: 'right' | 'down' | undefined;
  const fresh = (base: string) => {
    let result = base,
      i = 1;
    while (original.has(result) || addEdges.some((e) => e.id === result)) result = base + '-' + i++;
    return result;
  };
  const removeEdge = (e: GraphEdge) => {
    drop.add(e.id);
    removedEdges.add(e.id);
    edgeColor ??=
      elements(byId(e.id))
        .find((n) => n.getAttribute('data-dsh-part') === 'route')
        ?.getAttribute('stroke') ?? undefined;
  };
  if (req.operation === 'merge_inputs') {
    const from = resolve(req.from),
      to = resolve(req.to),
      inputs = req.inputs;
    if (
      !inputs ||
      inputs.length < 2 ||
      !inputs.every(validPortName) ||
      new Set(inputs).size !== inputs.length
    )
      throw new RangeError('Provide two or more different input names.');
    context.push(from, to);
    for (const name of inputs) {
      const direct = graph.edges.filter(
        (e) => e.from === from.id && e.to === to.id && e.inputs?.includes(name),
      );
      const proxies = nodes.filter(
        (n) =>
          n.label === name &&
          graph.edges.some((e) => e.from === from.id && e.to === n.id) &&
          graph.edges.some((e) => e.from === n.id && e.to === to.id),
      );
      if (direct.length + proxies.length !== 1)
        throw new RangeError(
          'Missing or ambiguous ' + name + ' path from ' + from.id + ' to ' + to.id + '.',
        );
      if (direct.length) {
        const edge = direct[0]!;
        if (edge.inputs!.some((n) => !inputs.includes(n)))
          throw new RangeError('An existing group also carries other ports: ' + edge.id);
        removeEdge(edge);
      } else {
        const proxy = proxies[0]!;
        const incident = graph.edges.filter((e) => e.from === proxy.id || e.to === proxy.id);
        if (incident.length !== 2 || incident.some((e) => e.inputs))
          throw new RangeError('Port node has additional connections: ' + proxy.id);
        incident.forEach(removeEdge);
        drop.add(proxy.id);
        context.push(proxy);
      }
    }
    addEdges.push({ id: fresh(from.id + '--' + to.id), from: from.id, to: to.id, inputs });
  } else if (req.operation === 'reshape') {
    rename = resolve(req.nodeId);
    const { x, y, width, height } = req.bounds;
    checkPlacement(
      req.bounds,
      {
        x: 0,
        y: 0,
        width: Number(root.getAttribute('width')),
        height: Number(root.getAttribute('height')),
      },
      [...nodes.filter((n) => n !== rename), ...captionBoxes(root)],
    );
    if (width >= rename.width && height >= rename.height) {
      // Translating a card should not cause its carefully positioned text to be typeset again.
      const dx = x - rename.x,
        dy = y - rename.y + (height - rename.height) / 2;
      for (const row of elements(byId(rename.id)).filter((el) => el.localName === 'text')) {
        const anchor = row.getAttribute('text-anchor');
        const offset = anchor === 'middle' ? 0.5 : anchor === 'end' ? 1 : 0;
        const shiftX = dx + offset * (width - rename.width);
        if (shiftX) row.setAttribute('x', String(Number(row.getAttribute('x')) + shiftX));
        if (dy) row.setAttribute('y', String(Number(row.getAttribute('y')) + dy));
      }
      keepLabelLayout = true;
    }
    Object.assign(rename, { x, y, width, height });
    context.push(rename);
    // Route incident edges together so parallel edges share port allocation.
    for (const edge of graph.edges) {
      if (edge.from === rename.id || edge.to === rename.id) {
        removeEdge(edge);
        addEdges.push(edge);
      }
    }
    const inputs = addEdges.filter((edge) => edge.inputs && edge.to === rename!.id);
    if (inputs.length > 1) {
      const sources = inputs.map((edge) => resolve(edge.from));
      if (sources.every((n) => n.x + n.width <= x)) autoDirection = 'right';
      else if (sources.every((n) => n.y + n.height <= y)) autoDirection = 'down';
    }
    checkInsertSpace(
      rename,
      graph.edges.filter((e) => !removedEdges.has(e.id)).map((e) => byId(e.id)),
    );
    const group = byId(rename.id);
    const body = bodyOf(group)!;
    for (const [k, v] of Object.entries(shapeGeometry(body.tagName, rename)))
      body.setAttribute(k, v);
    for (const accent of elements(group).filter(
      (e) => e.getAttribute('data-dsh-part') === 'accent',
    )) {
      if (height < 24) throw new RangeError('带色条的节点高度至少为 24。');
      accent.setAttribute('x', String(x + 5));
      accent.setAttribute('y', String(y + 9));
      accent.setAttribute('height', String(height - 18));
    }
  } else if (req.operation === 'title') {
    rename = resolve(req.nodeId);
    context.push(rename);
    // Keep XML formatting when the first logical line fits. Wrapped titles need a new layout.
    try {
      lineEdit = renameLine(before, byId(rename.id), rename, 1, req.label);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
    rename.label = lineEdit?.label ?? rename.label.replace(/^[^\r\n]*/, () => req.label);
  } else if (req.operation === 'rename') {
    rename = resolve(req.nodeId);
    if (!req.label?.trim()) throw new RangeError('Provide a new label.');
    context.push(rename);
    if (req.labelLine !== undefined)
      lineEdit = renameLine(before, byId(rename.id), rename, req.labelLine, req.label);
    rename.label = lineEdit?.label ?? req.label;
  } else {
    const old = graph.edges.find((e) => e.id === req.edgeId);
    if (!old) throw new RangeError('Choose an existing edge ID.');
    const from = resolve(req.from ?? old.from),
      to = resolve(req.to ?? old.to);
    context.push(resolve(old.from), resolve(old.to), from, to);
    removeEdge(old);
    if (req.operation === 'reconnect' || req.operation === 'insert')
      previousRoute = elements(byId(old.id)).filter(
        (e) => e.getAttribute('data-dsh-part') === 'route',
      );
    if (req.operation === 'reconnect') {
      addEdges.push({ ...old, from: from.id, to: to.id });
    } else if (req.operation === 'insert') {
      if (!req.nodeId || !req.label?.trim() || original.has(req.nodeId) || req.from || req.to)
        throw new RangeError(
          'Supply a new node ID and label, keeping the existing edge endpoints.',
        );
      const inserted = insertion(
        root,
        req,
        from,
        to,
        nodes,
        graph.edges.filter((e) => e.id !== old.id).map((e) => byId(e.id)),
      );
      const n = inserted.node;
      template = inserted.template;
      newNode = n;
      nodes.push(n);
      context.push(n);
      addEdges.push(
        { id: fresh(from.id + '--' + n.id), from: from.id, to: n.id },
        { ...old, from: n.id },
      );
    } else throw new RangeError('Unknown editing operation.');
  }
  const kept = nodes.filter((n) => !drop.has(n.id));
  const expectedEdges = [...graph.edges.filter((e) => !removedEdges.has(e.id)), ...addEdges];
  indexFlowchart({ nodes: kept, edges: expectedEdges });
  const presentation = all.some(
    (e) => e.parentNode === root && e.getAttribute('data-dsh-theme') === 'presentation',
  );
  const scratch = memorySession('');
  if (!lineEdit) {
    const style =
      req.connectorStyle === 'straight'
        ? 'angular'
        : (req.connectorStyle ??
          (previousRoute.some((e) => e.localName === 'path')
            ? previousRoute.length === 1
              ? 'arc'
              : 'rounded'
            : 'angular'));
    const edgeStyles =
      req.operation === 'reshape'
        ? addEdges.map((edge) => {
            const route = elements(byId(edge.id)).filter(
              (e) => e.getAttribute('data-dsh-part') === 'route',
            );
            const style = route.some((e) => e.localName === 'path')
              ? route.length === 1
                ? 'arc'
                : 'rounded'
              : 'angular';
            return { ids: [edge.id], style } as const;
          })
        : undefined;
    const neighbours =
      style === 'arc' || edgeStyles?.some((rule) => rule.style === 'arc')
        ? connectorSegments(
            edgeTargets(root, []).filter((e) => !e.artwork && !removedEdges.has(e.id)),
          )
        : [];
    await new SvgTools(scratch.session).createFlowchart(
      {
        path: 'generated.svg',
        theme: presentation ? 'presentation' : undefined,
        width: Number(root.getAttribute('width')),
        height: Number(root.getAttribute('height')),
        nodes: kept,
        edges: addEdges,
        edgeStyles,
        autoDirection,
        connectorStyle: style,
      },
      neighbours,
    );
  }
  const generated = lineEdit ? root : parseSvg(scratch.contents());
  const resultElements = new Map(elements(generated).map((e) => [e.getAttribute('id'), e]));
  const taken = new Set(
    all.filter((e) => !drop.has(e.getAttribute('id')!)).map((e) => e.getAttribute('id')),
  );
  const generatedId = (e: Element) => {
    const id = e.getAttribute('id')!;
    let name = id,
      i = 1;
    while (taken.has(name)) name = id + '-edit-' + i++;
    taken.add(name);
    e.setAttribute('id', name);
  };
  const top = (id: string) => {
    const element = byId(id);
    if (element.parentNode !== root)
      throw new RangeError('Local edits require top-level native chart groups: ' + id);
    return element;
  };
  const untouched = Array.from(root.childNodes)
    .filter((e): e is Element => e.nodeType === 1)
    .filter((e) => !drop.has(e.getAttribute('id')!) && e.getAttribute('id') !== rename?.id)
    .map((e) => ({ id: e.getAttribute('id'), xml: serialize(e) }));
  const changedElements: Element[] = [];
  if (rename && (lineEdit || keepLabelLayout)) {
    changedElements.push(top(rename.id));
  } else if (rename) {
    const old = top(rename.id);
    const oldLabels = Array.from(old.getElementsByTagName('text')).filter(
      (e) =>
        e.parentNode === old &&
        (e.getAttribute('id') === rename!.id + '-label' ||
          e.getAttribute('data-dsh-part') === 'label-continuation'),
    );
    const labels = Array.from(resultElements.get(rename.id)!.getElementsByTagName('text'));
    const previous = logicalLines(oldLabels);
    for (const [i, line] of logicalLines(labels).entries()) {
      const prior = previous[i];
      for (const [j, label] of line.entries()) {
        const original = prior?.[j] ?? prior?.at(-1) ?? oldLabels[0]!;
        inheritTypography(original, label);
        const size = Number(original.getAttribute('font-size'));
        if (prior && size > 0 && size < Number(label.getAttribute('font-size')))
          label.setAttribute('font-size', String(size));
      }
    }
    for (const el of oldLabels) {
      taken.delete(el.getAttribute('id'));
      old.removeChild(el);
    }
    for (const label of labels) {
      generatedId(label);
      old.appendChild(root.ownerDocument!.importNode(label, true));
    }
    changedElements.push(old);
  }
  if (addEdges.length) {
    const anchor = top([...removedEdges][0]!);
    for (const edge of addEdges) {
      const g = resultElements.get(edge.id)!;
      if (req.operation === 'reshape') {
        previousRoute = elements(byId(edge.id)).filter(
          (e) => e.getAttribute('data-dsh-part') === 'route',
        );
        edgeColor = previousRoute[0]?.getAttribute('stroke') ?? undefined;
      }
      if (req.operation === 'reconnect') {
        const route = elements(g).filter((e) => e.getAttribute('data-dsh-part') === 'route');
        verifyEditStyle(
          req.connectorStyle,
          route.length,
          route.filter((e) => e.localName === 'path').length,
        );
      }
      for (const part of elements(g)) {
        if (previousRoute.length && part.hasAttribute('stroke')) {
          const old = previousRoute[0]!;
          if (old.hasAttribute('stroke-width'))
            part.setAttribute('stroke-width', old.getAttribute('stroke-width')!);
          if (
            part.getAttribute('data-dsh-part') === 'route' &&
            old.hasAttribute('stroke-dasharray')
          )
            part.setAttribute('stroke-dasharray', old.getAttribute('stroke-dasharray')!);
        }
        const prior = part.localName === 'text' ? original.get(part.getAttribute('id')) : undefined;
        generatedId(part);
        if (edgeColor && part.hasAttribute('stroke')) part.setAttribute('stroke', edgeColor);
        if (edgeColor && part.localName === 'text') part.setAttribute('fill', edgeColor);
        if (prior?.localName === 'text' && req.operation === 'reshape')
          inheritTypography(prior, part);
      }
      const inserted = root.ownerDocument!.importNode(g, true);
      root.insertBefore(inserted, req.operation === 'reshape' ? top(edge.id) : anchor);
      changedElements.push(inserted);
    }
    for (const id of drop) root.removeChild(top(id));
    if (newNode) {
      const g = resultElements.get(newNode.id)!;
      inheritNodeStyle(g, byId(template!.id), newNode);
      for (const part of elements(g))
        if (taken.has(part.getAttribute('id')))
          throw new RangeError('Node decoration ID collision.');
      const inserted = root.ownerDocument!.importNode(g, true);
      root.appendChild(inserted);
      changedElements.push(inserted);
    }
  }
  const after = lineEdit?.source ?? serialize(root);
  const outputGroups = new Map(elements(parseSvg(after)).map((e) => [e.getAttribute('id'), e]));
  const changedUnrelated = untouched.filter(({ id, xml }) => {
    const group = outputGroups.get(id);
    return !group || serialize(group) !== xml;
  });
  if (changedUnrelated.length)
    throw new RangeError('Unexpected change to preserved group: ' + changedUnrelated[0]!.id);
  const checked = await nativeGraph(after);
  const edgeKey = (e: GraphEdge) => JSON.stringify([e.id, e.from, e.to, e.inputs ?? []]);
  const actual = new Set(checked.graph.edges.map(edgeKey));
  if (
    checked.warnings.length ||
    checked.graph.unresolvedEdges.length ||
    actual.size !== expectedEdges.length ||
    expectedEdges.some((e) => !actual.has(edgeKey(e))) ||
    checked.graph.nodes.length !== kept.length ||
    kept.some((n) => !checked.graph.nodes.some((x) => x.id === n.id && x.label === n.label))
  )
    throw new RangeError('Candidate failed geometric or label verification.');
  return {
    after,
    context,
    removed: [...drop].map(byId),
    added: changedElements,
    lineEdit,
    graph: checked.graph,
    warnings: checked.warnings,
    details: {
      ...(template ? { styleFrom: template.id } : {}),
      removedEdges: [...removedEdges],
      addedEdges: addEdges,
      removedPortNodes: [...drop].filter((id) => !removedEdges.has(id)),
      ...(rename || newNode ? { changedNode: (rename ?? newNode)!.id } : {}),
      unrelatedNodesMoved: changedUnrelated.length,
    },
  };
}
