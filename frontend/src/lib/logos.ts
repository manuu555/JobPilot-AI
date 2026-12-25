/**
 * Client-side domain lookup so every company, source, and platform
 * across the entire website shows its real official brand logo.
 */
const DOMAIN_MAP: Record<string, string> = {
  linkedin: 'linkedin.com',
  greenhouse: 'greenhouse.io',
  lever: 'lever.co',
  ashby: 'ashbyhq.com',
  smartrecruiters: 'smartrecruiters.com',
  remotive: 'remotive.com',
  arbeitnow: 'arbeitnow.com',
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
  freshworks: 'freshworks.com',
  chargebee: 'chargebee.com',
  browserstack: 'browserstack.com',
  zoho: 'zoho.com',
  microsoft: 'microsoft.com',
  google: 'google.com',
  amazon: 'amazon.com',
  uber: 'uber.com',
};

export function inferDomainForName(name: string, existing?: string): string | undefined {
  if (existing?.trim()) return existing.trim();
  const n = (name || '').toLowerCase().trim();
  if (DOMAIN_MAP[n]) return DOMAIN_MAP[n];
  for (const [k, d] of Object.entries(DOMAIN_MAP)) {
    if (n.includes(k)) return d;
  }
  const slug = n.replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
  if (slug.length >= 3 && slug.length <= 26) return `${slug}.com`;
  return undefined;
}
