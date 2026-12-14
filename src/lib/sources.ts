// Every published source named in docs/sepsis_alert_v2.pdf ("Sources" section and the sources added
// for cultures, wounds, GCS, trends, bedside entry and outcomes). The engine cites these by id.
// Where the exact URL in the PDF could not be read, the link is a search for the cited title.

export interface Source {
  id: string;
  topic: string;
  citation: string;
  url: string;
  group: "Core criteria" | "Cultures" | "Wound photo and GCS" | "Trends and baselines" | "Bedside entry" | "Product and outcomes" | "Home";
}

const pubmed = (q: string) => `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(q)}`;

export const SOURCES: Source[] = [
  { id: "sepsis3", group: "Core criteria", topic: "Sepsis and septic shock definitions", citation: "Singer M et al. The Third International Consensus Definitions for Sepsis and Septic Shock (Sepsis-3). JAMA 2016;315(8):801–10", url: "https://pubmed.ncbi.nlm.nih.gov/26903338/" },
  { id: "qsofa", group: "Core criteria", topic: "qSOFA", citation: "Seymour CW et al. Assessment of Clinical Criteria for Sepsis. JAMA 2016;315(8):762–74", url: "https://pubmed.ncbi.nlm.nih.gov/26903335/" },
  { id: "sirs", group: "Core criteria", topic: "SIRS and Sepsis-1", citation: "Bone RC et al. ACCP/SCCM Consensus Conference: Definitions for sepsis and organ failure. 1992", url: "https://pubmed.ncbi.nlm.nih.gov/1303622/" },
  { id: "sepsis2", group: "Core criteria", topic: "Sepsis-2", citation: "Levy MM et al. 2001 SCCM/ESICM/ACCP/ATS/SIS International Sepsis Definitions Conference. Crit Care Med 2003;31(4):1250–6", url: "https://pubmed.ncbi.nlm.nih.gov/12682500/" },
  { id: "ssc2021", group: "Core criteria", topic: "Screening tools, lactate, capillary refill", citation: "Evans L et al. Surviving Sepsis Campaign: international guidelines 2021. Crit Care Med 2021;49(11):e1063–e1143", url: "https://pubmed.ncbi.nlm.nih.gov/34605781/" },
  { id: "news2", group: "Core criteria", topic: "NEWS2 chart and thresholds", citation: "Royal College of Physicians. National Early Warning Score (NEWS) 2. London: RCP, 2017", url: "https://www.rcp.ac.uk/improving-care/resources/national-early-warning-score-news-2/" },
  { id: "nhsNews2", group: "Core criteria", topic: "NEWS2 endorsement for sepsis", citation: "NHS England. National Early Warning Score", url: "https://www.england.nhs.uk/ourwork/clinical-policy/sepsis/nationalearlywarningscore/" },
  { id: "nice", group: "Core criteria", topic: "Risk criteria, community and hospital", citation: "NICE NG253. Suspected sepsis: evaluating risk (replaced NG51, Nov 2025; recheck wording before citing)", url: "https://www.nice.org.uk/guidance/ng253" },
  { id: "niceFlow", group: "Core criteria", topic: "Hospital actions by NEWS2 band", citation: "NICE NG253 flowchart: acute hospital settings with NEWS2", url: "https://www.nice.org.uk/guidance/ng253" },
  { id: "kdigo", group: "Core criteria", topic: "Acute kidney injury", citation: "KDIGO Clinical Practice Guideline for AKI, 2012: definition and staging", url: "https://kdigo.org/guidelines/acute-kidney-injury/" },
  { id: "berger", group: "Core criteria", topic: "Shock index", citation: "Berger T et al. Shock index and early recognition of sepsis in the ED: pilot study. West J Emerg Med 2013;14(2):168–74", url: pubmed("Shock index and early recognition of sepsis in the emergency department: pilot study") },
  { id: "aitoufella", group: "Core criteria", topic: "Mottling score", citation: "Ait-Oufella H et al. Mottling score predicts survival in septic shock. Intensive Care Med 2011;37(5):801–7", url: pubmed("Mottling score predicts survival in septic shock Ait-Oufella") },
  { id: "cdcSsi", group: "Core criteria", topic: "Surgical site infection signs", citation: "CDC NHSN Surgical Site Infection checklist, January 2026", url: "https://www.cdc.gov/nhsn/pdfs/pscmanual/9pscssicurrent.pdf" },
  { id: "bluebelle", group: "Home", topic: "Patient-reported wound assessment", citation: "Bluebelle Study Group. Validation of the Bluebelle Wound Healing Questionnaire. Br J Surg 2019;106(3):226–35 (licence from Oxford University Innovation)", url: pubmed("Validation of the Bluebelle Wound Healing Questionnaire") },
  { id: "twist", group: "Home", topic: "Smartphone wound photos after discharge", citation: "Remote diagnosis of SSI using a mobile digital intervention: randomised controlled trial. npj Digit Med 2021", url: pubmed("remote diagnosis of surgical site infection mobile digital intervention randomised controlled trial npj Digital Medicine") },
  { id: "leenen", group: "Home", topic: "Home vital-sign monitoring after surgery", citation: "Leenen JPL et al. Remote home monitoring after colorectal surgery: feasibility study. JMIR Perioper Med 2023", url: pubmed("Leenen remote home monitoring colorectal surgery feasibility JMIR Perioperative Medicine") },
  { id: "hour1", group: "Cultures", topic: "Hour-1 bundle", citation: "Levy MM, Evans LE, Rhodes A. The Surviving Sepsis Campaign Bundle: 2018 update. Crit Care Med 2018;46(6):997–1000", url: pubmed("The Surviving Sepsis Campaign Bundle: 2018 update") },
  { id: "phantasi", group: "Cultures", topic: "Culture-negative vs culture-positive sepsis", citation: "Culture-negative vs culture-positive sepsis (PHANTASi trial sub-analysis). Crit Care 2019", url: pubmed("culture-negative culture-positive sepsis PHANTASi") },
  { id: "cultureNeg", group: "Cultures", topic: "Culture-negative sepsis outcomes", citation: "Culture-negative and culture-positive sepsis: characteristics and mortality", url: pubmed("culture-negative and culture-positive sepsis characteristics mortality") },
  { id: "southampton", group: "Wound photo and GCS", topic: "Southampton wound grading", citation: "Bailey IS et al. Community surveillance of complications after hernia surgery (Southampton wound grading scheme). BMJ 1992", url: pubmed("Bailey 1992 BMJ Southampton wound assessment hernia community surveillance") },
  { id: "mayoSsi", group: "Wound photo and GCS", topic: "AI SSI detection from photos", citation: "Imaging-based surgical site infection detection using AI (Mayo Clinic, Annals of Surgery 2025)", url: pubmed("surgical site infection detection artificial intelligence patient-submitted photos Annals of Surgery 2025") },
  { id: "mitSsi", group: "Wound photo and GCS", topic: "Phone-photo SSI models", citation: "CNN models for predicting surgical site infection from phone photos (MIT thesis, 2021)", url: "https://dspace.mit.edu/discover?query=surgical+site+infection+Rwanda" },
  { id: "gcs", group: "Wound photo and GCS", topic: "Glasgow Coma Scale structured approach", citation: "Glasgow Coma Scale: structured approach and GCS Assessment Aid", url: "https://www.glasgowcomascale.org/" },
  { id: "agcs", group: "Wound photo and GCS", topic: "Automated GCS feasibility", citation: "Automated GCS (aGCS) feasibility abstract, MHSRS 2026", url: "https://www.google.com/search?q=automated+Glasgow+Coma+Scale+aGCS+MHSRS+2026" },
  { id: "seeme", group: "Wound photo and GCS", topic: "SeeMe covert movement detection", citation: "SeeMe: computer vision detects covert facial movements (Stony Brook)", url: pubmed("SeeMe computer vision covert consciousness facial movements") },
  { id: "churpek", group: "Trends and baselines", topic: "Vital sign trends on the wards", citation: "Churpek MM et al. The value of vital sign trends for detecting clinical deterioration on the wards. Resuscitation 2016", url: pubmed("The value of vital sign trends for detecting clinical deterioration on the wards") },
  { id: "finnishNews", group: "Trends and baselines", topic: "NEWS trends and mortality", citation: "Trends in NEWS and mortality in 11,331 ward patients. Resuscitation Plus 2022", url: pubmed("National Early Warning Score trend mortality general ward Resuscitation Plus 2022") },
  { id: "deteriorationIndex", group: "Trends and baselines", topic: "Deterioration index with trends", citation: "Deterioration index with vital sign and lab trends. Crit Care Explor 2021", url: pubmed("deterioration index vital sign laboratory trends Critical Care Explorations 2021") },
  { id: "cusum", group: "Trends and baselines", topic: "CUSUM in clinical monitoring", citation: "CUSUM chart for continuous clinical monitoring. BMC Med Res Methodol 2007", url: pubmed("CUSUM clinical monitoring BMC Medical Research Methodology 2007") },
  { id: "adaptiveAlarms", group: "Trends and baselines", topic: "Adaptive and personalised alarm thresholds", citation: "Adaptive alarm thresholds in surgical ward patients (2022); personalised vital sign alarm thresholds (2019)", url: pubmed("personalised vital sign alarm thresholds surgical ward") },
  { id: "nsqhs", group: "Trends and baselines", topic: "Track observations graphically", citation: "Australian NSQHS standard, action 8.04", url: "https://www.safetyandquality.gov.au/standards/nsqhs-standards" },
  { id: "nihrRound", group: "Trends and baselines", topic: "Time per vital sign round", citation: "NIHR study: time taken per vital sign round (2024)", url: "https://www.google.com/search?q=NIHR+2024+time+taken+vital+signs+observation+round" },
  { id: "galicier", group: "Trends and baselines", topic: "Early post-op fever", citation: "Galicier C, Richet H. Early post-op fever is mostly non-infectious. 1985", url: pubmed("Galicier Richet 1985 postoperative fever") },
  { id: "crpThoracic", group: "Trends and baselines", topic: "Post-op CRP trajectories", citation: "Post-op CRP trajectories after thoracic surgery (2025)", url: pubmed("C-reactive protein trajectory after thoracic surgery 2025") },
  { id: "crpSpine", group: "Trends and baselines", topic: "CRP kinetics and SSI after spine surgery", citation: "CRP kinetics and SSI after spine surgery. Eur Spine J 2021", url: pubmed("C-reactive protein kinetics surgical site infection spine surgery European Spine Journal 2021") },
  { id: "crpAbdo", group: "Trends and baselines", topic: "CRP after abdominal surgery", citation: "CRP to rule out infection after abdominal surgery (meta-analysis, 2215 patients)", url: pubmed("C-reactive protein postoperative day 3 infectious complications abdominal surgery meta-analysis") },
  { id: "saps", group: "Trends and baselines", topic: "PCT-guided antibiotic stopping", citation: "de Jong E et al. SAPS trial. Lancet Infect Dis 2016", url: pubmed("de Jong procalcitonin-guided antibiotic discontinuation SAPS Lancet Infectious Diseases 2016") },
  { id: "niceCautions", group: "Trends and baselines", topic: "Temperature, heart rate and beta-blocker cautions", citation: "NICE NG253 section 1.4", url: "https://www.nice.org.uk/guidance/ng253" },
  { id: "schmidt", group: "Bedside entry", topic: "Electronic physiological surveillance", citation: "Schmidt PE et al. Impact of introducing an electronic physiological surveillance system on hospital mortality. BMJ Qual Saf 2015", url: pubmed("Impact of introducing an electronic physiological surveillance system on hospital mortality") },
  { id: "bmjEditorial", group: "Bedside entry", topic: "Ward monitoring intervals", citation: "Editorial on ward monitoring intervals and electronic surveillance. BMJ Qual Saf 2014", url: pubmed("BMJ Quality Safety 2014 editorial vital signs monitoring intervals wards") },
  { id: "seymour2017", group: "Product and outcomes", topic: "Time to treatment and mortality", citation: "Seymour CW et al. Time to treatment and mortality during mandated emergency care for sepsis. NEJM 2017", url: pubmed("Time to Treatment and Mortality during Mandated Emergency Care for Sepsis") },
  { id: "liu2017", group: "Product and outcomes", topic: "Timing of antibiotics", citation: "Liu VX et al. The timing of early antibiotics and hospital mortality in sepsis. AJRCCM 2017", url: pubmed("The Timing of Early Antibiotics and Hospital Mortality in Sepsis") },
  { id: "joshi", group: "Product and outcomes", topic: "Digital sepsis alerts", citation: "Joshi M et al. Digital alerting and outcomes in patients with sepsis: systematic review and meta-analysis. JMIR 2019", url: pubmed("Digital alerting and outcomes in patients with sepsis systematic review meta-analysis") },
  { id: "rudd", group: "Product and outcomes", topic: "Global sepsis burden 1990–2017", citation: "Rudd KE et al. Global sepsis incidence and mortality 1990–2017. Lancet 2020", url: pubmed("Global, regional, and national sepsis incidence and mortality, 1990-2017") },
  { id: "gbd2021", group: "Product and outcomes", topic: "Global sepsis burden 1990–2021", citation: "GBD 2021 sepsis. Lancet Glob Health 2025", url: pubmed("global sepsis incidence mortality 1990-2021 GBD Lancet Global Health 2025") },
  { id: "cdsco", group: "Product and outcomes", topic: "Medical device software regulation", citation: "CDSCO Guidance Document on Medical Device Software under MDR 2017", url: "https://cdsco.gov.in/" },
  { id: "mimic", group: "Product and outcomes", topic: "Retrospective tuning data", citation: "MIMIC-IV database (PhysioNet)", url: "https://physionet.org/content/mimiciv/" },
];

export type SourceId = (typeof SOURCES)[number]["id"];
export const SOURCE_NAME: Record<string, string> = {
  news2: "NEWS2",
  nice: "NICE NG253",
  niceFlow: "NICE NG253",
  sirs: "SIRS (Bone 1992)",
  qsofa: "qSOFA",
  sepsis3: "Sepsis-3",
  kdigo: "KDIGO",
  berger: "Berger 2013",
  cdcSsi: "CDC NHSN SSI",
  ssc2021: "Surviving Sepsis 2021",
  aitoufella: "Ait-Oufella 2011",
  gcs: "GCS",
};
