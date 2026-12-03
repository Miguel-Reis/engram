# 🕸️ GRAPH_REPORT.md — Engram Multi-Modal Knowledge Graph

> **Gerado automaticamente por `graphify_engine.py`** (Zero-LLM Deterministic AST + SQL + HTTP + MCP Graph)

## 1. Telemetria Executiva & Eficiência de Tokens
- **Total de Nós Multi-Modais**: `992` (`FILE`: 44, `CLASS`: 14, `FUNCTION`: 425, `JS_FUNCTION`: 350, `API_ROUTE`: 75, `MCP_TOOL`: 35, `SQL_TABLE`: 37)
- **Total de Arestas Tipadas**: `3561`
  - 🟢 **EXTRACTED (1.00)**: `2555` arestas (AST / DDL / Rota literal 100% determinística)
  - 🔵 **INFERRED (0.85)**: `908` arestas (Resolução cruzada de métodos e handlers)
  - 🟡 **AMBIGUOUS (0.55)**: `98` arestas (Despacho polimórfico / múltiplos candidatos)
- **Compressão de Contexto (Graphify Token Diet)**: `638,393` tokens brutos ➔ `360` tokens de índice (**`1773.3x` menos tokens**)

## 2. Top God Nodes (Centros de Gravidade Arquitetónica)
| # | Entidade | Tipo | Ficheiro | Grau (In/Out) | Alcance Ficheiros | Score Centralidade | Comunidade |
|---|---|---|---|---|---|---|---|
| 1 | **`BrainDB._connect`** | `FUNCTION` | `db_engine.py:L189` | 142 (141↙ / 1↗) | 20 files | **314.24** | Core Memory & SQLite FTS5 Engine |
| 2 | **`BrainDB`** | `CLASS` | `db_engine.py:L94` | 114 (65↙ / 49↗) | 17 files | **308.85** | Core Memory & SQLite FTS5 Engine |
| 3 | **`run_all_tests`** | `FUNCTION` | `test_brain.py:L10` | 149 (1↙ / 148↗) | 23 files | **283.13** | HTTP Gateway, MCP Server & Token Diet |
| 4 | **`test_suite:run_all_tests`** | `TEST_CASE` | `test_brain.py:L10` | 149 (1↙ / 148↗) | 23 files | **283.13** | HTTP Gateway, MCP Server & Token Diet |
| 5 | **`BrainDashboardHandler.do_POST`** | `FUNCTION` | `web_dashboard.py:L2145` | 128 (34↙ / 94↗) | 18 files | **252.23** | HTTP Gateway, MCP Server & Token Diet |
| 6 | **`SwarmEngine`** | `CLASS` | `swarm_engine.py:L54` | 81 (43↙ / 38↗) | 10 files | **210.69** | Asymmetric Swarm & CoW Sandbox |
| 7 | **`BrainDashboardHandler.do_GET`** | `FUNCTION` | `web_dashboard.py:L1588` | 92 (34↙ / 58↗) | 16 files | **192.75** | HTTP Gateway, MCP Server & Token Diet |
| 8 | **`RouteRegistry.add`** | `FUNCTION` | `engram/web/router.py:L28` | 46 (46↙ / 0↗) | 17 files | **190.98** | HTTP Gateway, MCP Server & Token Diet |
| 9 | **`memories`** | `SQL_TABLE` | `db_engine.py:L245` | 58 (58↙ / 0↗) | 14 files | **190.29** | Core Memory & SQLite FTS5 Engine |
| 10 | **`OrbitEngine`** | `CLASS` | `orbit_engine.py:L17` | 67 (21↙ / 46↗) | 10 files | **177.59** | HTTP Gateway, MCP Server & Token Diet |

## 3. Comunidades Topológicas Detetadas
- **Core Memory & SQLite FTS5 Engine** (`109` nós) — Exemplos: `memory_neural_embeddings`, `memories`, `memory_edges`, `brain_branches`, `memory_revisions`, `memories_fts`
- **Asymmetric Swarm & CoW Sandbox** (`52` nós) — Exemplos: `swarm_runs`, `swarm_tasks`, `swarm_logs`, `swarm_sandboxes`, `plan_swarm_model_matrix`, `swarm_scout`
- **AST Inspector, Graphify & Save Watcher** (`51` nós) — Exemplos: `ast_save_audits`, `ast_file_hashes`, `ast_symbol_snapshots`, `ast_impact_alerts`, `orbit_broadcasts`, `_extract_ast_summary_from_code`
- **HTTP Gateway, MCP Server & Token Diet** (`416` nós) — Exemplos: `classify_semantic_type`, `_get_shared_graphify`, `ArchifyEngine`, `ArchifyEngine.__init__`, `ArchifyEngine._run_git`, `ArchifyEngine._get_git_provenance`
- **Obsidian 2D Graph & 3D Agent Office UI** (`364` nós) — Exemplos: `office_agents`, `SwarmEngine._ensure_core_office_agents`, `SwarmEngine._sync_live_conversations_to_office`, `SwarmEngine.get_office_state`, `SwarmEngine.assign_office_agent_directive`, `SwarmEngine.spawn_custom_office_agent`

## 4. Cadeias Causais Full-Stack Verificadas (BFS Shortest Paths)
- **triggerAstSaveAuditUI ➔ ast_save_audits** (3 saltos, poupança `3469.5x`):  
  `triggerAstSaveAuditUI` (JS_FUNCTION) ➔ `/api/ast/watch` (API_ROUTE) ➔ `AstImpactWatcher.get_watcher_status` (FUNCTION) ➔ `ast_save_audits` (SQL_TABLE)
- **swarm_watch_audit ➔ BrainDB** (2 saltos, poupança `4836.3x`):  
  `swarm_watch_audit` (MCP_TOOL) ➔ `server.py` (FILE) ➔ `BrainDB` (CLASS)
- **createAndVerifySandboxUI ➔ swarm_sandboxes** (3 saltos, poupança `3469.5x`):  
  `createAndVerifySandboxUI` (JS_FUNCTION) ➔ `/api/swarm/sandbox` (API_ROUTE) ➔ `SwarmEngine.manage_subagent_sandbox` (FUNCTION) ➔ `swarm_sandboxes` (SQL_TABLE)
