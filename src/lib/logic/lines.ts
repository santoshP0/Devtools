export const OPS = [
  { id:'sort-az',   label:'Sort A → Z',      fn: (lines: string[]) => [...lines].sort((a,b) => a.localeCompare(b)) },
  { id:'sort-za',   label:'Sort Z → A',      fn: (lines: string[]) => [...lines].sort((a,b) => b.localeCompare(a)) },
  { id:'sort-len',  label:'Sort by length',  fn: (lines: string[]) => [...lines].sort((a,b) => a.length - b.length) },
  { id:'reverse',   label:'Reverse order',   fn: (lines: string[]) => [...lines].reverse() },
  { id:'dedupe',    label:'Remove duplicates',fn: (lines: string[]) => [...new Set(lines)] },
  { id:'trim',      label:'Trim whitespace', fn: (lines: string[]) => lines.map(l => l.trim()) },
  { id:'remove-empty', label:'Remove empty lines', fn: (lines: string[]) => lines.filter(l => l.trim()) },
  { id:'shuffle',   label:'Shuffle',         fn: (lines: string[]) => { const a=[...lines]; for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a } },
  { id:'lowercase', label:'Lowercase',       fn: (lines: string[]) => lines.map(l => l.toLowerCase()) },
  { id:'uppercase', label:'Uppercase',       fn: (lines: string[]) => lines.map(l => l.toUpperCase()) },
  { id:'number',    label:'Add numbers',     fn: (lines: string[]) => lines.map((l,i) => `${i+1}. ${l}`) },
]
