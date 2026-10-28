/**
 * Registro central de herramientas del arnés.
 * Arnés mínimo: bash, read_file, write_file, delegate + gestión de proyectos.
 */
import { ToolRegistry } from "./tool.js";
import { bashTool } from "./bash.js";
import { readFileTool } from "./read-file.js";
import { writeFileTool } from "./write-file.js";
import { delegateTool } from "./delegate.js";
import {
  switchProjectTool,
  newProjectTool,
  taskUpdateTool,
  taskListTool,
} from "./projects.js";

export const registry = new ToolRegistry();

registry.register(bashTool);
registry.register(readFileTool);
registry.register(writeFileTool);
registry.register(delegateTool);
registry.register(switchProjectTool);
registry.register(newProjectTool);
registry.register(taskUpdateTool);
registry.register(taskListTool);
