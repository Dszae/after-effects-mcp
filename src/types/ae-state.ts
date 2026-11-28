export type ItemType = 'COMPOSITION' | 'FOOTAGE' | 'FOLDER';

export type LayerType =
  | 'Text'
  | 'Solid'
  | 'Footage'
  | 'Shape'
  | 'Null'
  | 'Camera'
  | 'Light'
  | 'Adjustment'
  | 'Audio';

export type BlendingMode =
  | 'NORMAL'
  | 'MULTIPLY'
  | 'SCREEN'
  | 'OVERLAY'
  | 'DARKEN'
  | 'LIGHTEN'
  | 'COLOR_DODGE'
  | 'COLOR_BURN'
  | 'HARD_LIGHT'
  | 'SOFT_LIGHT'
  | 'DIFFERENCE'
  | 'EXCLUSION'
  | 'HUE'
  | 'SATURATION'
  | 'COLOR'
  | 'LUMINOSITY'
  | 'ADD';

export interface AEPropertyInfo {
  name: string;
  matchName: string;
  propertyType: 'PROPERTY' | 'INDEXED_GROUP' | 'NAMED_GROUP';
  value?: any;
  hasMin?: boolean;
  minValue?: number;
  hasMax?: boolean;
  maxValue?: number;
  isTimeVarying?: boolean;
  numKeys?: number;
  expression?: string;
  expressionEnabled?: boolean;
  expressionError?: string;
}

export interface AEKeyframe {
  time: number;
  value: any;
  easeIn?: { speed: number; influence: number };
  easeOut?: { speed: number; influence: number };
}

export interface AELayer {
  index: number;
  id?: number;
  name: string;
  type: LayerType;
  enabled: boolean;
  locked: boolean;
  solo: boolean;
  shy: boolean;
  is3D: boolean;
  hasAudio: boolean;
  inPoint: number;
  outPoint: number;
  startTime: number;
  stretch: number;
  blendingMode: BlendingMode;
  parentIndex?: number | null;
  transform: {
    anchorPoint?: number[];
    position?: number[];
    scale?: number[];
    rotation?: number;
    rotationX?: number;
    rotationY?: number;
    rotationZ?: number;
    opacity?: number;
  };
  textData?: {
    text: string;
    fontSize?: number;
    fontFamily?: string;
    fillColor?: number[];
    strokeColor?: number[];
    strokeWidth?: number;
    justification?: 'LEFT' | 'CENTER' | 'RIGHT' | 'FULL';
    tracking?: number;
  };
  solidData?: {
    color: number[];
    width: number;
    height: number;
  };
  effects?: Array<{
    index: number;
    name: string;
    matchName: string;
    enabled: boolean;
    properties: Record<string, any>;
  }>;
}

export interface AEComposition {
  id: number;
  name: string;
  width: number;
  height: number;
  pixelAspect: number;
  frameRate: number;
  duration: number;
  workAreaStart: number;
  workAreaDuration: number;
  bgColor: number[]; // [r, g, b] 0-1
  layers: AELayer[];
}

export interface AEProjectInfo {
  isOpen: boolean;
  filePath: string | null;
  fileName: string | null;
  dirty: boolean;
  bitsPerChannel: 8 | 16 | 32;
  timeDisplayType: 'TIMECODE' | 'FRAMES';
  totalItems: number;
  compositionsCount: number;
  footageCount: number;
  folderCount: number;
}

export interface AERenderQueueItem {
  index: number;
  compName: string;
  status: 'QUEUED' | 'UNQUEUED' | 'NEEDS_OUTPUT' | 'RENDERING' | 'DONE' | 'ERR_STOPPED';
  outputPath: string;
  renderSettingsTemplate?: string;
  outputModuleTemplate?: string;
}

export interface AESystemStatus {
  isAvailable: boolean;
  installedVersions: Array<{
    versionName: string;
    year: number;
    appPath: string;
    aerenderPath: string;
  }>;
  activeVersion: string | null;
  isRunning: boolean;
  processId?: number | null;
  bridgeMode: 'cli' | 'mock';
  platform: 'win32' | 'darwin' | 'unsupported';
  /** "Allow Scripts to Write Files and Access Network" as saved in AE prefs; null when unknown. */
  scriptingFileAccess?: boolean | null;
  setupWarnings?: string[];
  project?: AEProjectInfo;
}
