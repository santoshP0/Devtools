export const MERMAID_TEMPLATES: { name: string; code: string }[] = [
  { name: 'Flowchart', code: `flowchart LR
    A[Start] --> B{Is it working?}
    B -->|Yes| C[Ship it]
    B -->|No| D[Debug]
    D --> B` },
  { name: 'Sequence', code: `sequenceDiagram
    participant U as User
    participant A as App
    participant S as Server
    U->>A: Click button
    A->>S: API request
    S-->>A: JSON response
    A-->>U: Update screen` },
  { name: 'Class', code: `classDiagram
    Animal <|-- Duck
    Animal <|-- Fish
    Animal : +int age
    Animal : +isMammal() bool
    Duck : +swim()
    Fish : -canEat()` },
  { name: 'State', code: `stateDiagram-v2
    [*] --> Idle
    Idle --> Loading: fetch
    Loading --> Ready: ok
    Loading --> Failed: error
    Failed --> Loading: retry
    Ready --> [*]` },
  { name: 'Entity relationship', code: `erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ LINE_ITEM : contains
    CUSTOMER {
        string name
        string email
    }
    ORDER {
        int id
        date created
    }` },
  { name: 'Gantt', code: `gantt
    title Release plan
    dateFormat YYYY-MM-DD
    section Build
    Design      :a1, 2026-01-05, 5d
    Development :a2, after a1, 10d
    section Release
    Testing     :b1, after a2, 5d
    Launch      :milestone, after b1, 0d` },
  { name: 'Pie', code: `pie title Traffic sources
    "Search" : 45
    "Direct" : 30
    "Social" : 25` },
  { name: 'Mindmap', code: `mindmap
  root((Project))
    Design
      Wireframes
      Colours
    Build
      Frontend
      Backend` },
  { name: 'Git graph', code: `gitGraph
    commit
    branch feature
    checkout feature
    commit
    commit
    checkout main
    merge feature
    commit` },
]
