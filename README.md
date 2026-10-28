# Arnés de Agentes (harness-oficina)

Arnés local, liviano y multiproyecto para una oficina automatizada de agentes.
Node.js + TypeScript, cero dependencias de runtime (solo dev: typescript y tsx).

## Principios

1. **Arnés mínimo**: 8 herramientas en total. Cada rol ve solo su allowlist.
2. **Memoria externa en archivos**: `agents.md`, `features.json`, `projects.json`, `progress/` — nada de estado importante en la ventana de chat.
3. **Polimorfismo de LLM**: interfaz `Provider`. Cambiar de modelo = cambiar `.env`.
4. **Aislamiento multiproyecto**: cada proyecto en su carpeta; el Jefe fija `working_dir` y hace lazy loading (no lee nada hasta que hay proyecto activo).
5. **KISS**: sin framework de agentes, sin colas externas, sin base de datos.

## Estructura

```
harness/
├─ src/
│  ├─ index.ts              # entrypoint (CLI / --telegram / --once)
│  ├─ config.ts             # env vars cargadas una vez
│  ├─ types.ts              # ChatMessage, Provider, Tool, FeatureTask...
│  ├─ gateway.ts            # filtros de seguridad + aprobación previa
│  ├─ projects.ts           # registro global projects.json
│  ├─ core/
│  │  ├─ loop.ts            # bucle interno (razonar ↔ actuar)
│  │  └─ chief.ts           # Agente Jefe (bucle externo + delegación)
│  ├─ providers/index.ts    # OpenAICompat (ollama/vllm/openai) + Anthropic
│  ├─ roles/
│  │  ├─ profiles.ts        # perfiles: chief, explorer, developer, qa, maintainer
│  │  └─ runner.ts          # instancia subagentes con contexto limpio
│  ├─ tools/                # bash, read_file, write_file, delegate, projects/tasks
│  ├─ channels/             # cli.ts y telegram.ts
│  └─ selftest.ts           # pruebas de mecanismos (sin LLM)
├─ scripts/maintain.ts      # corre al Agente de Mantenimiento del arnés
├─ templates/               # plantillas de projects.json, agents.md.tpl, features.json, init.sh
└─ projects/<id>/           # proyectos aislados (creados por new_project)
```

## Instalación

```bash
cd D:/desarrollo/harness
npm install
npm run build        # tsc → dist/
npm run selftest     # verifica mecanismos sin gastar tokens
```

## Configuración local

```bash
cp .env.example .env
# editar .env: provider, base url, api key, modelo
```

Opciones de provider (solo env vars, el código no cambia):

| Provider | HARNESS_PROVIDER | HARNESS_BASE_URL | Ejemplo modelo |
|----------|------------------|------------------|----------------|
| Ollama   | `ollama`         | `http://localhost:11434/v1` | `qwen3:8b` |
| vLLM     | `vllm`           | `http://localhost:8000/v1`  | `meta-llama/...` |
| OpenAI   | `openai`         | `https://api.openai.com/v1` | `gpt-4o-mini` |
| Anthropic| `anthropic`      | `https://api.anthropic.com` | `claude-3-5-haiku-latest` |

## Uso

```bash
# REPL interactivo por consola
npm start                      # o: npm run dev (tsx, sin build)

# Un pedido puntual (pruebas / scripts)
node dist/index.js --once "creá el proyecto demo con una landing en react"

# Telegram
npm run telegram               # requiere HARNESS_TELEGRAM_TOKEN y HARNESS_TELEGRAM_CHAT_ID

# Mantenimiento del propio arnés
npm run maintain               # o: npm run maintain -- "revisar gateway de seguridad"
```

Comandos dentro del REPL (no gastan LLM):

- `/switch_project <id>` — fija el proyecto activo
- `/exit` — salir

Detección automática: si no hay proyecto activo y el texto menciona un `id` registrado, se fija solo.

## Conexión con Telegram

1. Hablá con [@BotFather](https://t.me/BotFather) → `/newbot` → guardá el token.
2. Mandale un mensaje a tu bot y conseguí tu chat id (por ejemplo con [@userinfobot](https://t.me/userinfobot)).
3. En `.env`:
   ```
   HARNESS_TELEGRAM_TOKEN=123456:ABC...
   HARNESS_TELEGRAM_CHAT_ID=5770767178
   ```
4. `npm run telegram`. El bot ignora mensajes de cualquier otro chat.

## Flujo de trabajo (cómo trabaja la oficina)

1. El usuario pide algo por CLI o Telegram.
2. El **Jefe** identifica/fija el proyecto activo, lee `agents.md` + `features.json` y desglosa tareas con criterios de aceptación (`task_update`).
3. Delega con `delegate_tool`:
   - `explorer` → analiza el código y documenta en `progress/explorer_notes.md` (no modifica).
   - `developer` → implementa con las notas + criterios; verifica con build/tests.
   - `qa` → ejecuta `./init.sh`; `APROBADO:` marca la tarea `completada`, `RECHAZADO:` vuelve al desarrollador.
4. Cada subagente arranca con **contexto limpio** y `working_dir` fijado al proyecto.
5. Ninguna tarea queda `completada` sin el OK del QA.

## Seguridad (gateway)

- Lista de patrones prohibidos (rm -rf /, fork bombs, apagado, etc.): nunca pasan.
- Lista de patrones riesgosos (installs, push, rm, kill...): piden aprobación al humano por consola (o `HARNESS_AUTO_APPROVE=1` solo para dev).
- Whitelist de binarios para la tool `bash`.
- `write_file` no sale del proyecto y exige leer antes de sobrescribir.

## Extender

- Nueva tool: crear archivo en `src/tools/`, implementar `Tool`, registrar en `src/tools/index.ts`, agregar al allowlist del rol que corresponda en `src/roles/profiles.ts`.
- Nuevo rol: agregar entrada en `ROLES` (profiles.ts). `delegate_tool` lo toma solo si está en `SubagentRole`.
