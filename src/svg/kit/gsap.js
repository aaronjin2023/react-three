// 把 GSAP 接进组件：动画建在副作用里（那时 ref 已就位），归一个 gsap.context 管，卸载时整批撤销。
import { gsap } from 'gsap';
import { useEffect, useRef } from '../../hooks.js';

/**
 * useGsap(() => { gsap.to(ref.current, { x: on ? 120 : 0 }); }, [on])
 * setup 挂载后跑一次，之后 deps 每变一次再跑一次。它建的补间和时间线、它返回的清理函数，都在卸载时一起撤销。
 */
export function useGsap(setup, deps = []) {
  const ctx = useRef(null);
  useEffect(() => () => ctx.current?.revert(), []);
  // deps 变了不撤销先前的补间：撤销会让元素跳回最初的样子，新补间就没法从当前位置接着走
  useEffect(() => void (ctx.current ??= gsap.context(() => {})).add(setup), deps);
}
