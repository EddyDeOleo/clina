# Clina — Terms of Use

Clina is a prototype Forge app built by Eddy De Oleo (independent
developer) for Atlassian Codegeist 2026. It provides traceability
evidence for audits: it seals a SHA-256 baseline of a Confluence
requirement page against a Jira issue, detects later content drift,
and can block closing a drifted issue in Jira. It is not a certified
compliance tool and makes no compliance or certification claim.

## As-is basis

The app is provided "as is", for evaluation purposes, without warranty
of any kind, express or implied, including fitness for any particular
purpose. Use it only on sites and projects where testing a prototype
is acceptable. The developer is not liable for decisions made on the
basis of drift evidence shown by the app.

## What to know before enabling it

- Installing the app requests Jira and Confluence read/write scopes,
  Teamwork Graph read scopes and app storage. A site administrator must
  install it and review the consent screen.
- Data the app stores stays in Forge storage on the customer's own
  Atlassian site. See PRIVACY.md for the exact storage inventory.
- The workflow validator is deliberately **fail-open**: if it cannot
  reach Confluence or storage, it allows the transition and logs the
  error, rather than freezing every closure in the project.
- Issues with no sealed baseline (**UNSEALED**) are never blocked.
  Sealing is the explicit act that opts an issue into enforcement.
- The background Confluence trigger can lag by minutes. The panel and
  validator recompute live and do not depend on it.
- The app uses Preview modules (`jira:workflowValidator`, `rovo:mcp`)
  and Teamwork Graph, which runs as the invoking user only.
- The Rovo agent features require a Rovo-enabled site. Without Rovo,
  the panel, matrix page, drift engine and validator still work.

## Responsibility

The installing organisation is responsible for deciding how drift
evidence is used in its own processes and audits. Nothing in this app
replaces the organisation's own quality system, review, or regulatory
obligations.

## Contact

Support and questions: https://github.com/EddyDeOleo/clina/issues
