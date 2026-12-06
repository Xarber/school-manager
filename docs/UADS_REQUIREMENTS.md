# UADS traceability

The authoritative requirements are the user-supplied UADS of 2026-12-06. The registry in config/uads-requirements.json currently indexes all numbered sections as stable section-level IDs. Individual verification gates still need decomposition and evidence; the manifest marks them pending. No blanket compliance is inferred from structural validation.

Run python3 scripts/validate-uads.py after installing jsonschema. The validator checks IDs, required fields, exceptions and evidence references. Source checks run in the UADS quality workflow. See ACTIVE_TASKS.md for open implementation and verification.
