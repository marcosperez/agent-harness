# agents.md — <project_id>

<!-- Reglas, convenciones y protocolos locales del proyecto. Mantener bajo 200 líneas. -->
<!-- NOTA: este archivo vive como agents.md.tpl acá; el arnés lo crea como agents.md -->

## Stack
- Frontend: React + TypeScript (Vite)
- Backend: Node.js + TypeScript
- Tests: (vitest / jest / ninguno)

## Convenciones
- TypeScript en modo estricto, sin `any` implícito.
- KISS: la solución más simple que funciona. Abstraer solo cuando haya 3+ usos reales.
- Módulos pequeños con una sola responsabilidad. Sin capas "por si acaso".
- Comentarios solo para el "por qué", no para el "qué".

## Protocolo de trabajo
- El Explorador documenta hallazgos en `progress/explorer_notes.md` antes de implementar.
- El Desarrollador solo implementa con criterios de aceptación claros en `features.json`.
- Ninguna tarea se marca `completada` sin que el QA corra `./init.sh` con exit 0.
- El Maintainer es el único que edita el arnés (fuera de esta carpeta).

## Comandos
- Build: `npm run build`
- Test: `npm test`
- Lint: `npm run lint`
