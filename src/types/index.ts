export interface DevKitConfig {
  apiKey?: string;
  defaultModel: string;
}

export interface ProjectConfig {
  denyReadByDefault: boolean;
  allowedReadFiles: string[];
  denyWriteByDefault: boolean;
  allowedWriteFiles: string[];
}

export interface SessionState {
  history: ConversationTurn[];
  availableFunctions: FunctionDeclaration[];
}

export interface ConversationTurn {
  role: 'user' | 'model';
  parts: string | FunctionCall[];
}

export interface FunctionCall {
  name: string;
  args: any;
}

export interface FunctionDeclaration {
  name: string;
  description: string;
  parameters: {
    type: string;
    properties: Record<string, any>;
    required: string[];
  };
}

export interface ReadFileArgs {
  files: string[];
}

export interface WriteFileArgs {
  file: string;
  content: string;
}

export interface AskUserArgs {
  question: string;
}

export interface FilePermissionResult {
  allowed: boolean;
  reason?: string;
}
