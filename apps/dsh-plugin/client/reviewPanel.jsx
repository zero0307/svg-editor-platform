import React, { useState, useMemo, useLayoutEffect } from 'react';
import { inspectVisual } from '../src/visualCheck.ts';
import { repairVisual } from '../src/visualRepair.ts';
import { prepareNativeEdit } from '../src/nativeEditCandidate.ts';
import { insertArtwork } from '../src/insertArtwork.ts';

const labels = {
  overflow: '文字溢出',
  outside: '画布越界',
  overlap: '节点重叠',
  contrast: '文字对比度',
  alignment: '未对齐',
  obstruction: '连线穿框',
  crossing: '连线交叉',
};
function newId(scene) {
  const document = scene.nodes[0].body.ownerDocument;
  let i = 1;
  while (
    ['', '-in', '-rect', '-ellipse', '-label', '-accent'].some((s) =>
      document.getElementById('step-' + i + s),
    )
  )
    i++;
  return 'step-' + i;
}

export function ReviewPanel({ current, originalUrl, active, commit, close, css, inserting }) {
  const { source, box, nodes } = current;
  const review = useMemo(() => {
    try {
      return inspectVisual(source);
    } catch {
      return null;
    }
  }, [source]);
  const issues = review?.report.issues ?? [];
  const routes = current.edges
    .filter((e) => !e.artwork || (e.reconnectable && e.from && e.to))
    .sort(
      (a, b) =>
        Number(a.element.hasAttribute('data-dsh-inputs')) -
        Number(b.element.hasAttribute('data-dsh-inputs')),
    );
  const [edge, setEdge] = useState(
    routes.find((e) => active && e.from === active.id)?.id ?? routes[0]?.id,
  );
  const [template, setTemplate] = useState(active?.id ?? '');
  const [label, setLabel] = useState('');
  const [key, setKey] = useState(issues[0]?.key);
  const [preview, setPreview] = useState();
  const [before, setBefore] = useState(false);
  const [url, setUrl] = useState();
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const focus = issues.find((i) => i.key === key);
  const id = inserting ? newId(current) : null;
  const [x, y, width, height] = box;
  const name = (id) => nodes.find((n) => n.id === id)?.title ?? id;

  useLayoutEffect(() => {
    if (!preview) {
      setUrl(undefined);
      return;
    }
    const href = URL.createObjectURL(new Blob([preview.source], { type: 'image/svg+xml' }));
    setUrl(href);
    return () => URL.revokeObjectURL(href);
  }, [preview]);
  function back() {
    if (pending) return;
    if (!preview) return close();
    setPreview(undefined);
    setBefore(false);
    setNotice('');
  }
  async function run(action) {
    if (pending) return;
    setPending(true);
    setNotice('');
    try {
      if (action === 'accept') {
        await commit(preview.source, id);
        close();
      } else if (inserting) {
        const result = routes.find((e) => e.id === edge)?.artwork
          ? insertArtwork(source, edge, id, label.trim(), template)
          : await prepareNativeEdit(source, {
              operation: 'insert',
              path: 'source.svg',
              output: 'preview.svg',
              edgeId: edge,
              nodeId: id,
              label: label.trim(),
              styleFrom: template || undefined,
            });
        const next = inspectVisual(result.after);
        const old = new Set(issues.map((i) => i.key));
        const problems = next.report.issues.filter((i) => !old.has(i.key));
        setPreview({
          source: result.after,
          message:
            '沿用「' +
            name(result.details.styleFrom) +
            '」的样式 · ' +
            id +
            (problems.length
              ? ' · 请核对 ' + problems.length + ' 处提示，含' + labels[problems[0].kind]
              : ''),
        });
      } else {
        const result = await repairVisual(source, action === 'one' ? key : undefined);
        if (result.source === source) {
          setNotice('未找到能通过复检的修改，原图已保留。请手动调整。');
        } else {
          setPreview({
            source: result.source,
            message:
              '已修复 ' +
              result.resolved.length +
              ' 处 · 剩余 ' +
              result.report.issues.length +
              ' 处' +
              (result.limited ? ' · 可继续分批检查' : ''),
          });
        }
      }
    } catch (error) {
      setNotice(
        /[\u4e00-\u9fff]/.test(error.message)
          ? error.message
          : inserting
            ? '空间不足或无法安全连接，请换一条线或样式来源。'
            : '复检未通过，保留当前版本。',
      );
    } finally {
      setPending(false);
    }
  }
  const all = issues.filter((i) => i.fixable).length;
  return (
    <section
      className="dsh-edge-editor"
      onKeyDown={(e) => {
        if (e.key === 'Escape') back();
      }}
    >
      <style>{css}</style>
      <div className="edge-panel">
        <div className="node-tools">
          <button type="button" disabled={pending} onClick={back}>
            {preview ? '返回调整' : '返回编辑'}
          </button>
          {preview ? (
            <>
              <button type="button" disabled={pending} onClick={() => setBefore(!before)}>
                {before ? '查看效果' : '查看修改前'}
              </button>
              <button
                type="button"
                className="save-copy"
                disabled={pending || before || !url}
                onClick={() => run('accept')}
              >
                {inserting ? '应用插入' : '应用修复'}
              </button>
            </>
          ) : inserting ? (
            <>
              <strong>插入节点</strong>
              <button
                type="button"
                className="save-copy"
                disabled={!label.trim() || !edge || pending}
                onClick={() => run('insert')}
              >
                预览插入
              </button>
            </>
          ) : (
            <>
              <strong>视觉检查 · {issues.length} 处</strong>
              <button
                type="button"
                disabled={!focus?.fixable || pending}
                onClick={() => run('one')}
              >
                修复选中项
              </button>
              <button
                type="button"
                className="save-copy"
                disabled={!all || pending}
                onClick={() => run('all')}
              >
                一键修复
              </button>
            </>
          )}
        </div>
        {!preview && inserting && (
          <div className="node-tools insert-fields">
            <input
              aria-label="新节点标题"
              type="text"
              placeholder="新节点标题"
              value={label}
              disabled={pending}
              onChange={(e) => setLabel(e.target.value)}
            />
            <select
              aria-label="插入位置"
              disabled={pending}
              value={edge}
              onChange={(e) => setEdge(e.target.value)}
            >
              {routes.map((e) => (
                <option key={e.id} value={e.id}>
                  {name(e.from)} → {name(e.to)} · {e.id}
                </option>
              ))}
            </select>
            <select
              aria-label="样式来源"
              value={template}
              disabled={pending}
              onChange={(e) => setTemplate(e.target.value)}
            >
              <option value="">自动继承邻近样式</option>
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title} · {n.id}
                </option>
              ))}
            </select>
          </div>
        )}
        {!preview && !inserting && issues.length > 0 && (
          <div className="visual-findings" role="group" aria-label="检查结果">
            {issues.map((i) => (
              <button
                key={i.key}
                type="button"
                disabled={pending}
                aria-pressed={key === i.key}
                onClick={() => {
                  setNotice('');
                  setKey(i.key);
                }}
              >
                <b>{labels[i.kind]}</b>
                <span>{i.detail}</span>
                <small>
                  {[...i.nodes, ...i.edges].join(' / ')}
                  {!i.fixable ? ' · 手动调整' : ''}
                </small>
              </button>
            ))}
          </div>
        )}
        <div className="edge-status" role="status">
          {pending
            ? '正在核对修改…'
            : notice ||
              (preview
                ? before
                  ? '正在查看修改前的版本。'
                  : preview.message
                : inserting
                  ? '所选连线将拆成两段。可预览确认位置、样式和箭头。'
                  : !review
                    ? '无法检查该文件。'
                    : [
                        issues.length ? '点击问题定位，应用前可对比。' : '已检查的项目未发现问题。',
                        ...review.report.notes,
                      ].join(' '))}
        </div>
      </div>
      <svg
        className="node-canvas"
        viewBox={box.join(' ')}
        aria-label={inserting ? '节点插入预览' : '视觉检查预览'}
      >
        <image
          href={preview && !before ? url : originalUrl}
          {...{ x, y, width, height }}
          preserveAspectRatio="none"
        />
        {!inserting && !preview && focus && (
          <>
            {review.boxes
              .filter((b) => focus.nodes.includes(b.id))
              .map((b) => (
                <rect
                  key={b.id}
                  x={b.x - 3}
                  y={b.y - 3}
                  width={b.width + 6}
                  height={b.height + 6}
                  rx="6"
                  fill="none"
                  stroke="#df6923"
                  strokeWidth="2"
                  strokeDasharray="5 3"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            {review.edges
              .filter((e) => focus.edges.includes(e.id))
              .map((e) => (
                <g key={e.id} stroke="#e16d20" strokeWidth="4" opacity=".64" fill="none">
                  {e.parts.map(({ shape: Part, geometry }, i) => (
                    <Part key={i} {...geometry} vectorEffect="non-scaling-stroke" />
                  ))}
                </g>
              ))}
          </>
        )}
      </svg>
    </section>
  );
}
