/** @jsxImportSource qi3d/dom */
// 示例页共用的页面部件：整页、标题区、右上角的提示、底下的工具条和里面的几种控件。长相在 demo.css。
import { useEffect, useRef, useState } from 'qi3d/dom';
import type { QiNode } from 'qi3d/dom';

/** 整页。dark 把字和底换成深色的一套；skin 是这一页自己的皮（一个 class，样式写在那一页的 index.html 里） */
export function Page({ dark = false, skin, children }: { dark?: boolean; skin?: string; children?: QiNode }) {
  return <div class={['page', dark && 'dark', skin].filter(Boolean).join(' ')}>{children}</div>;
}

/** 左上角：回目录的链接、标题、一段说明（children）。unit 是标题上面的一行小字编号 */
export function Hud({ title, unit, children }: { title: string; unit?: string; children?: QiNode }) {
  return (
    <header class="hud">
      <a href="../">← 砌 qi3d</a>
      {unit && <span class="unit">{unit}</span>}
      <h1>{title}</h1>
      {children != null && <p>{children}</p>}
    </header>
  );
}

/** 右上角的操作提示，一项一行 */
export function Hint({ lines }: { lines: string[] }) {
  return <div class="hint">{lines.map((line) => <div key={line}>{line}</div>)}</div>;
}

/** 底下那条工具条 */
export function Bar({ children }: { children?: QiNode }) {
  return <div class="bar">{children}</div>;
}
export const Sep = () => <span class="sep" />;
export function Stat({ children }: { children?: QiNode }) {
  return <span class="stat">{children}</span>;
}

export function Button({ onPress, class: className, disabled, children }: { onPress(): void; class?: string; disabled?: boolean; children?: QiNode }) {
  return <button class={className} disabled={disabled} onClick={onPress}>{children}</button>;
}

/** 滑块：拖的时候每动一下都报 */
export function Slider({ value, min = 0, max, label, onChange }: { value: number; min?: number; max: number; label: string; onChange(value: number): void }) {
  return <input type="range" min={min} max={max} value={String(value)} aria-label={label} onInput={(e) => onChange(Number(e.currentTarget.value))} />;
}

/** 按下去会保持的按钮 */
export function Toggle({ pressed, onPress, label, children }: { pressed: boolean; onPress(): void; label?: string; children?: QiNode }) {
  return <button aria-pressed={pressed} aria-label={label} onClick={onPress}>{children}</button>;
}

/** 几个里选一个 */
export function Choice<T extends string | number>({ options, value, onPick }: { options: { value: T; label: string }[]; value: T; onPick(value: T): void }) {
  return options.map((o) => <Toggle key={o.value} pressed={o.value === value} onPress={() => onPick(o.value)}>{o.label}</Toggle>);
}

/** 一个色块 */
export function Swatch({ color, pressed, onPress }: { color: string; pressed: boolean; onPress(): void }) {
  return <button class="swatch" style={{ '--c': color }} aria-label={`颜色 ${color}`} aria-pressed={pressed} onClick={onPress} />;
}

/** 要点两下才算数的按钮：第一下只换成确认字样，三秒不点、或者焦点走了，就算了 */
export function Confirm({ label, onConfirm, class: className }: { label: string; onConfirm(): void; class?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(timer);
  }, [armed]);
  return (
    <button
      type="button" class={className} onBlur={() => setArmed(false)}
      onClick={() => {
        if (armed) onConfirm();
        setArmed(!armed);
      }}
    >
      {armed ? `确认${label}？` : label}
    </button>
  );
}

/** 整个窗口里按下某个键时做一件事 */
export function useKey(key: string, action: () => void) {
  const latest = useRef(action);
  latest.current = action;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === key) latest.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [key]);
}
