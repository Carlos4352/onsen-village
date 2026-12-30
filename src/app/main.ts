import './style.css';
import '../ui/hud.css';
const mode = new URLSearchParams(location.search).get('mode');
const root = document.querySelector<HTMLElement>('#app')!;

async function launch() {
  if (mode === 'grid') return (await import('./gridLab')).startGridLab(root);
  if (mode === 'classic') return (await import('./runtime')).start(root);
  // Old island links fall through to the coast with their seed and preview intact.
  return (await import('./coastRuntime')).startCoast(root);
}
launch().catch((error: unknown) => {
  console.error(error);
  const message = document.createElement('section');
  message.className = 'loading';
  message.innerHTML = '<h1>汤屋暂时无法打开</h1><p>请启用浏览器硬件加速，或尝试兼容画面。</p><a href="?backend=webgl2&quality=low">使用 WebGL 2 重试</a>';
  const link=message.querySelector('a')!, params=new URLSearchParams(location.search);
  params.set('backend','webgl2');params.set('quality','low');link.href='?'+params;
  root.replaceChildren(message);
});
