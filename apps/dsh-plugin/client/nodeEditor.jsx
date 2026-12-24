import React, { useLayoutEffect, useRef, useState } from 'react';
import { editNode } from '../src/directEdit.ts';
import { artworkBoxes } from '../src/artworkEndpoints.ts';
import { StylePanel } from './stylePanel.jsx';
import { ReviewPanel } from './reviewPanel.jsx';
import { contrast } from '../src/stylePreview.ts';
import { snapBounds } from '../src/alignNodes.ts';

const titleOf = (node) => (node.artwork ? node.title : node.label.split('\n')[0]);
function point(event, matrix) {
  return new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
}

export function NodeEditor({ scene, selectedId, path, fileActions, close, css, inspectScene }) {
  const [history, setHistory] = useState([scene]);
  const [cursor, setCursor] = useState(0);
  const [selected, setSelected] = useState(selectedId);
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [styling, setStyling] = useState(false);
  const [panel, setPanel] = useState(null);
  const [saved, setSaved] = useState(scene.source);
  const [ghost, setGhost] = useState();
  const [text, setText] = useState(null);
  const [asset, setAsset] = useState();
  const drag = useRef(null),
    label = useRef(null),
    busy = useRef(false);
  const current = history[cursor];
  const { nodes, source, box } = current;
  const [x, y, width, height] = box;
  const active = nodes.find((n) => n.id === selected);
  const rect = active && artworkBoxes([active])[0];
  const dirty = source !== saved;
  const ready = asset?.source === source && !pending;
  const color = active?.body.getAttribute('fill') ?? '';
  const draft = text !== null && text !== titleOf(active);
  const lowContrast =
    active &&
    /^#[0-9a-f]{6}$/i.test(color) &&
    Array.from(active.body.parentNode.children).some((el) => {
      const ink = el.getAttribute('fill');
      return el.localName === 'text' && /^#[0-9a-f]{6}$/i.test(ink) && contrast(ink, color) < 4.5;
    });

  useLayoutEffect(() => {
    const blob = new Blob([source], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    setAsset({ source, blob, url });
    return () => URL.revokeObjectURL(url);
  }, [source]);
  function select(node) {
    if (busy.current || (draft && node.id !== selected)) {
      if (draft) setNotice('请先应用文字，或按 Esc 取消。');
      return false;
    }
    if (selected !== node.id) setText(null);
    setSelected(node.id);
    setNotice('');
    setDiscard(false);
    return true;
  }
  function cancelDrag() {
    drag.current = null;
    setGhost(undefined);
  }
  function step(to) {
    if (!ready || draft || !history[to]) return;
    cancelDrag();
    setCursor(to);
    setNotice('');
    setDiscard(false);
    setText(null);
  }
  async function commit(after, insertedId) {
    if (after === source) return;
    const next = await inspectScene(new TextEncoder().encode(after));
    if (
      !next ||
      next.nodes.length !== nodes.length + (insertedId ? 1 : 0) ||
      (insertedId && next.nodes.at(-1)?.id !== insertedId) ||
      nodes.some((n, i) => next.nodes[i]?.id !== n.id)
    )
      throw new Error('无法核对修改结果。');
    const versions = [...history.slice(0, cursor + 1), next].slice(-21);
    if (insertedId) setSelected(insertedId);
    setText(null);
    setHistory(versions);
    setCursor(versions.length - 1);
  }
  async function apply(change) {
    if (!ready || busy.current || !active) return;
    busy.current = true;
    setPending(true);
    setNotice('');
    setDiscard(false);
    try {
      const after = await editNode(source, active.id, change);
      await commit(after);
      setText(null);
    } catch (error) {
      setNotice(
        /[\u4e00-\u9fff]/.test(error.message)
          ? error.message
          : '无法安全完成修改，请检查节点间距、文字或连线。',
      );
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  async function save() {
    if (!ready || draft || busy.current) return;
    const name =
      path
        .split('/')
        .pop()
        .replace(/\.svg$/i, '') + '-编辑.svg';
    setPending(true);
    busy.current = true;
    try {
      const result = await fileActions.save(
        { name, url: asset.url, mediaType: 'image/svg+xml', read: async () => asset.blob },
        fileActions.canSaveAs ? 'saveAs' : 'download',
      );
      if (result.status === 'saved') {
        setSaved(source);
        setNotice('副本已保存 · ' + (result.path || name));
      } else setNotice(result.status === 'requested' ? '已请求下载，请确认副本。' : '已取消保存。');
    } catch {
      setNotice('无法保存，请重试。');
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function start(event, node, resize = false) {
    if (event.button !== 0 || !ready || drag.current || !select(node) || draft) return;
    const bounds = artworkBoxes([node])[0];
    if (!bounds) return;
    const matrix = event.currentTarget.ownerSVGElement.getScreenCTM().inverse();
    event.preventDefault();
    if (!resize) event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      bounds,
      resize,
      matrix,
      origin: point(event, matrix),
      id: event.pointerId,
      peers: artworkBoxes(nodes).filter((n) => n.id !== node.id),
      circle: node.shape === 'circle',
    };
  }
  function move(event, finish = false) {
    const d = drag.current;
    if (!d || event.pointerId !== d.id) return;
    const p = point(event, d.matrix);
    const dx = Math.round(p.x - d.origin.x),
      dy = Math.round(p.y - d.origin.y);
    const { x, y, width, height } = d.bounds;
    const raw = d.resize
      ? { x, y, width: width + dx, height: height + (d.circle ? dx : dy) }
      : { x: x + dx, y: y + dy, width, height };
    const tolerance =
      event.altKey || (d.resize && d.circle)
        ? 0
        : Math.min(12, 5 * Math.hypot(d.matrix.a, d.matrix.b));
    const { box: next, guides } = snapBounds(
      raw,
      d.peers,
      { x: box[0], y: box[1], width: box[2], height: box[3] },
      tolerance,
      d.resize,
      [...(dx ? ['x'] : []), ...(dy ? ['y'] : [])],
    );
    if (!finish) {
      setGhost({ ...next, guides });
      return;
    }
    cancelDrag();
    if (next.x !== x || next.y !== y || next.width !== width || next.height !== height)
      apply({ bounds: next });
  }
  function keyboard(event, node) {
    if (event.key !== 'Enter' && !event.key.startsWith('Arrow')) return;
    if (!select(node)) return;
    if (event.key === 'Enter') label.current?.select();
    const bounds = artworkBoxes([node])[0];
    if (!bounds || draft || !event.key.startsWith('Arrow')) return;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1;
    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
    const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
    apply({ bounds: { ...bounds, x: bounds.x + dx, y: bounds.y + dy } });
  }

  if (panel)
    return (
      <ReviewPanel
        {...{ current, active, commit, css }}
        originalUrl={asset.url}
        inserting={panel === 'insert'}
        close={() => setPanel(null)}
      />
    );
  function showPanel(name) {
    cancelDrag();
    setNotice('');
    setDiscard(false);
    setPanel(name);
  }
  if (styling)
    return (
      <StylePanel
        {...{ current, active, commit, css }}
        originalUrl={asset.url}
        close={() => setStyling(false)}
      />
    );
  return (
    <section
      className="dsh-edge-editor"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          cancelDrag();
          setDiscard(false);
          setText(null);
          setNotice('');
        }
        if (
          event.target.tagName !== 'INPUT' &&
          (event.ctrlKey || event.metaKey) &&
          event.key.toLowerCase() === 'z'
        ) {
          event.preventDefault();
          step(cursor + (event.shiftKey ? 1 : -1));
        }
      }}
    >
      <style>{css}</style>
      <div className="edge-panel">
        <div className="node-tools" role="group" aria-label="本地编辑">
          <button
            type="button"
            disabled={!ready}
            onClick={() => (dirty || draft ? setDiscard(true) : close())}
          >
            返回点选
          </button>
          <button
            type="button"
            disabled={!cursor || !ready || draft}
            onClick={() => step(cursor - 1)}
          >
            撤销
          </button>
          <button
            type="button"
            disabled={cursor === history.length - 1 || !ready || draft}
            onClick={() => step(cursor + 1)}
          >
            重做
          </button>
          <button
            type="button"
            className="style-open"
            disabled={!ready || draft}
            onClick={() => {
              cancelDrag();
              setDiscard(false);
              setNotice('');
              setStyling(true);
            }}
          >
            美化预览
          </button>
          <button
            type="button"
            className="style-open"
            disabled={!ready || draft}
            onClick={() => showPanel('review')}
          >
            视觉检查
          </button>
          {current.edges.some((e) => !e.artwork || (e.reconnectable && e.from && e.to)) && (
            <button type="button" disabled={!ready || draft} onClick={() => showPanel('insert')}>
              插入节点
            </button>
          )}
          {fileActions && (
            <button
              type="button"
              className="save-copy"
              disabled={!ready || draft || source === scene.source}
              onClick={save}
            >
              另存 SVG
            </button>
          )}
        </div>
        {discard && (
          <div className="node-tools">
            放弃未保存的修改？
            <button type="button" onClick={close}>
              放弃并返回
            </button>
            <button type="button" onClick={() => setDiscard(false)}>
              继续编辑
            </button>
          </div>
        )}
        <form
          className="node-tools"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft) apply({ label: text });
          }}
        >
          <input
            type="text"
            ref={label}
            aria-label="节点标题"
            placeholder="双击节点改标题"
            value={text ?? (active ? titleOf(active) : '')}
            disabled={!ready || !active}
            onChange={(e) => setText(e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
          />
          <button type="submit" disabled={!draft || !ready}>
            应用文字
          </button>
          <label className="node-color">
            填色
            <input
              aria-label="节点填色"
              type="color"
              disabled={!active || !ready || draft}
              value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#ffffff'}
              onChange={(event) => apply({ fill: event.target.value })}
            />
          </label>
        </form>
        <div className="edge-status" role="status">
          {notice ||
            (pending
              ? '处理中…'
              : ghost
                ? [ghost.x, ghost.y].join(', ') +
                  ' · ' +
                  ghost.width +
                  ' × ' +
                  ghost.height +
                  (ghost.guides.length
                    ? ' · ' +
                      (ghost.guides.some((g) => g.spacing) ? '等间距' : '对齐') +
                      ' · Alt 自由拖动'
                    : '')
                : draft
                  ? '回车应用文字，Esc 取消。'
                  : lowContrast
                    ? '文字和底色接近，可用「原色精修」提高对比度。'
                    : (dirty ? '未保存 · ' : '') +
                      (active
                        ? active.id +
                          (rect ? ' · 拖动移动，右下角缩放。' : ' · 带变换的节点可改标题和填色。')
                        : '双击改标题，拖动节点调整位置。'))}
        </div>
      </div>
      <svg
        viewBox={box.join(' ')}
        aria-label="SVG 本地编辑"
        aria-busy={!ready}
        className="node-canvas"
        onPointerMove={(e) => move(e)}
        onPointerUp={(e) => move(e, true)}
        onPointerCancel={cancelDrag}
        onLostPointerCapture={cancelDrag}
      >
        <image href={asset?.url} {...{ x, y, width, height }} preserveAspectRatio="none" />
        {nodes.map((node) => {
          const Shape = node.shape;
          return (
            <Shape
              key={node.id}
              {...node.geometry}
              role="button"
              tabIndex={0}
              aria-label={node.title + ' · ' + node.id}
              aria-pressed={node === active}
              data-node-id={node.id}
              className="node-target"
              vectorEffect="non-scaling-stroke"
              fill="transparent"
              onPointerDown={(e) => start(e, node)}
              onDoubleClick={() => {
                if (select(node)) label.current?.select();
              }}
              onFocus={() => select(node)}
              onKeyDown={(e) => keyboard(e, node)}
            />
          );
        })}
        {rect && (
          <rect
            data-resize="true"
            width="12"
            height="12"
            rx="2"
            x={rect.x + rect.width - 6}
            y={rect.y + rect.height - 6}
            onPointerDown={(e) => start(e, active, true)}
          />
        )}
        {ghost?.guides.map(({ spacing, ...line }, i) => (
          <line
            key={i}
            {...line}
            pointerEvents="none"
            data-guide={spacing ? 'spacing' : 'align'}
            stroke={spacing ? '#db691f' : '#b42db5'}
            strokeWidth={spacing ? 2 : 1.5}
            strokeDasharray={spacing ? 'none' : '5 3'}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {ghost && (
          <rect
            x={ghost.x}
            y={ghost.y}
            width={Math.max(1, ghost.width)}
            height={Math.max(1, ghost.height)}
            className="node-ghost"
            pointerEvents="none"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
    </section>
  );
}
