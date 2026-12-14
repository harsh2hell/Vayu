// One plain sentence for the current state of the North Indian Ocean.
export function situation(storms, { syncing = false } = {}) {
  const active = storms.filter((s) => s.status === 'ACTIVE');
  const weakening = storms.filter((s) => s.status === 'WEAKENING');
  if (active.length) {
    const s = active[0];
    const stage = s.official_stage || s.intensity?.category?.name || 'Cyclone';
    return {
      tone: 'danger',
      headline: `${stage} ${s.name} is active over the ${s.basin || 'North Indian Ocean'}.`,
      lead: s,
      more: active.length > 1 ? `${active.length - 1} more system${active.length > 2 ? 's are' : ' is'} active.` : null,
    };
  }
  if (weakening.length) {
    const s = weakening[0];
    const stage = (s.official_stage || 'low pressure area').toLowerCase();
    return {
      tone: 'watch',
      headline: `No cyclone is active. ${s.name[0] + s.name.slice(1).toLowerCase()} has weakened into a ${stage}.`,
      lead: s,
    };
  }
  if (syncing) {
    return { tone: 'calm', headline: 'Fetching the latest reports from IMD, JTWC and GDACS…', lead: null, syncing: true };
  }
  return { tone: 'calm', headline: 'No cyclone is active over the Bay of Bengal or the Arabian Sea.', lead: null };
}
