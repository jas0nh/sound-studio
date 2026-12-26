import test from 'node:test'
import assert from 'node:assert/strict'
import { groupModels } from '../web/modelGroups.js'

test('Agy groups thinking levels without inventing unsupported variants', () => {
  const items = [
    {id:'gemini-helium-xhigh',label:'Gemini Helium (XHigh)'},
    {id:'gemini-helium-low',label:'Gemini Helium (Low)'},
    {id:'gemini-helium-high',label:'Gemini Helium (High)'},
    {id:'orchestrator-neon',label:'Orchestrator (Neon)'},
    {id:'orchestrator',label:'Orchestrator (Carbon)'},
  ]
  const groups = groupModels('agy',items)
  assert.equal(groups.length,3)
  assert.equal(groups[0].label,'Gemini Helium')
  assert.equal(groups[0].defaultId,'gemini-helium-high')
  assert.deepEqual(groups[0].variants.map(v=>v.level),['low','high','xhigh'])
  assert.equal(groupModels('chatgpt',items).length,items.length)
  assert.equal(groupModels('ark',items).length,items.length)
})
