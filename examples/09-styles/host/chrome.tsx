// 画布外面的那一圈页面：跟着画风换皮、左边的画风列表，还有跟着这一局变的计数、提示、结果和"再玩一次"。
import { useEffect } from 'qi3d';
import { useGame, useRound } from './game.ts';
import type { Pack } from './pack.ts';

// 这几个元素是页面骨架里写死的（见 ../index.html），一定在
const $ = (id: string) => document.getElementById(id)!;

/** 页面换上这个画风的皮：一组 --ga-* 变量，加它自己的几条规则。换好了才显示，免得先闪一下没上色的页面 */
export function dress(pack: Pack) {
  const root = document.documentElement;
  const { palette, radii, border, shadow, type } = pack.tokens;
  for (const [role, hex] of Object.entries(palette)) root.style.setProperty(`--ga-${role}`, hex);
  root.style.setProperty('--ga-radius-action', `${radii[0]}px`);
  root.style.setProperty('--ga-radius-edge', `${radii[1]}px`);
  root.style.setProperty('--ga-border', `${border}px`);
  root.style.setProperty('--ga-shadow', shadow);
  root.style.setProperty('--ga-weight', String(type.weight));
  root.style.setProperty('--ga-font', type.font ?? (type.serif ? 'var(--serif)' : 'var(--sans)'));
  document.head.append(Object.assign(document.createElement('style'), { textContent: pack.css }));
  document.title = `${pack.title} · ${pack.name} · 砌 qi3d`;
  $('title').textContent = pack.title;
  $('about').textContent = pack.about;
  root.dataset.pack = pack.id;
}

/** 左边的画风列表，当前这个标出来 */
export function listPacks(packs: readonly Pack[], current: Pack) {
  $('list').replaceChildren(...packs.map((pack, i) => {
    const link = Object.assign(document.createElement('a'), { href: `?style=${pack.id}` });
    if (pack === current) link.setAttribute('aria-current', 'page');
    for (const [className, textContent] of [['n', String(i + 1).padStart(2, '0')], ['name', pack.name], ['kind', pack.kind]]) {
      link.append(Object.assign(document.createElement('span'), { className, textContent }));
    }
    const item = document.createElement('li');
    item.append(link);
    return item;
  }));
  $('list').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); // 窄屏上这排是横着滚的
}

const fraction = (count: number, goal: number) => `${count} / ${goal}`;

/** 页面上跟着这一局变的那几样：计数、提示、结果、再玩一次。counter 是这个画风自己的计数写法 */
export function Hud({ counter = fraction }: { counter?: Pack['counter'] }) {
  const { count, goal, hint, toast, status } = useGame();
  const over = status === 'over';
  useEffect(() => { $('score').textContent = counter(count, goal); }, [counter, count, goal]);
  useEffect(() => { $('hint').textContent = hint; }, [hint]);
  useEffect(() => {
    const result = $('result');
    result.hidden = !toast;
    if (!toast) return;
    result.textContent = toast.text;
    result.dataset.tone = toast.tone;
  }, [toast]);
  useEffect(() => {
    $('restart').hidden = !over;
    document.body.toggleAttribute('data-complete', over);
  }, [over]);
  useEffect(() => {
    const again = () => location.reload(); // 重来就是重新载入，和换画风一样
    $('restart').addEventListener('click', again);
    return () => $('restart').removeEventListener('click', again);
  }, []);
  return null;
}

/** 场景没起来（多半是素材没加载到）：在提示那一行说明白 */
export function Failed({ error }: { error: Error }) {
  const { hint } = useRound();
  useEffect(() => {
    console.error(error);
    hint(`这个场景的素材没加载出来：${error.message}`);
  }, [error]);
  return null;
}
