import './style.css';
import '../ui/hud.css';
const query = new URLSearchParams(location.search);
const entry = document.querySelector<HTMLMetaElement>('meta[name="onsen-edition"]')?.content;
const mode = query.get('mode') ?? entry;
const preview = ['first', 'water', 'camera'].includes(query.get('preview') ?? '');
const square = mode === 'square' && !preview;
const embedded = document.head.querySelector('meta[name="onsen-commit"]') !== null;

const root = document.querySelector<HTMLElement>('#app')!;
async function launch() {
  // Web builds load models relative to the island's own directory. Single-file
  // downloads already embed both islands, including their GLBs and previews.
  if (!embedded && square !== (entry === 'square')) {
    location.replace((square ? './square/' : '../') + location.search + location.hash);
    return;
  }
  if (mode === 'grid') return (await import('./gridLab')).startGridLab(root);
  if (mode === 'classic') return (await import('./runtime')).start(root);
  if (square) return (await import('../../square/src/app/coastRuntime')).startSquare(root);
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
