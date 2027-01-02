import device from '../docs/drift.md?raw'
import scholar from '../docs/scholar.md?raw'
import curves from '../docs/curve-digitization.md?raw'
import analyst from '../docs/data.md?raw'
import atom from '../docs/atom.md?raw'
import potentials from '../docs/ml-potentials.md?raw'
import pilot from '../docs/agents.md?raw'
import { rankDocs } from './retrieval.js'

// Regenerate the searchable method corpus from the shipped documentation on every build.
const docs = [
  ['Device', 'drift', device],
  ['Scholar', 'scholar', scholar],
  ['Scholar', 'curve-digitization', curves],
  ['Analyst', 'data', analyst],
  ['Atom', 'atom', atom],
  ['Atom', 'ml-potentials', potentials],
  ['Pilot', 'agents', pilot],
].flatMap(([page, name, text]) => {
  let section = page
  return text
    .replace(/```[^]*?```/g, '')
    .split(/\n{2,}/)
    .flatMap((block) => {
      if (block.startsWith('#')) {
        section = block.split('\n')[0].replace(/^#+ /, '')
        return []
      }
      const clean = block
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[`*]/g, '')
        .trim()
      return clean
        .split(/\n(?=[-\d])|(?<=[。\.])\s+(?=.{230})/)
        .filter((x) => x.length >= 28)
        .flatMap((x) =>
          (x.match(/[\s\S]{1,500}/g) || []).map((chunk) => ({
            title: page + ' · ' + section,
            text: chunk,
            page,
            url: 'https://github.com/TMM-Group/PerovPilot/blob/v0.11.0/docs/' + name + '.md',
          })),
        )
    })
})
export function searchMethods(question, topic) {
  const matching = rankDocs(question, docs, 4)
  if (!matching.length && topic)
    return rankDocs(
      topic.text,
      docs.filter((d) => d.page === topic.page),
      2,
    )
  return matching.slice(0, 2)
}
