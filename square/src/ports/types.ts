export type Tile = Readonly<{ i: number; j: number }>;
export type Vec2 = Readonly<{ x: number; z: number }>;
export type PoolId = string;
export type Tick = number;
export type Result<T, E extends string> =
  | Readonly<{ ok: true; value: T }>
  | Readonly<{ ok: false; error: E }>;

export type DomainEvent = Readonly<{
  type: string;
  tick: Tick;
  entityId?: string;
  data: Readonly<Record<string, unknown>>;
}>;

export type { TerrainSnapshot } from '../domain/types';

export type WaterSnapshot = Readonly<{
  schemaVersion: 1;
  pools: readonly Readonly<{ id: PoolId; volumeL: number; capacityL: number; quality: number }>[];
  springFlowLPerMinute: number;
  cumulativeSpillL: number;
}>;

export type BathSnapshot = Readonly<{
  schemaVersion: 1;
  poolId: PoolId;
  waterL: number;
  capacityL?: number;
  quality: number;
  wasteLoad: number;
}>;

export type EconomySnapshot = Readonly<{
  schemaVersion: 1;
  cashMon: number;
  cumulativeRevenueMon: number;
}>;

export type GuestView = Readonly<{ id: string; state: 'arriving' | 'bathing' | 'leaving'; comfort: number }>;
export type SelectionView = Readonly<{ kind: 'tile' | 'pool' | 'guest'; id: string }>;
export type HudViewModel = Readonly<{
  tick: Tick;
  mode: 'firstPerson' | 'build' | 'ledger';
  cashMon: number;
  waterL: number;
  quality: number;
  statusText: string;
  hintText: string;
  backend?: 'webgpu' | 'webgl2';
  revenueMon?: number;
  springFlowLPerMinute?: number;
  bucketL?: number;
  capacityL?: number;
  minimumL?: number;
  guestCount?: number;
  staffCount?: number;
  solidWaste?: number;
}>;

export type GameCommand =
  | Readonly<{ type: 'SetMode'; mode: HudViewModel['mode'] }>
  | Readonly<{ type: 'Dig'; tile: Tile; depthM: number }>
  | Readonly<{ type: 'FillBucket'; sourceId: string; bucketId: string; maxL: number }>
  | Readonly<{ type: 'Pour'; bucketId: string; poolId: PoolId; amountL: number }>
  | Readonly<{ type: 'Clean'; poolId: PoolId; load: number }>
  | Readonly<{ type: 'OpenFrontDesk'; open: boolean }>
  | Readonly<{ type: 'Hire'; roleId: string }>
  | Readonly<{ type: 'ConnectPipe'; sourceId: string; poolId: PoolId; tiles: readonly Tile[] }>
  | Readonly<{ type: 'PlaceDecoration'; kind: 'island' | 'tree'; tile: Tile }>
  | Readonly<{ type: 'CreatePool'; vertices: readonly Vec2[] }>;

export type CommandError = 'INVALID_COMMAND' | 'INSUFFICIENT_CASH' | 'LOCKED' | 'NOT_READY' | 'NOT_FOUND' | 'OUT_OF_REACH';
export type CommandReceipt = Readonly<{ events: readonly DomainEvent[] }>;

export interface GameCommandBus {
  dispatch(command: GameCommand): Promise<Result<CommandReceipt, CommandError>>;
}

export interface ViewModelPort {
  subscribe(listener: (viewModel: HudViewModel) => void): () => void;
  getSnapshot(): HudViewModel;
}
