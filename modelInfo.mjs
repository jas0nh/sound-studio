// Both Codex catalogs use a stable slug and separate reasoning metadata.
export function modelInfo(item) {
  const model = {id: item.slug, label: item.display_name || item.slug}
  const levels = item.supported_reasoning_levels
  if (!Array.isArray(levels)) return model
  const efforts = [...new Set(levels.map(level => typeof level === 'string' ? level : level?.effort)
    .filter(value => typeof value === 'string' && /^[a-z][a-z0-9_-]{0,31}$/.test(value)))]
  if (efforts.length) model.efforts = efforts
  if (efforts.includes(item.default_reasoning_level)) model.defaultEffort = item.default_reasoning_level
  return model
}
