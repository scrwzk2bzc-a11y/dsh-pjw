/**
 * DSH PRW bundle entry point.
 *
 * The actual value of this package is its bundle patch: four agent presets
 * (prw-lead, prw-pm, prw-wh, prw-review) and the bundled PRW skills. This no-op
 * Host plugin export keeps the package a normal DSH plugin; it registers no
 * tools, performs no I/O and needs no configuration.
 */
export const name = 'dsh-pjw';

export function apply() {
  // Intentionally empty: presets and skills are declared in cordis.patch.yml.
}
