/**
 * Tipos centrales del arnés. Sin dependencias externas.
 */
import type { Tool } from "./tools/tool.js";

/** Un mensaje de la conversación interna del arnés. */
export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  /** Solo role="assistant": llamada a herramientas pedida por el modelo. */
  toolCalls?: ToolCall[];
  /** Solo role="tool": identificador del toolCall que origina este resultado. */
  toolCallId?: string;
  /** Nombre de la herramienta (role="tool"). */
  name?: string;
}

export interface ToolCall {
  id: string;
  name: string;
  /** Argumentos en JSON (objeto ya parseado). */
  args: Record<string, unknown>;
}

export interface ToolResult {
  ok: boolean;
  output: string;
}

/** Interfaz abstracta Provider: polimorfismo total de LLM. */
export interface Provider {
  readonly name: string;
  /**
   * Envia la conversación y devuelve la respuesta del modelo.
   * `tools` declara las herramientas disponibles; el provider mapea su formato
   * de tool-calls nativo a `ToolCall[]`.
   */
  chat(messages: ChatMessage[], tools: Tool[], maxTokens: number): Promise<ChatMessage>;
}

/** Registro mínimo de proyectos (projects.json). */
export interface ProjectMeta {
  id: string;
  name: string;
  /** Ruta absoluta de la carpeta aislada del proyecto. */
  path: string;
  description: string;
}

export interface Project {
  active: string | null;
  projects: ProjectMeta[];
}

/** Estado de una tarea del backlog del proyecto activo. */
export type TaskStatus = "pendiente" | "en_progreso" | "completada";

export interface FeatureTask {
  id: string;
  title: string;
  status: TaskStatus;
  /** Criterios de aceptación claros y verificables. */
  acceptance: string[];
  assignee?: "explorer" | "developer" | "qa" | "maintainer";
  notes?: string;
}

export interface FeaturesFile {
  project: string;
  tasks: FeatureTask[];
}

/** Petición de delegación hacia un subagente. */
export interface DelegateRequest {
  role: SubagentRole;
  goal: string;
  /** Contexto adicional: criterios, paths relevantes, hallazgos previos. */
  brief?: string;
  /** Máximas iteraciones del bucle interno del subagente. */
  maxTurns?: number;
}

export type SubagentRole = "explorer" | "developer" | "qa" | "maintainer";

export type { Tool } from "./tools/tool.js";
export interface RoleProfile {
  role: SubagentRole | "chief";
  system: string;
  tools: string[];
  maxTurns: number;
  /** Roles que pueden delegar a otros. */
  canDelegate?: SubagentRole[];
}
