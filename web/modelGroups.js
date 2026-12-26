const levels = ['low', 'medium', 'high', 'xhigh']

export function groupModels(provider, models) {
  const groups = new Map()
  for (const model of models) {
    const match = provider === 'agy' && model.id.match(/^(.+)-(low|medium|high|xhigh)$/i)
    const level = match && match[2].toLowerCase()
    const key = match ? 'level:' + match[1] : 'single:' + model.id
    if (!groups.has(key)) {
      groups.set(key, {
        label: match ? model.label.replace(/\s*\((low|medium|high|xhigh)\)$/i, '') : model.label,
        variants: [],
        defaultId: model.id,
      })
    }
    const group = groups.get(key)
    group.variants.push({ model, level })
    if (model.id === 'gemini-helium-high') group.defaultId = model.id
  }
  for (const group of groups.values()) {
    group.variants.sort((a,b) => levels.indexOf(a.level) - levels.indexOf(b.level))
  }
  return [...groups.values()]
}
