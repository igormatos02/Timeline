# AGENTS.md - Chrono Timeline Project

## Working Rules Skill (ALWAYS USE)
At the start of every task in this repository, load the `timeline-rules` skill (`.claude/skills/timeline-rules/SKILL.md`) and follow it. If your tool does not support skills, read the file directly.

## Project Overview
Financial timeline management application for tracking income, expenses, investments, and loans.

## Tech Stack
- **Frontend**: React 19 + Vite 8
- **Backend**: Express.js 5 + Node.js
- **Database**: Supabase (PostgreSQL)
- **Styling**: CSS Modules
- **State**: React hooks (useState, useEffect, useCallback, useMemo)
- **Date handling**: date-fns
- **Animation**: CSS (keyframes in `src/index.css`)
- **Icons**: Lucide React
- **Linting**: oxlint

## Project Structure

### Backend (Clean Architecture)
```
server/
├── application/services/    # Use cases / business logic
├── domain/
│   ├── entities/           # Domain models
│   ├── enums/              # Domain enumerations
│   ├── repositories/       # Repository interfaces
│   └── services/           # Domain services
├── infrastructure/
│   └── database/           # Database implementation
├── interfaces/
│   └── http/routes/        # Express routes
├── data/                   # Data access layer
└── app.js                  # Express app setup
```

### Frontend
```
src/
├── components/             # React components
├── constants/              # App constants
├── context/                # React contexts (Toast, etc.)
├── enums/                  # Frontend enumerations
├── i18n/                   # Internationalization (PT, EN)
├── services/               # API client functions
├── utils/                  # Utility functions
├── App.jsx                 # Main app component
└── main.jsx                # Entry point
```

### Shared
```
shared/
├── config/                 # Shared configurations
├── dtos/                   # Data Transfer Objects
└── enums/                  # Shared enumerations (frontend + backend)
```

## API Routes
- `/api/auth` - Authentication (Google OAuth)
- `/api/timeboards` - Timeboard CRUD
- `/api/timelines` - Timeline CRUD
- `/api/events` - Event CRUD
- `/api/loans` - Loan contracts
- `/api/persons` - Person management

## Commands
- `npm run dev` - Start server + client concurrently
- `npm run server` - Start backend only (with --watch)
- `npm run dev:client` - Start frontend only
- `npm run build` - Build for production
- `npm run lint` - Run oxlint
- `npm test` - Run the Vitest tests (also runs before every push)
- `npm run seed` - Seed database
- `npm run release` - Bump version (standard-version: feat->minor, fix->patch) + CHANGELOG + git tag vX.Y.Z
- `npm run release:minor` - Force minor bump
- `npm run release:major` - Force major bump

## Commit Convention (enforced by commitlint hook)
Commits MUST use Conventional Commits so `npm run release` bumps versions correctly:
- `feat: ...` - new feature -> bumps middle segment (features)
- `fix: ...` - bug fix -> bumps last segment (bugs)
- `chore:` / `refactor:` / `docs:` / `perf:` - bumps last segment too: every commit raises the version
- `BREAKING CHANGE` footer -> bumps major

Version is stamped in the header via `VersionBadge` (Vite `define __APP_VERSION__` from package.json).

## Mandatory Rules on Every File Edit & Implementation (STRICT ENFORCEMENT)
Whenever you edit an existing file or implement new code, you MUST follow these 4 rules:

1. **Regra 1 - Zero Enums Hardcoded**:
   - Sempre que editar um arquivo, verifique se existe algum valor de enum (tipos, status, periodicidades, categorias, prioridades, papéis, etc.) em texto literal hardcoded e substitua-o imediatamente pelo enum canónico correspondente de `src/enums/index.js` / `shared/enums/index.js` (e.g. `EventType`, `EventStatus`, `TimelineType`, `TimelineStatus`, `EventPriority`, `EventPeriodicity`, `EventRecurrence`, `EventDeletionMode`, etc.).
   - Nunca crie aliases redundantes em arquivos de enum nem compare com variantes de string.

2. **Regra 2 - Zero Strings / Labels / Messages Hardcoded**:
   - Sempre que editar um arquivo, verifique se existem labels, títulos, botões, placeholders, mensagens de validação/toast/erro em texto literal hardcoded ou em fallbacks com operador lógico (e.g. `t('key') || 'Texto'`).
   - Remova todos os textos literais e fallbacks. Registre as novas chaves tanto no dicionário inglês (`en`) quanto português (`pt`) de `shared/i18n/translations.js` e consuma exclusivamente via `t('key')`.

3. **Regra 3 - Zero Cores Hardcoded (Usar TimelineColor & TIMELINE_COLOR_PRESETS + Checagem Obrigatória)**:
   - TODAS as cores hardcoded (hexadecimais `'#...'`, RGBs literais, gradientes hardcoded) DEVEM ser obrigatoriamente repostas pelas constantes de `TimelineColor` / `TIMELINE_COLOR_PRESETS` / `getDefaultTimelineColor` ou variáveis de tema CSS (e.g. `var(--border-glass)`, `var(--primary)`, `var(--bg-card)`).
   - **Checagem Final Obrigatória**: Ao final de CADA edição de arquivo, execute uma varredura/grep de busca por `#` e valores de cor no arquivo editado para garantir e certificar que absolutamente NENHUMA cor hardcoded restou.

4. **Regra 4 - Zero Hardcoded em Novas Implementações**:
   - Ao implementar qualquer nova funcionalidade, modal, endpoint, serviço ou componente: NUNCA crie labels, placeholders, mensagens, cores ou enums hardcoded.
   - Sempre verifique e reutilize os enums, cores e traduções existentes em `shared/enums/index.js` e `shared/i18n/translations.js` antes de criar novos.

## Code Conventions
- Use ES modules (import/export)
- Use `date-fns` for date operations (never native Date for formatting)
- Use `generateUUID()` from `src/utils/uuid.js` for new IDs
- Toast notifications via `useToast()` hook
- Translation via `useTranslation()` hook
- Prefer functional components with hooks
- Use React.memo for performance-critical components

## Database Schema (Supabase)
Main tables: timeboards, timelines, events, loan_contracts, persons

New tables (migrations in `server/infrastructure/database/supabase/migrations/`): since 2026-10-30 Supabase no longer grants Data API access to new tables automatically. Migration 0016 sets default privileges for `service_role` (the only role the API server uses); still add `GRANT SELECT, INSERT, UPDATE, DELETE ON public.<table> TO service_role;` next to each `CREATE TABLE`, and never grant `anon` / `authenticated` (browsers do not use the Data API).

## Environment Variables
Server requires `.env` file with:
- `PORT` (default: 3001)
- Supabase credentials
- Brevo API key (email)

## Language
- UI is primarily in Portuguese (PT)
- Code comments in English
- i18n support for PT and EN
