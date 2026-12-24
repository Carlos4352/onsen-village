import './style.css';

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('缺少应用挂载点 #app');

root.innerHTML = `
  <section class="welcome">
    <p class="eyebrow">BOR · 温泉乡</p>
    <h1>山雾之间，汤屋待你修复</h1>
    <p>基础工程已启动。模拟、3D 场景与交互面板将按共享接口接入。</p>
    <div class="status"><span></span> 本地原型骨架 · 未加载模拟模块</div>
  </section>`;
