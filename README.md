# Clina

Clina is a Forge app that gathers traceability evidence for audits in regulated
medical-software projects (IEC 62304 / 21 CFR Part 11 style evidence): it seals
Confluence page baselines against Jira issues, detects drift, blocks closure on
drift, and exposes the evidence through a Rovo agent, MCP tools, and Teamwork
Graph queries.

> Work in progress for Atlassian Codegeist 2026. The full README (problem,
> architecture, install and test instructions) lands with Phase 5 delivery
> readiness.

## Agent skills (regenerating)

The `.claude/skills`, `.cursor/skills`, `.gemini/skills` and `.github/skills`
folders are generated and intentionally not committed. Regenerate them with:

```
forge skills install
```
