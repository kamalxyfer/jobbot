'use strict';

const AUTOMATION_TITLE = /\b(?:workflow|process|business process|intelligent|AI|operations?|RPA) automation\b|\b(?:RPA|UiPath|Power Automate|automation specialist|automation analyst|automation consultant|automation engineer|hyperautomation|process excellence|process improvement)\b/i;
const OPERATIONS_TITLE = /\b(?:operations?|process|workflow) (?:analyst|associate|coordinator|specialist|executive|officer|lead|manager)\b|\b(?:analyst|associate|coordinator|specialist|executive|lead|manager)\b[^\n]{0,30}\boperations?\b|\b(?:operations? excellence|operational excellence|case management|transaction processing|AI operations?|business process improvement)\b/i;
const DOMAIN_TITLE = /\b(?:IP|patent|intellectual property)\b.{0,25}\b(?:renewal\w*|operations?|analyst|associate|specialist|coordinator)\b/i;
const EXCLUDED_TITLE = /\b(?:product (?:management|manager|owner|designer|marketing|strategy|head|director)|program manager|project manager|intern|trainee|director|vice president|VP|chief|principal|head of|general manager|sales manager|telco|telecom operations|procurement|KYC|AML|recruiter|software engineer|software developer|DevOps|SRE|security operations|SOC analyst|fraud investigation|site reliability|test automation|QA automation|quality assurance engineer|industrial automation|automation testing|network operations|plant operations|warehouse operations|KYC analyst|AML analyst|clinical operations|manufacturing)\b/i;
const PRACTICE = [
  ['Workflow automation', /\b(?:workflow automation|process automation|automate manual|automate repetitive|automated workflows?|workflow design|business process automation)\b/i],
  ['RPA / Orchestrator', /\b(?:RPA|robotic process automation|UiPath|Orchestrator|Blue Prism|Automation Anywhere|Power Automate|n8n|Zapier|Make\.com)\b/i],
  ['AI automation', /\b(?:AI automation|AI-enabled workflows?|AI-powered workflows?|AI agents?|agentic workflows?|LLM workflows?|AI workflow|automate .{0,35}using AI|AI-powered automation)\b/i],
  ['Process improvement', /\b(?:process improvement|process excellence|process optimization|continuous improvement|process mapping|operational excellence)\b/i],
  ['Operations & service delivery', /\b(?:business operations|service operations|case management|service delivery|transaction(?:al)? processing|service requests?|SLA|back.office|escalation management|queue management)\b/i],
  ['Salesforce / SAP', /\b(?:Salesforce|SAP ISU|SAP C4C|CRM|ERP|orchestrator)\b/i],
  ['Reporting & data validation', /\b(?:data validation|quality checks?|operational reporting|data quality|reconcil\w+|dashboards?|advanced Excel|data accuracy)\b/i],
  ['IP renewals', /\b(?:patent renewals?|IP renewals?|patent annuit\w+|intellectual property renewals?)\b/i],
];

function declaredExperience(description) {
  const text = description.replace(/\s+/g, ' ');
  const requirement = /(?:\b(?:minimum(?: of)?|at least|requires?|required|must have|looking for)\s+)?\b(\d{1,2})(?:\s*(?:-|–|—|to)\s*(\d{1,2}))?\s*\+?\s*years?(?:\s+(?:of|in|with|relevant|professional|hands.on|working|work|prior|total)){0,4}\s+(?:experience|exp\b)/gi;
  const results = [];
  for (const match of text.matchAll(requirement)) {
    const value = Number(match[1]);
    const prefix = text.slice(Math.max(0, match.index - 90), match.index);
    if (!value || value > 18 || /(?:over|celebrat\w*|established|founded|industry leadership)\s*$/i.test(prefix)) continue;
    if (/\b(?:preferred|nice.to.have|advantage|bonus)\b/i.test(text.slice(match.index + match[0].length, match.index + match[0].length + 40))) continue;
    results.push(value);
  }
  return results.length ? Math.max(...results) : null;
}

function postedPay(job) {
  if (job.pay && Array.isArray(job.pay) && job.pay.length === 2 &&
      job.pay.every(n => Number.isFinite(n) && n > 0) && job.pay[0] <= job.pay[1]) return job.pay;
  const text = job.description.replace(/[–—]/g,'-');
  const units = /(?:^|[\s(:])(?:₹\s*|INR\s*|Rs\.?\s*)?(\d{1,3}(?:\.\d{1,2})?)(?:\s*(?:-|to)\s*(?:₹\s*|INR\s*|Rs\.?\s*)?(\d{1,3}(?:\.\d{1,2})?))?\s*(?:LPA\b|lacs?\s*(?:p\.?a\.?|per annum|per year|annually|CTC)|lakhs?\s*(?:p\.?a\.?|per annum|per year|annually|CTC)|L\s+(?:per annum|per year|CTC))/gi;
  for (const match of text.matchAll(units)) {
    const context = text.slice(Math.max(0, match.index-32), match.index+match[0].length+28);
    if (/\b(?:current|previous|last drawn|expected salary|incentives? only|revenue|sales target)\b/i.test(context)) continue;
    const numbers = [Number(match[1]), Number(match[2] || match[1])];
    if (numbers[0] >= 1 && numbers[1] >= numbers[0]) return numbers;
  }
  const annual = /(?:₹|\bINR|\bRs\.?)\s*(\d[\d,]{4,})(?:\s*(?:-|to)\s*(?:₹|INR|Rs\.?)?\s*(\d[\d,]{4,}))?\s*(?:per year|per annum|annually|\/\s*year|CTC)\b/i.exec(text);
  if (annual) {
    const numbers = [annual[1], annual[2] || annual[1]].map(value => Number(value.replaceAll(',','')) / 100000);
    if (numbers[0] >= 1 && numbers[1] >= numbers[0]) return numbers;
  }
  return null;
}

function closingHasPassed(text, now = new Date()) {
  const found = text.match(/\b(?:deadline to apply|application deadline|apply by|closing date)\s*[:–-]?\s*(?:\n\s*)?([A-Z][a-z]+ \d{1,2},? \d{4}|\d{1,2} [A-Z][a-z]+ \d{4}|\d{4}-\d{2}-\d{2})/i);
  if (!found) return false;
  const date = new Date(found[1]);
  return Number.isFinite(date.getTime()) && now.getTime() > date.getTime() + 42 * 3600 * 1000;
}

function evaluateJob(job, profile) {
  const {title, description, location} = job;
  if (!terms(profile.search_locations).some(place => has(location,place)) || EXCLUDED_TITLE.test(title) || closingHasPassed(description)) return null;
  const titleAutomation = AUTOMATION_TITLE.test(title);
  const titleOperations = OPERATIONS_TITLE.test(title);
  const titleDomain = DOMAIN_TITLE.test(title);
  const titleUser = terms(profile.search_roles).some(term => has(title,term));
  const signals = PRACTICE.map(([label, pattern]) => ({label, present:pattern.test(title+' '+description)}));
  const responsibilities = signals.filter(x=>x.present).map(x=>x.label);
  const automationDuties = signals.slice(0,3).some(x=>x.present);
  const manager = /\b(?:manager|supervisor|team lead|lead)\b/i.test(title);
  const level = /\bsenior (?:[\w-]+ ){0,3}associate\b|\bsr\.? (?:[\w-]+ ){0,3}associate\b/i.test(title) ? 'Senior Associate' :
    manager ? 'Manager / Lead' : /\b(?:senior|sr\b)\b/i.test(title) ? 'Senior IC' : /\bassociate\b/i.test(title) ? 'Associate' : 'Analyst / Specialist';
  const minYears = declaredExperience(description);
  const userYears = Number(profile.years_experience);
  if (minYears !== null && minYears > userYears) return null;
  if (manager && (!profile.include_managers || minYears === null || responsibilities.length < 3 || (!automationDuties && !titleDomain))) return null;
  if (!titleAutomation && !titleDomain && !titleOperations && !(titleUser && automationDuties && responsibilities.length >= 2)) return null;
  if (!titleAutomation && !titleDomain && titleOperations && responsibilities.length < 2) return null;
  const resumeSkills = terms(profile.skills).filter(skill => has(title+' '+description, skill));
  if (terms(profile.skills).length && !resumeSkills.length) return null;
  const salary = postedPay(job);
  if (salary && (salary[1] < profile.min_lpa || salary[0] > profile.max_lpa)) return null;
  const outsideBand = salary && (salary[0] < profile.min_lpa || salary[1] > profile.max_lpa);
  const score = Math.min(98, 38+(titleAutomation?19:0)+(titleDomain?16:0)+(titleOperations?10:0)+
    responsibilities.length*4+Math.min(18,resumeSkills.length*4)+(minYears!==null?4:0)-(manager?7:0));
  if (score < 58) return null;
  return {job, score, level, minYears, salary, outsideBand, responsibilities, resumeSkills};
}

function payText(result) {
  if (!result.salary) return 'Salary not disclosed';
  const [lo,hi]=result.salary.map(value=>Number(value.toFixed(2)));
  return `Posted ₹${lo}${lo!==hi?'–'+hi:''} LPA${result.outsideBand?' · overlaps your target':''}`;
}
