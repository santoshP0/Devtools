export const FIRST = ['Alice','Bob','Carol','Dave','Eve','Frank','Grace','Henry','Iris','Jack','Kate','Liam','Mia','Noah','Olivia','Paul','Quinn','Rachel','Sam','Tara','Uma','Victor','Wendy','Xander','Yara','Zoe']
export const LAST  = ['Smith','Jones','Williams','Brown','Davis','Miller','Wilson','Moore','Taylor','Anderson','Thomas','Jackson','White','Harris','Martin','Garcia','Martinez','Robinson','Clark','Rodriguez']
export const DOMAINS = ['gmail.com','yahoo.com','outlook.com','proton.me','icloud.com','example.com','company.io']
export const STREETS = ['Main St','Oak Ave','Elm St','Park Blvd','Cedar Ln','Maple Dr','Pine Rd','Willow Way']
export const CITIES  = ['New York','London','Tokyo','Berlin','Paris','Sydney','Toronto','Amsterdam','Singapore','Dubai']
export const COUNTRIES = ['USA','UK','Japan','Germany','France','Australia','Canada','Netherlands','Singapore','UAE']
export const JOBS  = ['Engineer','Designer','Manager','Analyst','Developer','Consultant','Architect','Director','Lead','Specialist']
export const DEPTS = ['Engineering','Design','Marketing','Sales','Finance','HR','Product','Operations','Legal']

export function rand<T>(arr: T[]): T { return arr[Math.floor(Math.random()*arr.length)] }
export function randInt(min: number, max: number) { return min+Math.floor(Math.random()*(max-min+1)) }
export function uuidv4m() { return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:r&3|8).toString(16)}) }

export const FIELD_TYPES = ['First Name','Last Name','Full Name','Email','Phone','UUID','Age','Company','Job Title','Department','City','Country','Street Address','Zip Code','URL','IP Address','Boolean','Integer','Float','Date']

export function generateField(type: string): string | number | boolean {
  const fn = rand(FIRST), ln = rand(LAST)
  switch(type) {
    case 'First Name':    return fn
    case 'Last Name':     return ln
    case 'Full Name':     return `${fn} ${ln}`
    case 'Email':         return `${fn.toLowerCase()}.${ln.toLowerCase()}${randInt(1,99)}@${rand(DOMAINS)}`
    case 'Phone':         return `+1 (${randInt(200,999)}) ${randInt(100,999)}-${randInt(1000,9999)}`
    case 'UUID':          return uuidv4m()
    case 'Age':           return randInt(18, 70)
    case 'Company':       return `${rand(LAST)} ${rand(['Inc','LLC','Corp','Ltd','Co'])}`
    case 'Job Title':     return `${rand(['Senior','Junior','Lead','Principal','Staff'])} ${rand(JOBS)}`
    case 'Department':    return rand(DEPTS)
    case 'City':          return rand(CITIES)
    case 'Country':       return rand(COUNTRIES)
    case 'Street Address':return `${randInt(1,9999)} ${rand(STREETS)}`
    case 'Zip Code':      return String(randInt(10000,99999))
    case 'URL':           return `https://${rand(LAST).toLowerCase()}.${rand(['com','io','dev','app','net'])}`
    case 'IP Address':    return `${randInt(1,254)}.${randInt(0,254)}.${randInt(0,254)}.${randInt(1,254)}`
    case 'Boolean':       return Math.random() > 0.5
    case 'Integer':       return randInt(0, 10000)
    case 'Float':         return parseFloat((Math.random()*1000).toFixed(2))
    case 'Date':          return new Date(Date.now()-randInt(0,1e10)).toISOString().slice(0,10)
    default: return ''
  }
}
