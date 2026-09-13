# ADR-006: Vantage modular platform and Twenty compatibility spike

## Status

Proposed — the platform direction is accepted; the Twenty foundation remains conditional
on the compatibility spike.

## Date

2026-08-29

## Context

The project began as an exhibition CardDesk speed-run for Bright Office Products. Later
documentation correctly expanded the scope, but the governing agent rules continued to
describe a bespoke single-SME product, reject comparison with Zoho, and treat
configurability as damage. That repeatedly pulled implementation back toward BOP-specific
catalogues, prompts and workflows inside shared platform code.

The intended product is Vantage: a configurable platform spanning CRM, sales, service,
operations, inventory, finance integrations, communications and intelligence. Each
client receives only the modules relevant to it. CardDesk is one module and BOP is one
client/domain pack.

Current Twenty has a substantial application platform: custom objects/fields/relations,
private applications, views and layouts, sandboxed front components, workflows,
HTTP/cron/database-event logic functions and existing integration examples. Earlier
rejection relied partly on the monorepo root's stale `0.2.1` package value rather than
the current server/SDK version, and assumed differentiating workflows would necessarily
require core modification.

## Decision

Use Twenty as the primary reference and preferred foundation candidate. Run a bounded
compatibility spike before adopting it:

- keep Twenty core unmodified and version-pinned;
- implement shared Vantage capabilities and client/domain packs as private apps;
- retain CardDesk's offline Cloudflare capture as an external edge module initially;
- use external services for immutable media, AI and heavy integrations where appropriate;
- prove module and tenant isolation using BOP plus a clean control workspace; and
- record every mandatory requirement that cannot be satisfied through published
  interfaces.

Adopt unmodified Twenty plus private Vantage apps if the spike passes. A separate Vantage
frontend may use published APIs when supported UI surfaces are insufficient. Fork Twenty
core or continue a custom kernel only after a new accepted ADR documents a concrete
failed requirement, operating cost, upgrade plan and licensing position.

## Why not copy Twenty and rebuild it

Copying the core as a template would inherit its schema engine, permissions, workflows,
GraphQL layer, queues and migrations while severing the upstream upgrade path. It would
also retain AGPL or commercial obligations for copied code. That is usually more work
than running the maintained core and rebuilding only Vantage's differentiated modules and
experience.

Twenty's architecture, application examples and MIT-licensed SDK/UI packages may be used
as templates where their licences permit. Large-scale core copying is not an accepted
shortcut.

## Alternatives considered

### Continue the current custom kernel

- Advantage: complete control and excellent fit for CardDesk's current Cloudflare edge.
- Cost: Vantage must rebuild permissions, metadata, workflows, integrations, activity,
  search, migrations and administration before differentiated client workflows.
- Decision: fallback only if the spike fails a mandatory requirement.

### Fork Twenty immediately

- Advantage: unrestricted product-shell changes within the technical source.
- Cost: highest upgrade burden and clearest AGPL/commercial licensing consequences.
- Decision: rejected as the default; requires explicit later approval.

### Copy UI or concepts into the current application

- Advantage: incremental visual and metadata improvements.
- Cost: does not provide the platform plumbing and can create a superficial clone while
  retaining the custom-kernel maintenance burden.
- Decision: allowed selectively for MIT packages and proven patterns, not as the
  foundation strategy.

## Consequences

- BOP catalogue, cartridge compatibility and sales playbooks must become an installable
  BOP pack rather than shared defaults.
- Cloudflare remains valid for capture, media and edge processing but does not constrain
  the central platform to Workers or D1.
- The existing 19-commit platform branch remains a prototype until its security and data
  integrity defects are split and repaired.
- Tenancy model, branding tolerance, data residency, row-level permissions, source-code
  obligations and the client's actual recorder interface remain explicit spike inputs,
  not assumptions.
