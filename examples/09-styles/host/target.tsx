/** @jsxImportSource qi3d/dom */
// 场景里能点的东西：一个真的 <button>，跟着它在场景里的位置走，键盘和读屏都能用。
import { useEffect, useRef } from 'qi3d/dom';
import { Html } from 'qi3d/kit';
import { H, W, useGame } from './game.ts';

type HtmlProps = Parameters<typeof Html>[0];

type HotspotProps = {
  name: string;
  onPress?: () => void;
  width?: number;
  height?: number;
  text?: boolean;
  disabled?: boolean;
  next?: boolean;
  autoFocus?: boolean;
};

/** 那个按钮本身，只认属性。width、height 是 960×560 画面上的像素（最小 44px） */
function Hotspot({ name, onPress, width, height, text = true, disabled = false, next = false, autoFocus = false }: HotspotProps) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (autoFocus && document.activeElement === document.body) button.current!.focus({ preventScroll: true });
  }, []);
  const size = {
    width: width ? `max(44px, calc(var(--stage-w) * ${width / W}))` : '',
    height: height ? `max(44px, calc(var(--stage-h) * ${height / H}))` : '',
  };
  return (
    <button ref={button} type="button" class="target" aria-label={name} disabled={disabled} data-next={next} style={size} onClick={onPress}>
      {text && <span>{name}</span>}
    </button>
  );
}

/**
 * 点按目标。name 是它的名字（读屏念的、默认也显示出来的）；text 为 false 时不显示，只留给读屏。
 * width、height 是 960×560 画面上的像素（最小 44px）；next 给它加一圈"轮到这个"的提示；
 * autoFocus 是一出现就把键盘焦点接过去（焦点正落在别处的话不抢）。其余属性（position…）落在它跟着走的那个点上。这一局结束后不再响应。
 * 按钮在页面里的先后（也就是 Tab 键的顺序）是它们出现的先后，所以别把它直接放在自己要挂起等素材的组件里。
 */
export type TargetProps = HotspotProps & Omit<HtmlProps, 'name' | 'text' | 'element' | 'interactive' | 'children'>;

export function Target({ name, onPress, width, height, text, disabled, next, autoFocus, ...props }: TargetProps) {
  const playing = useGame((game) => game.status === 'playing');
  return (
    <Html interactive {...props}>
      <Hotspot name={name} onPress={playing ? onPress : undefined} width={width} height={height} text={text} disabled={disabled} next={next} autoFocus={autoFocus} />
    </Html>
  );
}
