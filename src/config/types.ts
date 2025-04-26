export interface LabelDefinition {
  name: string;
  description?: string;
  color?: string;
}

export interface MatchCondition {
  title?: string[];
  body?: string[];
  files?: string[];
}

export interface Rule {
  name: string;
  match: MatchCondition;
  labels: string[];
}

export interface AiConfig {
  threshold?: number;
}

export interface CherryBotConfig {
  labels?: LabelDefinition[];
  ai?: AiConfig;
  rules?: Rule[];
} 