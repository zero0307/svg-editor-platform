import React, { useLayoutEffect, useMemo, useState } from 'react';
import { stylePreview } from '../src/stylePreview.ts';

const options = [
  { id: 'polish', name: '原色精修', colors: ['#E9EFF6', '#93A3B7', '#344D67'] },
  { id: 'jade', name: '松石', colors: ['#F6F7F1', '#086B5C', '#E6A66F'] },
  { id: 'night', name: '夜蓝', colors: ['#101B30', '#73E2C4', '#C6C2FC'] },
];

export function StylePanel({ current, originalUrl, active, commit, close, css }) {
  const [mode, setMode] = useState('polish');
  const [local, setLocal] = useState(false);
  const [compare, setCompare] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState('');
  const [url, setUrl] = useState();
  const preview = useMemo(() => {
    try {
      return stylePreview(current.source, mode, local ? active?.id : undefined);
    } catch {
      return null;
    }
  }, [current, mode, local, active]);
  const changed = preview && preview.source !== current.source;
  useLayoutEffect(() => {
    setCompare(false);
    setFailure('');
    if (!changed) {
      setUrl(undefined);
      return;
    }
    const href = URL.createObjectURL(new Blob([preview.source], { type: 'image/svg+xml' }));
    setUrl(href);
    return () => URL.revokeObjectURL(href);
  }, [preview, changed]);
  const before = compare || !changed;
  async function accept() {
    if (pending || before) return;
    setPending(true);
    try {
      await commit(preview.source);
      close();
    } catch {
      setFailure('无法核对美化结果，已保留原图。');
      setPending(false);
    }
  }
  const counts =
    preview &&
    [
      preview.changed && '调整 ' + preview.changed + ' 个节点',
      preview.corrected && '改善 ' + preview.corrected + ' 处文字对比度',
      preview.slide && '同步调整画布和连线',
      preview.skipped && '保留 ' + preview.skipped + ' 个复杂节点',
    ]
      .filter(Boolean)
      .join(' · ');
  return (
    <section
      className="dsh-edge-editor"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !pending) close();
      }}
    >
      <style>{css}</style>
      <div className="edge-panel">
        <div className="node-tools">
          <button type="button" disabled={pending} onClick={close}>
            取消
          </button>
          <button
            type="button"
            disabled={!changed || pending}
            aria-pressed={compare}
            onClick={() => setCompare(!compare)}
          >
            {compare ? '查看效果' : '查看美化前'}
          </button>
          <button
            type="button"
            className="save-copy"
            disabled={pending || before || !url}
            onClick={accept}
          >
            应用美化
          </button>
        </div>
        <div className="node-tools" role="group" aria-label="美化方案">
          {options.map((p) => (
            <button
              key={p.id}
              type="button"
              className="style-option"
              aria-pressed={mode === p.id}
              disabled={pending}
              onClick={() => {
                setMode(p.id);
                setCompare(false);
              }}
            >
              <span aria-hidden="true">
                {p.colors.map((color) => (
                  <i key={color} style={{ backgroundColor: color }} />
                ))}
              </span>
              {p.name}
            </button>
          ))}
          {active && (
            <label className="style-local">
              <input
                type="checkbox"
                disabled={pending}
                checked={local}
                onChange={(e) => setLocal(e.target.checked)}
              />
              仅选中节点
            </label>
          )}
        </div>
        <div className="edge-status" role="status">
          {failure ||
            (!preview
              ? '无法安全美化，已保留原图。'
              : compare
                ? '正在查看美化前的版本。'
                : changed
                  ? counts
                  : preview.skipped
                    ? '为保留插画细节，已跳过复杂样式。'
                    : '当前样式无需调整。')}
        </div>
      </div>
      <img
        className="node-canvas"
        src={before ? originalUrl : url}
        alt={before ? '美化前' : '美化效果'}
      />
    </section>
  );
}
