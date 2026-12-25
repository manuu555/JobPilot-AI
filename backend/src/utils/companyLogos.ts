/**
 * Maps verified company names and job URLs to their exact official web domain
 * so real brand logos can be loaded reliably without placeholder letters.
 */
const COMPANY_DOMAIN_MAP: Record<string, string> = {
  razorpay: 'razorpay.com',
  meesho: 'meesho.com',
  cred: 'cred.club',
  'hevo data': 'hevodata.com',
  hevodata: 'hevodata.com',
  zeta: 'zeta.tech',
  okta: 'okta.com',
  mongodb: 'mongodb.com',
  zscaler: 'zscaler.com',
  databricks: 'databricks.com',
  stripe: 'stripe.com',
  rubrik: 'rubrik.com',
  gitlab: 'gitlab.com',
  openai: 'openai.com',
  elastic: 'elastic.co',
  twilio: 'twilio.com',
  datadog: 'datadoghq.com',
  airbnb: 'airbnb.com',
  coinbase: 'coinbase.com',
  figma: 'figma.com',
  notion: 'notion.so',
  postman: 'postman.com',
  atlassian: 'atlassian.com',
  swiggy: 'swiggy.com',
  zomato: 'zomato.com',
  phonepe: 'phonepe.com',
  flipkart: 'flipkart.com',
  paytm: 'paytm.com',
  freshworks: 'freshworks.com',
  chargebee: 'chargebee.com',
  browserstack: 'browserstack.com',
  druva: 'druva.com',
  confluent: 'confluent.io',
  cloudflare: 'cloudflare.com',
  linear: 'linear.app',
  vercel: 'vercel.com',
  supabase: 'supabase.com',
  rippling: 'rippling.com',
  deel: 'deel.com',
  scaleai: 'scale.com',
  'scale ai': 'scale.com',
  zoho: 'zoho.com',
  infosys: 'infosys.com',
  tcs: 'tcs.com',
  wipro: 'wipro.com',
  hcl: 'hcltech.com',
  accenture: 'accenture.com',
  microsoft: 'microsoft.com',
  google: 'google.com',
  amazon: 'amazon.com',
  uber: 'uber.com',
  linkedin: 'linkedin.com',
  salesforce: 'salesforce.com',
  adobe: 'adobe.com',
  oracle: 'oracle.com',
  cisco: 'cisco.com',
  intuit: 'intuit.com',
  nvidia: 'nvidia.com',
};

const ATS_HOSTS = [
  'greenhouse.io',
  'lever.co',
  'ashbyhq.com',
  'smartrecruiters.com',
  'remotive.com',
  'arbeitnow.com',
  'workday.com',
  'example.com',
];

export function resolveCompanyDomain(company: string, jobUrl?: string): string | undefined {
  const norm = company.toLowerCase().trim().replace(/\(.*?\)|\[.*?\]/g, '').trim();
  if (COMPANY_DOMAIN_MAP[norm]) return COMPANY_DOMAIN_MAP[norm];

  for (const [key, domain] of Object.entries(COMPANY_DOMAIN_MAP)) {
    if (norm.includes(key)) return domain;
  }

  // Extract from jobUrl only if it's a direct company domain (not a generic ATS host)
  if (jobUrl) {
    try {
      const host = new URL(jobUrl).hostname.replace(/^www\./, '').toLowerCase();
      if (!ATS_HOSTS.some((ats) => host === ats || host.endsWith(`.${ats}`))) {
        return host;
      }
    } catch {
      // ignore invalid URLs
    }
  }

  // Best-effort clean slug for unknown employers
  const cleaned = norm.replace(/[^a-z0-9]/g, '');
  if (cleaned.length >= 3 && cleaned.length <= 28) {
    return `${cleaned}.com`;
  }
  return undefined;
}

export function buildVerifiedLogoUrl(company: string, explicitLogo?: string, jobUrl?: string): {
  companyDomain?: string;
  companyLogo?: string;
} {
  const companyDomain = resolveCompanyDomain(company, jobUrl);
  if (explicitLogo && /^https?:\/\//i.test(explicitLogo)) {
    return { companyDomain, companyLogo: explicitLogo };
  }
  if (companyDomain) {
    return {
      companyDomain,
      companyLogo: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(companyDomain)}&sz=128`,
    };
  }
  return {};
}
