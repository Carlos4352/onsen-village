import type { GameCommandBus, HudViewModel, ViewModelPort } from '../ports/types';

export interface RendererAdapter {
  init(canvas: HTMLCanvasElement, options: { forceWebGL: boolean; quality: 'low' | 'high' }): Promise<{ backend: 'webgpu' | 'webgl2' }>;
  render(frame: unknown): void;
  resize(width: number, height: number, dpr: number): void;
  dispose(): void;
}

export interface GameApp {
  readonly commands: GameCommandBus;
  readonly viewModel: ViewModelPort;
  start(): void;
  stop(): void;
  save(): Promise<string>;
  load(serialized: string): Promise<void>;
}

export interface AppDependencies {
  commands: GameCommandBus;
  viewModel: ViewModelPort;
  renderer?: RendererAdapter;
}

export function createGameApp(deps: AppDependencies): GameApp {
  let running = false;
  return {
    commands: deps.commands,
    viewModel: deps.viewModel,
    start() { running = true; },
    stop() { running = false; deps.renderer?.dispose(); },
    async save() { return JSON.stringify({ schemaVersion: 1, viewModel: deps.viewModel.getSnapshot() }); },
    async load(serialized: string) {
      const parsed: unknown = JSON.parse(serialized);
      if (!parsed || typeof parsed !== 'object' || !('schemaVersion' in parsed) || parsed.schemaVersion !== 1) {
        throw new Error('存档版本不受支持');
      }
    },
  };
}

export function initialViewModel(): HudViewModel {
  return { tick: 0, mode: 'firstPerson', cashMon: 240, waterL: 0, quality: 100, statusText: '准备修复汤屋', hintText: '等待模拟模块接入' };
}
