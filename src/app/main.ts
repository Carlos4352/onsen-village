import './style.css';
import '../ui/hud.css';
import { start } from './runtime';

const root = document.querySelector<HTMLElement>('#app')!;
start(root).catch((error: unknown) => {
  console.error(error);
  const message = document.createElement('section');
  message.className = 'loading';
  message.innerHTML = '<h1>汤屋暂时无法打开</h1><p>请启用浏览器硬件加速，或尝试兼容画面。</p><a href="?backend=webgl2&quality=low">使用 WebGL 2 重试</a>';
  root.replaceChildren(message);
});
